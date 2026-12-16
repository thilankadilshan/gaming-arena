'use client';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GameProps, useLatest } from '@/lib/games/engine';
import { sfx, tone, noise } from '@/lib/games/sfx';
import { buildWorld, heightAt, ARENA_R } from './mars/world';
import { makeAlien, AlienKind, ALIEN_STATS, AlienModel } from './mars/aliens';
import { buildWeapon, Particles } from './mars/weapon';

type Alien = {
  kind: AlienKind; model: AlienModel; pos: THREE.Vector3; hp: number; max: number;
  walk: number; cd: number; attack: number; charge: number; emerge: number; dead: boolean; deadT: number;
  flash: number; yaw: number; strafe: number;
};
type Acid = { mesh: THREE.Mesh; vel: THREE.Vector3; life: number };
type Pickup = { mesh: THREE.Object3D; kind: 'ammo' | 'health'; life: number; base: number };

const MAG = 30, FIRE_GAP = 0.095, RELOAD_T = 1.7, EYE = 1.65;

export default function MissionMars({ demo, status, runId, onScore, onGameOver, onRequestPause }: GameProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hud = {
    cross: useRef<HTMLDivElement>(null), hit: useRef<HTMLDivElement>(null), hp: useRef<HTMLDivElement>(null), hpText: useRef<HTMLSpanElement>(null),
    ammo: useRef<HTMLSpanElement>(null), reserve: useRef<HTMLSpanElement>(null), reload: useRef<HTMLDivElement>(null), wave: useRef<HTMLDivElement>(null),
    left: useRef<HTMLDivElement>(null), msg: useRef<HTMLDivElement>(null), pop: useRef<HTMLDivElement>(null), vignette: useRef<HTMLDivElement>(null),
    lock: useRef<HTMLDivElement>(null), knob: useRef<HTMLDivElement>(null), stick: useRef<HTMLDivElement>(null), dead: useRef<HTMLDivElement>(null),
  };
  const [touch] = useState(() => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches);
  const statusRef = useLatest(status);
  const cbs = useLatest({ onScore, onGameOver, onRequestPause });
  const resetRef = useRef<(() => void) | null>(null);
  const inputRef = useRef({ mx: 0, my: 0, lookX: 0, lookY: 0, fire: false, ads: false, jump: false, reload: false, sprint: false });

  useEffect(() => {
    const wrap = wrapRef.current!, canvas = canvasRef.current!;
    const lowSpec = touch;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowSpec, powerPreference: 'high-performance' });
    renderer.setPixelRatio(lowSpec ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const world = buildWorld(lowSpec);
    const scene = world.scene;
    const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.08, 900);
    camera.rotation.order = 'YXZ';
    const weapon = buildWeapon();
    // image-based lighting from the Mars sky, so metal, glass and wet alien skin reflect the world
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(world.envScene, 0.035, 1, 2000);
    pmrem.dispose();
    scene.environment = envRT.texture;
    weapon.scene.environment = envRT.texture;
    const camLight = new THREE.PointLight('#ffb050', 0, 14);
    scene.add(camLight);
    const sparks = new Particles(1200, 0.12, true);
    const goo = new Particles(900, 0.16, false);
    scene.add(sparks.points); scene.add(goo.points);

    let composer: EffectComposer | null = null;
    if (!lowSpec) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      const gunPass = new RenderPass(weapon.scene, weapon.camera); gunPass.clear = false; gunPass.clearDepth = true;
      composer.addPass(gunPass);
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(512, 288), 0.55, 0.5, 0.82));
      composer.addPass(new OutputPass());
    }
    renderer.autoClear = composer ? true : false;

    const resize = () => {
      const w = wrap.clientWidth, h = wrap.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      composer?.setSize(w, h);
      camera.aspect = weapon.camera.aspect = w / h;
      camera.updateProjectionMatrix(); weapon.camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize); ro.observe(wrap); resize();

    // ---------- state ----------
    const P = { rp: 0, pos: world.spawn.clone(), vy: 0, yaw: 0, pitch: 0, ground: true, hp: 100, hurtT: 99, alive: true, deadT: 0, bob: 0, stepT: 0, kick: 0 };
    const G = { ammo: MAG, reserve: 240, cd: 0, reload: 0, ads: 0, flashT: 0, recoil: 0, swayX: 0, swayY: 0, spread: 0.02, firing: 0 };
    let aliens: Alien[] = [], acids: Acid[] = [], pickups: Pickup[] = [];
    let tracers: { mesh: THREE.Mesh; life: number }[] = [];
    let cleared = false, wave = 0, queue: AlienKind[] = [], spawnT = 0, breakT = 3, score = 0, kills = 0, heads = 0, time = 0, shake = 0;
    let aiLook = 0, aiBest: Alien | null = null;
    let msgT = 0, popT = 0, hitT = 0, hitKill = false, reported = false, aiTarget = new THREE.Vector3(), aiT = 0;
    let lastHud = '';
    const keys: Record<string, boolean> = {};
    const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), ray = new THREE.Raycaster();

    const showMsg = (t: string, dur = 2.2) => { if (hud.msg.current) { hud.msg.current.textContent = t; hud.msg.current.style.opacity = '1'; } msgT = dur; };
    const pop = (t: string) => { if (hud.pop.current) { hud.pop.current.textContent = t; hud.pop.current.style.opacity = '1'; hud.pop.current.style.transform = 'translate(-50%, 0)'; } popT = 0.9; };

    const disposeObj = (o: THREE.Object3D) => o.traverse((m) => { const mm = m as THREE.Mesh; if (mm.isMesh) { mm.geometry.dispose(); const mat = mm.material as THREE.Material | THREE.Material[]; (Array.isArray(mat) ? mat : [mat]).forEach((x) => x.dispose()); } });

    const reset = () => {
      aliens.forEach((a) => { scene.remove(a.model.root); disposeObj(a.model.root); });
      acids.forEach((a) => { scene.remove(a.mesh); });
      pickups.forEach((p) => scene.remove(p.mesh));
      tracers.forEach((t) => scene.remove(t.mesh));
      aliens = []; acids = []; pickups = []; tracers = [];
      P.pos.copy(world.spawn); P.vy = 0; P.yaw = Math.PI; P.pitch = -0.02; P.hp = 100; P.hurtT = 99; P.alive = true; P.deadT = 0;
      G.ammo = MAG; G.reserve = 240; G.reload = 0; G.cd = 0;
      wave = 0; queue = []; breakT = 3; cleared = false; score = 0; kills = 0; heads = 0; reported = false;
      showMsg('Aliens incoming', 2.5);
      if (hud.dead.current) hud.dead.current.style.opacity = '0';
      cbs.current.onScore?.(0);
    };
    resetRef.current = reset;
    reset();

    // ---------- input ----------
    const locked = () => document.pointerLockElement === canvas;
    const handlers: [EventTarget, string, EventListener, AddEventListenerOptions?][] = [];
    const on = (t: EventTarget, n: string, f: EventListener, o?: AddEventListenerOptions) => { t.addEventListener(n, f, o); handlers.push([t, n, f, o]); };
    if (!demo && !touch) {
      on(window, 'keydown', ((e: KeyboardEvent) => {
        keys[e.code] = true;
        if (statusRef.current !== 'playing') return;
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
        if (e.code === 'KeyR') inputRef.current.reload = true;
        if (e.code === 'Space') inputRef.current.jump = true;
      }) as EventListener);
      on(window, 'keyup', ((e: KeyboardEvent) => { keys[e.code] = false; }) as EventListener);
      on(canvas, 'mousedown', ((e: MouseEvent) => {
        if (statusRef.current !== 'playing') return;
        if (!locked()) { canvas.requestPointerLock?.(); return; }
        if (e.button === 0) inputRef.current.fire = true;
        if (e.button === 2) inputRef.current.ads = true;
      }) as EventListener);
      on(window, 'mouseup', ((e: MouseEvent) => { if (e.button === 0) inputRef.current.fire = false; if (e.button === 2) inputRef.current.ads = false; }) as EventListener);
      on(canvas, 'contextmenu', ((e: Event) => e.preventDefault()) as EventListener);
      on(document, 'mousemove', ((e: MouseEvent) => {
        if (!locked() || statusRef.current !== 'playing') return;
        const s = 0.0022 * (G.ads > 0.5 ? 0.55 : 1);
        P.yaw -= e.movementX * s; P.pitch -= e.movementY * s;
      }) as EventListener);
      on(document, 'pointerlockchange', (() => {
        if (!locked()) { inputRef.current.fire = false; inputRef.current.ads = false; if (statusRef.current === 'playing' && P.alive) cbs.current.onRequestPause?.(); }
      }) as EventListener);
    }

    // ---------- helpers ----------
    const collide = (p: THREE.Vector3, r: number) => {
      for (const c of world.colliders) {
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
        if (d < m && d > 0.0001) { p.x = c.x + (dx / d) * m; p.z = c.z + (dz / d) * m; }
      }
      const rr = Math.hypot(p.x, p.z);
      if (rr > ARENA_R) { p.x *= ARENA_R / rr; p.z *= ARENA_R / rr; }
    };
    const terrainRay = (o: THREE.Vector3, d: THREE.Vector3, far: number) => {
      let prev = 0;
      for (let t = 0.5; t < far; t += 0.6) {
        const y = o.y + d.y * t;
        if (y < heightAt(o.x + d.x * t, o.z + d.z * t)) {
          let lo = prev, hi = t;
          for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; if (o.y + d.y * m < heightAt(o.x + d.x * m, o.z + d.z * m)) hi = m; else lo = m; }
          return hi;
        }
        prev = t;
      }
      return Infinity;
    };
    const hurt = (dmg: number, from?: THREE.Vector3) => {
      if (demo || !P.alive) return;
      P.hp -= dmg; P.hurtT = 0; shake = Math.min(0.5, shake + dmg * 0.02);
      if (hud.vignette.current) hud.vignette.current.style.opacity = String(Math.min(1, 0.45 + dmg / 30));
      tone(140, 0.15, 'square', 0.15, 70);
      void from;
      if (P.hp <= 0) {
        P.hp = 0; P.alive = false; P.deadT = 0;
        sfx.over();
        if (document.pointerLockElement) document.exitPointerLock();
      }
    };

    const spawnAlien = (kind: AlienKind) => {
      const portal = world.portals[Math.floor(Math.random() * world.portals.length)];
      const model = makeAlien(kind);
      const st = ALIEN_STATS[kind];
      const hpScale = 1 + Math.max(0, wave - 1) * 0.06;
      const a: Alien = { kind, model, pos: portal.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2)), hp: st.hp * hpScale, max: st.hp * hpScale, walk: Math.random() * 6, cd: 1 + Math.random() * 2, attack: 0, charge: 0, emerge: 0, dead: false, deadT: 0, flash: 0, yaw: 0, strafe: Math.random() < 0.5 ? -1 : 1 };
      model.hitMeshes.forEach((m) => (m.userData.alien = a));
      model.root.scale.setScalar(0.01);
      scene.add(model.root);
      aliens.push(a);
      sparks.emit(a.pos.clone().setY(a.pos.y + 1.5), new THREE.Color('#6dffb0'), 24, 5, -2, 1, 0.8);
      if (!demo && Math.random() < 0.5) tone(700 + Math.random() * 300, 0.35, 'sawtooth', 0.04, 220);
    };
    const startWave = () => {
      wave++;
      const n = wave;
      const list: AlienKind[] = [];
      for (let k = 0; k < Math.min(26, 3 + n * 2); k++) list.push('crawler');
      for (let k = 0; k < Math.min(12, Math.floor(n * 0.9)); k++) list.push('stalker');
      if (n % 5 === 0) for (let k = 0; k < 1 + Math.floor(n / 10); k++) list.push('brute');
      for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
      queue = list; spawnT = 0.5;
      showMsg(n % 5 === 0 ? `Wave ${n} — a Brute is coming` : `Wave ${n}`);
      if (!demo) sfx.powerup();
    };
    const dropPickup = (pos: THREE.Vector3, kind: 'ammo' | 'health') => {
      let mesh: THREE.Object3D;
      if (kind === 'ammo') {
        const g = new THREE.Group();
        // military ammo can with a glowing band so it still reads from far away
        const can = new THREE.MeshStandardMaterial({ color: '#4d5236', roughness: 0.55, metalness: 0.6 });
        const b = new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.34, 0.3, 3, 0.04), can);
        const lid = new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.06, 0.33, 2, 0.02), can); lid.position.y = 0.18;
        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.015, 6, 16, Math.PI), new THREE.MeshStandardMaterial({ color: '#2a2b2e', metalness: 0.9, roughness: 0.4 })); handle.position.y = 0.21;
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.565, 0.05, 0.31), new THREE.MeshStandardMaterial({ color: '#ffb020', emissive: '#ff8a00', emissiveIntensity: 2 })); s.position.y = -0.05;
        g.add(b); g.add(lid); g.add(handle); g.add(s); mesh = g;
      } else {
        const g = new THREE.Group();
        const m = new THREE.MeshStandardMaterial({ color: '#6dff8a', emissive: '#30ff60', emissiveIntensity: 2.2 });
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.16), m)); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.16), m));
        mesh = g;
      }
      const base = heightAt(pos.x, pos.z) + 0.6;
      mesh.position.set(pos.x, base, pos.z);
      scene.add(mesh);
      pickups.push({ mesh, kind, life: 25, base });
    };
    const killAlien = (a: Alien, head: boolean) => {
      a.dead = true; a.deadT = 0; kills++;
      const st = ALIEN_STATS[a.kind];
      score += st.points + (head ? 50 : 0);
      if (head) heads++;
      cbs.current.onScore?.(demo ? 0 : score);
      pop(head ? `+${st.points + 50}  Headshot` : `+${st.points}`);
      goo.emit(tmpV.copy(a.pos).setY(a.pos.y + a.model.height * 0.5), new THREE.Color('#7dff3a'), a.kind === 'brute' ? 80 : 30, 5, -12, 2, 1);
      if (!demo) { tone(a.kind === 'brute' ? 120 : 420, 0.4, 'sawtooth', 0.12, 60); noise(0.25, 0.2, 1200); }
      const r = Math.random();
      if (a.kind === 'brute') { dropPickup(a.pos, 'ammo'); dropPickup(tmpV2.copy(a.pos).add(new THREE.Vector3(1.2, 0, 0)), 'health'); }
      else if (r < 0.3) dropPickup(a.pos, 'ammo');
      else if (r < 0.4) dropPickup(a.pos, 'health');
    };

    const shoot = () => {
      G.ammo--; G.cd = FIRE_GAP; G.flashT = 0.05; G.firing = 0.25;
      P.rp = Math.min(0.11, P.rp + 0.008 * (1 - G.ads * 0.45)); P.yaw += (Math.random() - 0.5) * 0.004;
      G.recoil = 1;
      if (!demo) { tone(170, 0.09, 'sawtooth', 0.13, 55); noise(0.07, 0.22, 5000); }
      const moving = Math.hypot(inputRef.current.mx, inputRef.current.my);
      const spread = (0.004 + (1 - G.ads) * 0.018 + moving * 0.012 * (1 - G.ads * 0.6)) * (demo ? 0.5 : 1);
      const dir = new THREE.Vector3((Math.random() - 0.5) * spread * 2, (Math.random() - 0.5) * spread * 2, -1).normalize().applyQuaternion(camera.quaternion);
      const origin = camera.position.clone();
      ray.set(origin, dir); ray.far = 220;
      const alienMeshes: THREE.Object3D[] = [];
      for (const a of aliens) if (!a.dead) alienMeshes.push(...a.model.hitMeshes);
      const ah = ray.intersectObjects(alienMeshes, false)[0];
      const sh = ray.intersectObjects(world.solids, true)[0];
      const td = terrainRay(origin, dir, 220);
      let dist = Math.min(ah?.distance ?? Infinity, sh?.distance ?? Infinity, td);
      if (!isFinite(dist)) dist = 220;
      const hitPoint = origin.clone().addScaledVector(dir, dist);
      if (ah && ah.distance <= dist + 0.001) {
        const a = ah.object.userData.alien as Alien;
        const head = !!ah.object.userData.head;
        const armored = a.kind === 'brute' && !head && (ah.object as THREE.Mesh).geometry.type === 'BoxGeometry';
        const dmg = 34 * (head ? 2.5 : 1) * (armored ? 0.4 : 1);
        a.hp -= dmg; a.flash = 0.08;
        goo.emit(hitPoint, new THREE.Color(armored ? '#ffd08a' : '#8dff4a'), head ? 14 : 8, 3, -9, 1, 0.6);
        hitT = 0.12; hitKill = false;
        if (!demo) tone(head ? 1400 : 1000, 0.04, 'square', 0.08);
        if (a.hp <= 0) { killAlien(a, head); hitKill = true; hitT = 0.25; }
      } else if (dist < 220) {
        if (sh && sh.distance <= dist + 0.001) sparks.emit(hitPoint, new THREE.Color('#ffc070'), 10, 4, -12, 0, 0.35);
        else goo.emit(hitPoint, new THREE.Color('#b8693c'), 8, 1.6, -4, 1, 0.7);
      }
      // tracer from the barrel
      const muzzle = origin.clone()
        .add(tmpV.set(0.16 * (1 - G.ads), -0.12 * (1 - G.ads) - 0.04, -0.5).applyQuaternion(camera.quaternion));
      const len = muzzle.distanceTo(hitPoint);
      const tr = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, len), new THREE.MeshBasicMaterial({ color: '#ffe0a0', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      tr.position.copy(muzzle).lerp(hitPoint, 0.5); tr.lookAt(hitPoint);
      scene.add(tr); tracers.push({ mesh: tr, life: 0.05 });
    };

    // ---------- loop ----------
    let raf = 0, last = performance.now();
    // drop the render resolution on slower devices to keep the game smooth
    let pr = renderer.getPixelRatio(), perfT = 0, perfN = 0;
    const adapt = (dt: number) => {
      perfT += dt; perfN++;
      if (perfT >= 2) {
        const fps = perfN / perfT; perfT = 0; perfN = 0;
        if (fps < 42 && pr > 0.6) { pr = Math.max(0.6, pr * 0.85); renderer.setPixelRatio(pr); resize(); }
        else if (fps > 58 && pr < (lowSpec ? 1 : Math.min(window.devicePixelRatio || 1, 1.5))) { pr = Math.min(pr * 1.1, lowSpec ? 1 : 1.5); renderer.setPixelRatio(pr); resize(); }
      }
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      let dt = (now - last) / 1000; last = now;
      if (dt > 0.05) dt = 0.05;
      if (!demo) adapt(dt);
      const playing = demo || statusRef.current === 'playing';
      const inp = inputRef.current;
      time += dt;
      world.animated.forEach((f) => f(time));

      if (playing) {
        // ---- input to intents ----
        let mx = 0, my = 0, sprint = false;
        if (demo) {
          aiT -= dt;
          if (aiT <= 0 || P.pos.distanceTo(aiTarget) < 2) {
            aiT = 4 + Math.random() * 3;
            for (let k = 0; k < 30; k++) {
              const a = Math.random() * Math.PI * 2, r = 22 + Math.random() * 20;
              aiTarget.set(Math.cos(a) * r, 0, Math.sin(a) * r);
              if (!world.colliders.some((c) => Math.hypot(c.x - aiTarget.x, c.z - aiTarget.z) < c.r + 5)) break;
            }
          }
          aiLook -= dt;
          if (aiLook <= 0) {
            aiLook = 0.3; aiBest = null;
            let bd = 55;
            for (const a of aliens) {
              if (a.dead || a.emerge < 1) continue;
              const d = a.pos.distanceTo(P.pos); if (d >= bd) continue;
              const tgt = tmpV2.copy(a.pos).setY(a.pos.y + a.model.height * 0.5);
              const dir = tgt.clone().sub(camera.position); const len = dir.length(); dir.normalize();
              ray.set(camera.position, dir); ray.far = len;
              if (ray.intersectObjects(world.solids, true).length) continue;
              bd = d; aiBest = a;
            }
          }
          const best = aiBest && !aiBest.dead ? aiBest : null;
          const bd = best ? best.pos.distanceTo(P.pos) : 99;
          let wantYaw = Math.atan2(-(aiTarget.x - P.pos.x), -(aiTarget.z - P.pos.z)), wantPitch = -0.05;
          if (best) {
            const tp = best.pos.clone().setY(best.pos.y + best.model.height * 0.55);
            const d = tp.sub(camera.position);
            wantYaw = Math.atan2(-d.x, -d.z); wantPitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
          }
          let dy = wantYaw - P.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          P.yaw += dy * Math.min(1, dt * 5); P.pitch += (wantPitch - P.pitch) * Math.min(1, dt * 5);
          inp.fire = !!best && Math.abs(dy) < 0.06;
          if (G.ammo === 0 && G.reload <= 0) inp.reload = true;
          // walk toward target (camera-relative)
          const tx = aiTarget.x - P.pos.x, tz = aiTarget.z - P.pos.z, tl = Math.hypot(tx, tz) || 1;
          const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
          my = ((tx / tl) * fx + (tz / tl) * fz) * 0.7; mx = ((tx / tl) * rx + (tz / tl) * rz) * 0.7;
          inp.ads = !!best && bd > 18;
        } else if (touch) {
          mx = inp.mx; my = inp.my;
          P.yaw -= inp.lookX * 0.0048 * (G.ads > 0.5 ? 0.6 : 1); P.pitch -= inp.lookY * 0.0048 * (G.ads > 0.5 ? 0.6 : 1);
          inp.lookX = 0; inp.lookY = 0;
          sprint = my > 0.85 && !inp.ads;
        } else {
          if (keys.KeyW || keys.ArrowUp) my += 1;
          if (keys.KeyS || keys.ArrowDown) my -= 1;
          if (keys.KeyA || keys.ArrowLeft) mx -= 1;
          if (keys.KeyD || keys.ArrowRight) mx += 1;
          sprint = !!(keys.ShiftLeft || keys.ShiftRight) && my > 0 && !inp.ads;
        }
        const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
        inp.mx = demo || !touch ? mx : inp.mx; inp.my = demo || !touch ? my : inp.my;
        P.pitch = THREE.MathUtils.clamp(P.pitch, -1.45, 1.45);

        if (P.alive) {
          // ---- movement ----
          const speed = (sprint ? 9 : 5.6) * (1 - G.ads * 0.45);
          const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
          P.pos.x += (fx * my + rx * mx) * speed * dt;
          P.pos.z += (fz * my + rz * mx) * speed * dt;
          collide(P.pos, 0.45);
          const gh = heightAt(P.pos.x, P.pos.z);
          if (inp.jump && P.ground) { P.vy = 6.4; P.ground = false; }
          inp.jump = false;
          P.vy -= 18 * dt; P.pos.y += P.vy * dt;
          if (P.pos.y <= gh) { if (!P.ground && P.vy < -6) noise(0.08, 0.15, 500); P.pos.y = gh; P.vy = 0; P.ground = true; }
          else if (P.pos.y > gh + 0.05) P.ground = false;
          const moving = Math.hypot(mx, my) > 0.1 && P.ground;
          if (moving) { P.bob += dt * (sprint ? 13 : 9); P.stepT -= dt; if (P.stepT <= 0 && !demo) { P.stepT = sprint ? 0.3 : 0.42; noise(0.05, 0.06, 700); } }
          // ---- regen ----
          P.hurtT += dt;
          if (P.hurtT > 4 && P.hp < 100) P.hp = Math.min(100, P.hp + 14 * dt);
          // ---- weapon ----
          G.ads += ((inp.ads && G.reload <= 0 ? 1 : 0) - G.ads) * Math.min(1, dt * 12);
          G.cd -= dt;
          if ((inp.reload || (G.ammo === 0 && inp.fire)) && G.reload <= 0 && G.ammo < MAG && G.reserve > 0) {
            G.reload = RELOAD_T; if (!demo) { tone(900, 0.05, 'square', 0.08); tone(500, 0.06, 'square', 0.08, undefined, 0.9); tone(1200, 0.05, 'square', 0.08, undefined, 1.4); }
          }
          inp.reload = false;
          if (G.reload > 0) {
            G.reload -= dt;
            if (G.reload <= 0) { const take = Math.min(MAG - G.ammo, G.reserve); G.ammo += take; G.reserve -= take; }
          } else if (inp.fire && G.cd <= 0) {
            if (G.ammo > 0) shoot();
            else if (G.reserve === 0 && G.cd <= 0) { G.cd = 0.3; if (!demo) tone(300, 0.03, 'square', 0.06); }
          }
          if (demo && G.reserve < 60) G.reserve = 240;
        } else {
          P.deadT += dt;
          if (hud.dead.current) hud.dead.current.style.opacity = String(Math.min(0.85, P.deadT * 0.6));
          if (P.deadT > 2.4 && !reported) { reported = true; cbs.current.onGameOver?.(score, { wave, kills, headshots: heads }); }
        }

        // ---- waves ----
        if (queue.length) {
          spawnT -= dt;
          const alive = aliens.filter((a) => !a.dead).length;
          if (spawnT <= 0 && alive < 22) { spawnAlien(queue.shift()!); spawnT = Math.max(0.35, 1.1 - wave * 0.05); }
        } else if (!aliens.some((a) => !a.dead)) {
          if (!cleared && wave > 0) { cleared = true; score += 250 * wave; cbs.current.onScore?.(demo ? 0 : score); showMsg(`Wave ${wave} cleared  +${250 * wave}`); breakT = 5; }
          breakT -= dt;
          if (breakT <= 0) { cleared = false; startWave(); }
        }

        // ---- aliens ----
        for (let i = aliens.length - 1; i >= 0; i--) {
          const a = aliens[i];
          const st = ALIEN_STATS[a.kind];
          const root = a.model.root;
          if (a.flash > 0) {
            a.flash -= dt;
            a.model.materials.forEach((m) => { if (!m.userData.e0) m.userData.e0 = { c: m.emissive.clone(), i: m.emissiveIntensity }; if (a.flash > 0) { m.emissive.setRGB(1, 1, 1); m.emissiveIntensity = 0.8; } else { m.emissive.copy(m.userData.e0.c); m.emissiveIntensity = m.userData.e0.i; } });
          }
          if (a.dead) {
            a.deadT += dt;
            root.rotation.z = Math.min(Math.PI / 2, a.deadT * 4) * (a.strafe);
            root.position.y = a.pos.y - Math.max(0, a.deadT - 1.4) * 1.2;
            if (a.deadT > 3) { scene.remove(root); disposeObj(root); aliens.splice(i, 1); }
            continue;
          }
          if (a.emerge < 1) { a.emerge = Math.min(1, a.emerge + dt * 1.4); root.scale.setScalar(0.2 + a.emerge * 0.8); }
          const dx = P.pos.x - a.pos.x, dz = P.pos.z - a.pos.z, dist = Math.hypot(dx, dz) || 0.001;
          const speedMul = 1 + Math.min(0.5, wave * 0.03);
          let vx = dx / dist, vz = dz / dist, move = 1;
          if (a.kind === 'stalker') {
            if (dist < 12) { vx = -vx; vz = -vz; }
            else if (dist < 24) { const sx = -vz * a.strafe, sz = vx * a.strafe; vx = sx; vz = sz; move = 0.6; if (Math.random() < 0.004) a.strafe *= -1; }
          } else if (dist < st.range * 0.8) move = 0;
          if (!P.alive) { move = 0.3; }
          // avoidance
          for (const c of world.colliders) {
            const ox = a.pos.x - c.x, oz = a.pos.z - c.z, od = Math.hypot(ox, oz), m = c.r + st.radius + 1.5;
            if (od < m && od > 0.001) { const w = (m - od) / m * 2.5; vx += (ox / od) * w; vz += (oz / od) * w; }
          }
          for (const b of aliens) {
            if (b === a || b.dead) continue;
            const ox = a.pos.x - b.pos.x, oz = a.pos.z - b.pos.z, od = Math.hypot(ox, oz), m = st.radius + ALIEN_STATS[b.kind].radius + 0.3;
            if (od < m && od > 0.001) { vx += (ox / od) * 1.5; vz += (oz / od) * 1.5; }
          }
          const vl = Math.hypot(vx, vz) || 1; vx /= vl; vz /= vl;
          const sp = st.speed * speedMul * move * (a.emerge < 1 ? 0.3 : 1);
          a.pos.x += vx * sp * dt; a.pos.z += vz * sp * dt;
          collide(a.pos, st.radius);
          a.pos.y = heightAt(a.pos.x, a.pos.z);
          const faceYaw = move > 0.5 && a.kind !== 'stalker' ? Math.atan2(vx, vz) : Math.atan2(dx, dz);
          let dyaw = faceYaw - a.yaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
          a.yaw += dyaw * Math.min(1, dt * 8);
          root.position.copy(a.pos); root.rotation.y = a.yaw;
          a.walk += dt * sp * (a.kind === 'crawler' ? 2.2 : 1.6);
          a.attack = Math.max(0, a.attack - dt * 3);
          a.cd -= dt;
          // attacks
          if (P.alive && a.emerge >= 1) {
            if (a.kind === 'stalker') {
              if (a.charge > 0) {
                a.charge -= dt; a.attack = 1;
                if (a.charge <= 0) {
                  const from = a.pos.clone().setY(a.pos.y + 2.1);
                  const target = P.pos.clone().setY(P.pos.y + 1.2);
                  const vel = target.sub(from).normalize().multiplyScalar(17 + wave * 0.4);
                  const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: '#9dff5a', emissive: '#6dff2a', emissiveIntensity: 3 }));
                  m.position.copy(from); scene.add(m); acids.push({ mesh: m, vel, life: 4 });
                  if (!demo) tone(260, 0.18, 'sawtooth', 0.06, 520);
                }
              } else if (a.cd <= 0 && dist < st.range) { a.charge = 0.55; a.cd = 2 + Math.random() * 1.5; }
            } else if (dist < st.range && a.cd <= 0) {
              a.attack = 1; a.cd = a.kind === 'brute' ? 1.6 : 1.0;
              hurt(st.damage * (1 + wave * 0.03), a.pos);
              if (!demo) tone(a.kind === 'brute' ? 90 : 220, 0.12, 'sawtooth', 0.1, 60);
            }
          }
          a.model.animate(a.walk, sp / st.speed, a.attack, dt);
        }

        // ---- acid projectiles ----
        for (let i = acids.length - 1; i >= 0; i--) {
          const p = acids[i];
          p.life -= dt; p.vel.y -= 2.5 * dt;
          p.mesh.position.addScaledVector(p.vel, dt);
          if (Math.random() < 0.6) goo.emit(p.mesh.position, new THREE.Color('#8dff4a'), 1, 0.3, -1, 0, 0.4);
          const chest = tmpV.copy(P.pos).setY(P.pos.y + 1.2);
          let gone = false;
          if (P.alive && p.mesh.position.distanceTo(chest) < 0.75) { hurt(12 + wave * 0.5, p.mesh.position); gone = true; }
          else if (p.mesh.position.y < heightAt(p.mesh.position.x, p.mesh.position.z) || p.life <= 0) gone = true;
          if (gone) { goo.emit(p.mesh.position, new THREE.Color('#8dff4a'), 14, 3, -9, 1, 0.5); scene.remove(p.mesh); p.mesh.geometry.dispose(); (p.mesh.material as THREE.Material).dispose(); acids.splice(i, 1); }
        }
        // ---- pickups ----
        for (let i = pickups.length - 1; i >= 0; i--) {
          const k = pickups[i];
          k.life -= dt;
          k.mesh.rotation.y += dt * 2; k.mesh.position.y = k.base + Math.sin(time * 3 + i) * 0.12;
          if (P.alive && Math.hypot(k.mesh.position.x - P.pos.x, k.mesh.position.z - P.pos.z) < 1.6) {
            if (k.kind === 'ammo') { G.reserve += 60; pop('+60 ammo'); } else { P.hp = Math.min(100, P.hp + 35); pop('+35 health'); }
            if (!demo) sfx.powerup();
            k.life = 0;
          }
          if (k.life <= 0) { scene.remove(k.mesh); disposeObj(k.mesh); pickups.splice(i, 1); }
        }
      }

      // ---- camera ----
      P.rp -= P.rp * Math.min(1, dt * (G.firing > 0 ? 2.5 : 7));
      shake *= Math.pow(0.02, dt);
      const bobY = Math.sin(P.bob) * 0.045 * (1 - G.ads * 0.8), bobX = Math.cos(P.bob * 0.5) * 0.03 * (1 - G.ads * 0.8);
      const deadDrop = P.alive ? 0 : Math.min(1.3, P.deadT * 1.6);
      camera.position.set(P.pos.x + bobX * Math.cos(P.yaw), P.pos.y + EYE + bobY - deadDrop, P.pos.z - bobX * Math.sin(P.yaw));
      camera.rotation.set(P.pitch + P.rp + (Math.random() - 0.5) * shake * 0.05, P.yaw + (Math.random() - 0.5) * shake * 0.05, P.alive ? 0 : Math.min(0.6, P.deadT * 0.5));
      camera.fov = 72 - G.ads * 22; camera.updateProjectionMatrix();
      // sun shadows follow the player
      world.sun.position.set(P.pos.x - 66, P.pos.y + 38, P.pos.z - 92);
      world.sun.target.position.copy(P.pos);
      world.dust.position.set(P.pos.x, P.pos.y - 2, P.pos.z);
      world.dust.rotation.y = time * 0.02;

      // ---- weapon view model ----
      const W = weapon;
      G.recoil = Math.max(0, G.recoil - dt * 12);
      G.flashT -= dt; G.firing = Math.max(0, G.firing - dt);
      W.flash.visible = G.flashT > 0;
      W.flash.rotation.z = Math.random() * 6;
      W.flashLight.intensity = G.flashT > 0 ? 6 : 0;
      camLight.position.copy(camera.position); camLight.intensity = G.flashT > 0 ? 18 : 0;
      const hip = new THREE.Vector3(0.2, -0.19, -0.45), adsPos = new THREE.Vector3(0, -0.081, -0.36);
      const rp = hip.lerp(adsPos, G.ads);
      const reloadK = G.reload > 0 ? Math.sin((1 - G.reload / RELOAD_T) * Math.PI) : 0;
      W.rig.position.set(rp.x + bobX * 0.6, rp.y + bobY * 0.6 - reloadK * 0.12, rp.z + G.recoil * 0.05);
      // at the hip the rifle is turned in a little so you see its side, like a real carry position
      W.rig.rotation.set(G.recoil * 0.06 + reloadK * 0.5, (1 - G.ads) * 0.16, (1 - G.ads) * 0.05 + reloadK * 0.4);
      W.mag.position.y = -0.12 - reloadK * 0.25;
      W.ammoBar.scale.z = Math.max(0.02, G.ammo / MAG);
      W.rig.visible = P.alive;
      weapon.camera.fov = 55 - G.ads * 10; weapon.camera.updateProjectionMatrix();

      // ---- effects ----
      sparks.update(dt); goo.update(dt);
      for (let i = tracers.length - 1; i >= 0; i--) { tracers[i].life -= dt; if (tracers[i].life <= 0) { scene.remove(tracers[i].mesh); tracers[i].mesh.geometry.dispose(); (tracers[i].mesh.material as THREE.Material).dispose(); tracers.splice(i, 1); } }

      // ---- HUD ----
      if (msgT > 0) { msgT -= dt; if (msgT <= 0 && hud.msg.current) hud.msg.current.style.opacity = '0'; }
      if (popT > 0) { popT -= dt; if (hud.pop.current) { hud.pop.current.style.opacity = String(Math.min(1, popT * 2)); hud.pop.current.style.transform = `translate(-50%, ${-(0.9 - popT) * 30}px)`; } }
      hitT -= dt;
      if (hud.hit.current) { hud.hit.current.style.opacity = hitT > 0 ? '1' : '0'; hud.hit.current.style.color = hitKill ? '#ff4f5e' : '#ffffff'; }
      if (hud.vignette.current) { const v = parseFloat(hud.vignette.current.style.opacity || '0'); const low = P.alive && P.hp < 35 ? 0.35 + Math.sin(time * 6) * 0.1 : 0; hud.vignette.current.style.opacity = String(Math.max(low, v - dt * 1.2)); }
      if (hud.cross.current) {
        const moving = Math.hypot(inputRef.current.mx, inputRef.current.my);
        const gap = 8 + (1 - G.ads) * 6 + moving * 10 + G.firing * 18;
        hud.cross.current.style.setProperty('--gap', `${gap}px`);
        hud.cross.current.style.opacity = String(1 - G.ads);
      }
      const alive = aliens.filter((a) => !a.dead).length + queue.length;
      const h = `${Math.ceil(P.hp)}|${G.ammo}|${G.reserve}|${wave}|${alive}|${G.reload > 0}|${score}`;
      if (h !== lastHud) {
        lastHud = h;
        if (hud.hp.current) { hud.hp.current.style.width = `${P.hp}%`; hud.hp.current.style.background = P.hp < 35 ? '#ff4f5e' : '#e8f3ff'; }
        if (hud.hpText.current) hud.hpText.current.textContent = String(Math.ceil(P.hp));
        if (hud.ammo.current) { hud.ammo.current.textContent = String(G.ammo); hud.ammo.current.style.color = G.ammo <= 6 ? '#ff4f5e' : '#ffffff'; }
        if (hud.reserve.current) hud.reserve.current.textContent = String(G.reserve);
        if (hud.reload.current) hud.reload.current.style.opacity = G.reload > 0 ? '1' : G.ammo === 0 && G.reserve === 0 ? '1' : '0';
        if (hud.reload.current) hud.reload.current.textContent = G.reload > 0 ? 'Reloading' : 'No ammo — grab the orange crates';
        if (hud.wave.current) hud.wave.current.textContent = wave ? `Wave ${wave}` : 'Get ready';
        if (hud.left.current) hud.left.current.textContent = wave ? `${alive} aliens left` : '';
      }
      if (hud.lock.current) hud.lock.current.style.opacity = !demo && !touch && statusRef.current === 'playing' && P.alive && !locked() ? '1' : '0';

      // ---- render ----
      if (composer) composer.render();
      else { renderer.clear(); renderer.render(scene, camera); renderer.clearDepth(); renderer.render(weapon.scene, weapon.camera); }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      handlers.forEach(([t, n, f, o]) => t.removeEventListener(n, f, o));
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      // free geometry, materials and every texture slot (PBR maps included)
      const freeMat = (x: THREE.Material) => { if (!x) return; for (const v of Object.values(x)) if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose(); x.dispose(); };
      const free = (o: THREE.Object3D) => { const m = o as THREE.Mesh; if (m.isMesh || (o as THREE.Points).isPoints) { m.geometry?.dispose(); const mat = m.material as THREE.Material | THREE.Material[]; (Array.isArray(mat) ? mat : [mat]).forEach(freeMat); } };
      scene.traverse(free);
      weapon.scene.traverse(free);
      envRT.dispose();
      composer?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      resetRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo]);

  // restart without rebuilding the world
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    resetRef.current?.();
  }, [runId]);

  // pointer lock follows the game status (desktop)
  useEffect(() => {
    if (demo || touch) return;
    const c = canvasRef.current;
    if (status === 'playing') { try { c?.requestPointerLock?.(); } catch {} }
    else if (document.pointerLockElement) document.exitPointerLock();
  }, [status, demo, touch]);

  // ---------- touch controls ----------
  const roles = useRef(new Map<number, { role: 'move' | 'look' | 'fire'; x: number; y: number; ox: number; oy: number }>());
  const onTouchDown = (e: React.PointerEvent, role?: 'fire') => {
    if (status !== 'playing') return;
    e.preventDefault(); e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const r = wrapRef.current!.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const kind = role || (x < r.width * 0.45 ? 'move' : 'look');
    roles.current.set(e.pointerId, { role: kind, x, y, ox: x, oy: y });
    if (kind === 'fire') inputRef.current.fire = true;
    if (kind === 'move' && hud.stick.current) { hud.stick.current.style.left = `${x}px`; hud.stick.current.style.top = `${y}px`; hud.stick.current.style.opacity = '1'; }
  };
  const onTouchMove = (e: React.PointerEvent) => {
    const s = roles.current.get(e.pointerId); if (!s) return;
    const r = wrapRef.current!.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (s.role === 'move') {
      let dx = x - s.ox, dy = y - s.oy; const l = Math.hypot(dx, dy), R = 50;
      if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; }
      inputRef.current.mx = dx / R; inputRef.current.my = -dy / R;
      if (hud.knob.current) hud.knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
    } else { inputRef.current.lookX += x - s.x; inputRef.current.lookY += y - s.y; }
    s.x = x; s.y = y;
  };
  const onTouchUp = (e: React.PointerEvent) => {
    const s = roles.current.get(e.pointerId); if (!s) return;
    roles.current.delete(e.pointerId);
    if (s.role === 'move') { inputRef.current.mx = 0; inputRef.current.my = 0; if (hud.knob.current) hud.knob.current.style.transform = 'translate(0,0)'; if (hud.stick.current) hud.stick.current.style.opacity = '0'; }
    if (s.role === 'fire') inputRef.current.fire = false;
  };
  const tap = (fn: () => void) => (e: React.PointerEvent) => { e.preventDefault(); e.stopPropagation(); if (status === 'playing') fn(); };

  return (
    <div ref={wrapRef} className="game-canvas mm-wrap" style={{ aspectRatio: '16/9', position: 'relative', overflow: 'hidden', background: '#2a120a' }}>
      <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', cursor: 'crosshair' }} />
      {/* HUD */}
      <div className="mm-hud" aria-hidden="true">
        <div ref={hud.vignette} className="mm-vignette" />
        <div ref={hud.dead} className="mm-dead" />
        <div ref={hud.cross} className="mm-cross"><i /><i /><i /><i /></div>
        <div ref={hud.hit} className="mm-hit">✕</div>
        <div ref={hud.pop} className="mm-pop" />
        <div className="mm-top"><div ref={hud.wave} className="mm-wave">Get ready</div><div ref={hud.left} className="mm-left" /></div>
        <div ref={hud.msg} className="mm-msg" />
        <div ref={hud.reload} className="mm-reload">Reloading</div>
        <div className="mm-health"><span className="mm-label">Health</span><span ref={hud.hpText} className="mm-hpnum">100</span><div className="mm-bar"><div ref={hud.hp} className="mm-fill" /></div></div>
        <div className="mm-ammo"><span className="mm-label">AK-47</span><div><span ref={hud.ammo} className="mm-mag">30</span><span className="mm-res"> / <span ref={hud.reserve}>240</span></span></div></div>
        {!demo && !touch && <div ref={hud.lock} className="mm-lock">Click to aim</div>}
      </div>
      {/* phone controls */}
      {touch && !demo && (
        <div className="mm-touch" onPointerDown={(e) => onTouchDown(e)} onPointerMove={onTouchMove} onPointerUp={onTouchUp} onPointerCancel={onTouchUp}>
          <div ref={hud.stick} className="mm-stick"><div ref={hud.knob} className="mm-knob" /></div>
          <button className="mm-btn mm-fire" onPointerDown={(e) => onTouchDown(e, 'fire')} onPointerMove={onTouchMove} onPointerUp={onTouchUp} onPointerCancel={onTouchUp} aria-label="Shoot">Fire</button>
          <button className="mm-btn mm-aim" onPointerDown={tap(() => { inputRef.current.ads = !inputRef.current.ads; })} aria-label="Aim">Aim</button>
          <button className="mm-btn mm-rel" onPointerDown={tap(() => { inputRef.current.reload = true; })} aria-label="Reload">R</button>
          <button className="mm-btn mm-jump" onPointerDown={tap(() => { inputRef.current.jump = true; })} aria-label="Jump">Jump</button>
        </div>
      )}
    </div>
  );
}
