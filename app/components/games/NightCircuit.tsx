'use client';
import { useEffect, useRef } from 'react';
import { GameProps, setupCanvas, startLoop, useLatest, Particle, stepParticles, drawParticles, roundRect } from '@/lib/games/engine';
import { sfx, tone } from '@/lib/games/sfx';

// Pseudo-3D road racer (segment projection, OutRun style).
const W = 960, H = 540;
const SEG = 200, RUMBLE = 3, ROAD_W = 2000, LANES = 3, FOV = 100, CAM_H = 1000, DRAW = 260;
const CAM_DEPTH = 1 / Math.tan(((FOV / 2) * Math.PI) / 180);
const PLAYER_Z = CAM_H * CAM_DEPTH;
const MAX_SPEED = SEG / (1 / 60);
const CAR_W = 480;
const CHECK_EVERY = 420;

type Pt = { world: { x: number; y: number; z: number }; camera: { x: number; y: number; z: number }; screen: { scale: number; x: number; y: number; w: number } };
type Sprite = { img: HTMLCanvasElement; offset: number; worldW: number; solid: boolean };
type Car = { offset: number; z: number; speed: number; img: HTMLCanvasElement; passed: boolean };
type Segment = { index: number; p1: Pt; p2: Pt; curve: number; dark: boolean; sprites: Sprite[]; cars: Car[]; clip: number; check: boolean; fog: number };

const pt = (z: number, y: number): Pt => ({ world: { x: 0, y, z }, camera: { x: 0, y: 0, z: 0 }, screen: { scale: 0, x: 0, y: 0, w: 0 } });
const easeIn = (a: number, b: number, p: number) => a + (b - a) * Math.pow(p, 2);
const easeInOut = (a: number, b: number, p: number) => a + (b - a) * (-Math.cos(p * Math.PI) / 2 + 0.5);

function carSprite(body: string, accent: string) {
  const c = document.createElement('canvas');
  const x = setupCanvas(c, 240, 130);
  // shadow
  x.fillStyle = 'rgba(0,0,0,0.45)'; x.beginPath(); x.ellipse(120, 122, 112, 10, 0, 0, 7); x.fill();
  // tyres
  x.fillStyle = '#0b0b0e'; roundRect(x, 14, 88, 40, 36, 8); x.fill(); roundRect(x, 186, 88, 40, 36, 8); x.fill();
  // lower body
  const g = x.createLinearGradient(0, 40, 0, 115);
  g.addColorStop(0, body); g.addColorStop(1, shadeHex(body, -70));
  x.fillStyle = g;
  x.beginPath(); x.moveTo(16, 70); x.quadraticCurveTo(20, 48, 50, 44); x.lineTo(190, 44); x.quadraticCurveTo(220, 48, 224, 70); x.lineTo(226, 104); x.quadraticCurveTo(224, 114, 210, 114); x.lineTo(30, 114); x.quadraticCurveTo(16, 114, 14, 104); x.closePath(); x.fill();
  // cabin
  const cg = x.createLinearGradient(0, 8, 0, 48);
  cg.addColorStop(0, shadeHex(body, 30)); cg.addColorStop(1, body);
  x.fillStyle = cg;
  x.beginPath(); x.moveTo(58, 46); x.lineTo(76, 12); x.quadraticCurveTo(120, 4, 164, 12); x.lineTo(182, 46); x.closePath(); x.fill();
  x.fillStyle = '#121a2a';
  x.beginPath(); x.moveTo(70, 44); x.lineTo(84, 18); x.quadraticCurveTo(120, 12, 156, 18); x.lineTo(170, 44); x.closePath(); x.fill();
  x.fillStyle = 'rgba(140,180,255,0.18)'; x.beginPath(); x.moveTo(88, 20); x.lineTo(110, 18); x.lineTo(96, 42); x.lineTo(76, 42); x.closePath(); x.fill();
  // spoiler
  x.fillStyle = shadeHex(body, -50); roundRect(x, 30, 38, 180, 8, 3); x.fill();
  // tail lights
  const tl = x.createLinearGradient(0, 58, 0, 74);
  tl.addColorStop(0, '#ff6a6a'); tl.addColorStop(1, '#b0001a');
  x.fillStyle = tl; roundRect(x, 24, 58, 62, 14, 5); x.fill(); roundRect(x, 154, 58, 62, 14, 5); x.fill();
  x.fillStyle = 'rgba(255,220,220,0.9)'; roundRect(x, 30, 61, 22, 4, 2); x.fill(); roundRect(x, 188, 61, 22, 4, 2); x.fill();
  // plate + accent stripe
  x.fillStyle = '#e9e6dc'; roundRect(x, 98, 80, 44, 16, 3); x.fill();
  x.fillStyle = '#333'; x.font = 'bold 10px sans-serif'; x.textAlign = 'center'; x.fillText('GA 26', 120, 92);
  x.fillStyle = accent; x.fillRect(86, 62, 68, 4);
  // exhausts
  x.fillStyle = '#555'; x.beginPath(); x.arc(70, 106, 5, 0, 7); x.fill(); x.beginPath(); x.arc(170, 106, 5, 0, 7); x.fill();
  return c;
}
function shadeHex(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
function lampSprite() {
  const c = document.createElement('canvas');
  const x = setupCanvas(c, 80, 320);
  x.fillStyle = '#3a3f4c'; x.fillRect(36, 30, 8, 290);
  x.fillRect(10, 26, 34, 6);
  const glow = x.createRadialGradient(14, 34, 0, 14, 34, 30);
  glow.addColorStop(0, 'rgba(255,230,160,1)'); glow.addColorStop(0.3, 'rgba(255,200,110,0.6)'); glow.addColorStop(1, 'rgba(255,200,110,0)');
  x.fillStyle = glow; x.fillRect(0, 4, 50, 60);
  x.fillStyle = '#fff3c8'; roundRect(x, 4, 30, 22, 7, 3); x.fill();
  return c;
}
function palmSprite() {
  const c = document.createElement('canvas');
  const x = setupCanvas(c, 220, 360);
  x.strokeStyle = '#1a1424'; x.lineWidth = 12; x.lineCap = 'round';
  x.beginPath(); x.moveTo(120, 360); x.quadraticCurveTo(100, 200, 118, 80); x.stroke();
  x.fillStyle = '#0d1a14';
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i - 3) * 0.48;
    x.save(); x.translate(118, 80); x.rotate(a);
    x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(50, -18, 100, 12); x.quadraticCurveTo(50, 2, 0, 6); x.fill();
    x.restore();
  }
  return c;
}
function billboardSprite(text: string, color: string) {
  const c = document.createElement('canvas');
  const x = setupCanvas(c, 420, 300);
  x.fillStyle = '#2a2d36'; x.fillRect(90, 150, 12, 150); x.fillRect(318, 150, 12, 150);
  x.fillStyle = '#0c0b14'; roundRect(x, 6, 10, 408, 150, 10); x.fill();
  x.strokeStyle = color; x.lineWidth = 5; roundRect(x, 16, 20, 388, 130, 8); x.stroke();
  x.fillStyle = color; x.font = '800 62px Unbounded Variable, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.shadowColor = color; x.shadowBlur = 18; x.fillText(text, 210, 86); x.shadowBlur = 0;
  return c;
}
function checkSprite() {
  const c = document.createElement('canvas');
  const x = setupCanvas(c, 300, 340);
  x.fillStyle = '#2a2d36'; x.fillRect(140, 150, 16, 190);
  for (let r = 0; r < 4; r++) for (let k = 0; k < 8; k++) { x.fillStyle = (r + k) % 2 ? '#111' : '#f3f3f3'; x.fillRect(10 + k * 35, 10 + r * 24, 35, 24); }
  x.fillStyle = '#ffd447'; roundRect(x, 10, 106, 280, 44, 6); x.fill();
  x.fillStyle = '#1a1300'; x.font = '800 26px Unbounded Variable, sans-serif'; x.textAlign = 'center'; x.fillText('CHECKPOINT', 150, 138);
  return c;
}

export default function NightCircuit({ demo, status, runId, onScore, onGameOver }: GameProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const statusRef = useLatest(status);
  const cbs = useLatest({ onScore, onGameOver });

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = setupCanvas(canvas, W, H);

    // ---------- sprites ----------
    const playerImg = carSprite('#ff2e63', '#ffd447');
    const carImgs = ['#3d7bff', '#f5f5f5', '#27c281', '#ffb020', '#8b5cf6', '#1f2430'].map((c) => carSprite(c, '#ffffff'));
    const lamp = lampSprite(), palm = palmSprite(), check = checkSprite();
    const boards = [billboardSprite('TURBO', '#4de8f0'), billboardSprite('ARENA', '#ff4f8b'), billboardSprite('DRIFT', '#ffd447'), billboardSprite('NEON', '#a78bfa')];

    // ---------- track ----------
    let segments: Segment[] = [];
    const lastY = () => (segments.length ? segments[segments.length - 1].p2.world.y : 0);
    const addSegment = (curve: number, y: number) => {
      const n = segments.length;
      segments.push({ index: n, p1: pt(n * SEG, lastY()), p2: pt((n + 1) * SEG, y), curve, dark: Math.floor(n / RUMBLE) % 2 === 1, sprites: [], cars: [], clip: 0, check: false, fog: 0 });
    };
    const addRoad = (enter: number, hold: number, leave: number, curve: number, hill: number) => {
      const startY = lastY(), endY = startY + hill * SEG, total = enter + hold + leave;
      for (let n = 0; n < enter; n++) addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
      for (let n = 0; n < hold; n++) addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
      for (let n = 0; n < leave; n++) addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
    };
    const L = { S: 25, M: 50, L: 100 }, CV = { E: 2, M: 4, H: 6 }, HL = { L: 20, M: 40, H: 60 };
    const build = () => {
      segments = [];
      addRoad(L.S, L.S, L.S, 0, 0);
      addRoad(L.M, L.M, L.M, 0, HL.L / 2); addRoad(L.M, L.M, L.M, 0, -HL.L / 2);
      addRoad(L.M, L.M, L.M, CV.M, HL.L);
      addRoad(L.L, L.L, L.L, 0, 0);
      addRoad(L.M, L.M, L.M, -CV.E, -HL.L);
      addRoad(L.L, L.M, L.L, CV.H, HL.M);
      addRoad(L.M, L.M, L.M, -CV.E, 0); addRoad(L.M, L.M, L.M, CV.M, HL.M); addRoad(L.M, L.M, L.M, CV.E, -HL.L);
      addRoad(L.M, L.M, L.M, -CV.E, HL.M); addRoad(L.M, L.M, L.M, -CV.M, -HL.M);
      addRoad(L.L, L.L, L.L, 0, HL.H);
      addRoad(L.L, L.L, L.L, -CV.M, 0);
      addRoad(L.L, L.M, L.L, CV.M, -HL.H);
      for (let i = 0; i < 6; i++) addRoad(10, 10, 10, 0, i % 2 ? -5 : 5);
      addRoad(L.L, L.L, L.L, -CV.H, HL.L);
      addRoad(L.M, L.M, L.M, CV.E, -HL.M);
      addRoad(L.L, L.L, L.L, 0, -lastY() / SEG);
      // scenery
      segments.forEach((s, i) => {
        if (i % 12 === 0) { s.sprites.push({ img: lamp, offset: -1.15, worldW: 240, solid: true }, { img: lamp, offset: 1.15, worldW: 240, solid: true }); }
        if (i % 5 === 2 && Math.random() < 0.8) s.sprites.push({ img: palm, offset: (Math.random() < 0.5 ? -1 : 1) * (1.6 + Math.random() * 2.2), worldW: 1000, solid: true });
        if (i % 90 === 45) s.sprites.push({ img: boards[(i / 90 | 0) % boards.length], offset: (i / 90 | 0) % 2 ? 1.5 : -1.5, worldW: 2000, solid: true });
        if (i > 0 && i % CHECK_EVERY === 0) { s.check = true; s.sprites.push({ img: check, offset: -1.25, worldW: 1300, solid: true }, { img: check, offset: 1.25, worldW: 1300, solid: true }); }
      });
    };
    build();
    const trackLen = () => segments.length * SEG;
    const findSeg = (z: number) => segments[Math.floor(z / SEG) % segments.length];

    // ---------- state ----------
    let position = 0, playerX = 0, speed = 0, steer = 0, timeLeft = 50, overtakes = 0, checks = 0, distance = 0;
    let cars: Car[] = [];
    let skyOff = 0, hillOff = 0, time = 0, shake = 0, msg = '', msgT = 0, over = false, overT = 0, reported = false, score = 0, lastScore = -1, nextCheck = -1;
    let aiTarget = 0, aiT = 0, bumpCd = 0;
    const keys: Record<string, boolean> = {};
    let touchDir = 0;
    const parts: Particle[] = [];

    const resetCars = () => {
      segments.forEach((s) => (s.cars = []));
      cars = [];
      for (let n = 0; n < 130; n++) {
        const offset = [-0.66, 0, 0.66][Math.floor(Math.random() * 3)] + (Math.random() - 0.5) * 0.15;
        const z = Math.floor(Math.random() * (segments.length - 40) + 40) * SEG;
        const car: Car = { offset, z, speed: MAX_SPEED * (0.32 + Math.random() * 0.25), img: carImgs[n % carImgs.length], passed: false };
        findSeg(z).cars.push(car); cars.push(car);
      }
    };
    const reset = () => {
      position = 0; playerX = 0; speed = 0; timeLeft = 50; overtakes = 0; checks = 0; distance = 0; nextCheck = -1;
      over = false; overT = 0; reported = false; score = 0; lastScore = -1; parts.length = 0; msg = 'Go!'; msgT = 1.2;
      resetCars();
      cbs.current.onScore?.(0);
    };
    reset();

    const handlers: [string, EventListener, EventTarget][] = [];
    if (!demo) {
      const kd = (e: KeyboardEvent) => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault(); keys[e.code] = true; };
      const ku = (e: KeyboardEvent) => { keys[e.code] = false; };
      const pd = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); touchDir = e.clientX - r.left < r.width / 2 ? -1 : 1; canvas.setPointerCapture(e.pointerId); };
      const pm = (e: PointerEvent) => { if (touchDir) { const r = canvas.getBoundingClientRect(); touchDir = e.clientX - r.left < r.width / 2 ? -1 : 1; } };
      const pu = () => { touchDir = 0; };
      const tm = (e: TouchEvent) => e.preventDefault();
      handlers.push(['keydown', kd as EventListener, window], ['keyup', ku as EventListener, window], ['pointerdown', pd as EventListener, canvas], ['pointermove', pm as EventListener, canvas], ['pointerup', pu as EventListener, canvas], ['pointercancel', pu as EventListener, canvas], ['touchmove', tm as EventListener, canvas]);
      handlers.forEach(([n, f, t]) => t.addEventListener(n, f, n === 'touchmove' ? { passive: false } : undefined));
    }

    const update = (dt: number) => {
      time += dt; shake *= 0.88; msgT -= dt; bumpCd -= dt; stepParticles(parts, dt);
      const playing = demo || statusRef.current === 'playing';
      if (!playing) return;
      const playerSeg = findSeg(position + PLAYER_Z);
      const speedPct = speed / MAX_SPEED;
      const dx = dt * 2 * speedPct;

      if (over) {
        speed = Math.max(0, speed - MAX_SPEED * dt * 0.6);
        position = (position + speed * dt) % trackLen();
        overT += dt;
        if (overT > 2) { if (demo) reset(); else if (!reported) { reported = true; cbs.current.onGameOver?.(score, { checkpoints: checks, overtakes }); } }
        return;
      }

      // input
      let dir = 0, brake = false;
      if (demo) {
        aiT -= dt;
        if (aiT <= 0) {
          aiT = 0.2;
          const lanes = [-0.62, 0, 0.62];
          let best = aiTarget, bestD = -1;
          for (const l of lanes) {
            let d = 9999;
            for (const c of cars) {
              let rel = c.z - position; if (rel < 0) rel += trackLen();
              if (rel < 40 * SEG && Math.abs(c.offset - l) < 0.35) d = Math.min(d, rel);
            }
            const bias = l === aiTarget ? 1.15 : 1;
            if (d * bias > bestD) { bestD = d * bias; best = l; }
          }
          aiTarget = best;
        }
        const err = aiTarget - playerX + playerSeg.curve * 0.05 * speedPct;
        dir = Math.abs(err) > 0.04 ? Math.sign(err) : 0;
      } else {
        if (keys.ArrowLeft || keys.KeyA) dir -= 1;
        if (keys.ArrowRight || keys.KeyD) dir += 1;
        if (keys.ArrowDown || keys.KeyS) brake = true;
        if (touchDir) dir = touchDir;
      }
      steer += (dir - steer) * Math.min(1, dt * 10);
      playerX += dx * steer;
      playerX -= dx * speedPct * playerSeg.curve * 0.3;

      // auto-accelerate; brake slows
      if (brake) speed -= MAX_SPEED * dt;
      else speed += (MAX_SPEED / 4.5) * dt;
      const off = Math.abs(playerX) > 1;
      if (off && speed > MAX_SPEED / 4) speed -= (MAX_SPEED / 1.6) * dt;
      speed = Math.max(0, Math.min(MAX_SPEED, speed));
      playerX = Math.max(-2.6, Math.min(2.6, playerX));

      if (off && speed > MAX_SPEED / 5) {
        if (Math.random() < 0.6) parts.push({ x: W / 2 + (Math.random() - 0.5) * 200, y: H - 30, vx: (Math.random() - 0.5) * 200, vy: -80 - Math.random() * 120, life: 0.5, max: 0.5, size: 8, color: '#5a4a3a', g: 300 });
        shake = Math.max(shake, 3);
        for (const sp of playerSeg.sprites) {
          if (!sp.solid) continue;
          const sw = sp.worldW / ROAD_W;
          const sx = sp.offset + (sp.offset > 0 ? sw / 2 : -sw / 2);
          if (Math.abs(playerX - sx) < sw * 0.22 + 0.1) {
            speed = MAX_SPEED / 6; position = playerSeg.p1.world.z - PLAYER_Z; shake = 16;
            if (!demo) sfx.explode();
            break;
          }
        }
      }

      // traffic
      for (const c of cars) {
        const old = findSeg(c.z);
        c.z = (c.z + c.speed * dt) % trackLen();
        const nw = findSeg(c.z);
        if (old !== nw) { old.cars.splice(old.cars.indexOf(c), 1); nw.cars.push(c); }
      }
      for (const c of playerSeg.cars) {
        if (speed > c.speed && Math.abs(playerX - c.offset) < 0.2) {
          speed = c.speed * (c.speed / speed);
          position = (c.z - PLAYER_Z + trackLen()) % trackLen();
          shake = 12;
          if (bumpCd <= 0 && !demo) { sfx.hit(); tone(90, 0.2, 'sawtooth', 0.15); }
          bumpCd = 0.3;
          break;
        }
      }

      const prevPos = position;
      position = (position + speed * dt) % trackLen();
      const moved = (position - prevPos + trackLen()) % trackLen();
      distance += moved;
      // overtakes: count cars that move from ahead to behind
      for (const c of cars) {
        let rel = c.z - position; if (rel > trackLen() / 2) rel -= trackLen(); if (rel < -trackLen() / 2) rel += trackLen();
        if (!c.passed && rel < 0 && rel > -SEG * 4) { c.passed = true; overtakes++; }
        if (c.passed && rel > SEG * 8) c.passed = false;
      }
      skyOff += playerSeg.curve * 0.0006 * speedPct * 60 * dt;
      hillOff += playerSeg.curve * 0.0012 * speedPct * 60 * dt;

      // timer & checkpoints
      timeLeft -= dt;
      if (playerSeg.check && playerSeg.index !== nextCheck) {
        nextCheck = playerSeg.index; checks++; timeLeft += 22; msg = 'Checkpoint +22s'; msgT = 1.6;
        if (!demo) sfx.win();
      }
      if (timeLeft <= 0) {
        timeLeft = 0; over = true; overT = 0; msg = 'Time up'; msgT = 3;
        if (!demo) sfx.over();
      }
      if (!demo && Math.random() < 0.06) tone(55 + speedPct * 110, 0.08, 'sawtooth', 0.025);
      score = Math.floor(distance / 150) + overtakes * 100 + checks * 500;
      if (score !== lastScore) { lastScore = score; cbs.current.onScore?.(score); }
    };

    // ---------- background layers ----------
    const sky = document.createElement('canvas');
    const s = setupCanvas(sky, W, H);
    const sg = s.createLinearGradient(0, 0, 0, H * 0.6);
    sg.addColorStop(0, '#05030f'); sg.addColorStop(0.6, '#1c0f3a'); sg.addColorStop(1, '#4a1a52');
    s.fillStyle = sg; s.fillRect(0, 0, W, H);
    for (let i = 0; i < 160; i++) { s.fillStyle = `rgba(255,255,255,${Math.random() * 0.8})`; s.fillRect(Math.random() * W, Math.random() * H * 0.45, 1.5, 1.5); }
    const moon = s.createRadialGradient(760, 90, 0, 760, 90, 90);
    moon.addColorStop(0, 'rgba(255,250,235,1)'); moon.addColorStop(0.35, 'rgba(255,240,220,0.95)'); moon.addColorStop(0.4, 'rgba(255,200,240,0.25)'); moon.addColorStop(1, 'rgba(255,200,240,0)');
    s.fillStyle = moon; s.fillRect(640, 0, 240, 200);

    const layer = (wid: number, draw: (x: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); draw(setupCanvas(c, wid, H)); return { c, wid }; };
    const city = layer(1920, (x) => {
      let bx = 0;
      while (bx < 1920) {
        const bw = 40 + Math.random() * 90, bh = 60 + Math.random() * 170;
        x.fillStyle = '#140c26'; x.fillRect(bx, H * 0.56 - bh, bw, bh + 10);
        x.fillStyle = 'rgba(255,190,120,0.55)';
        for (let wy = H * 0.56 - bh + 8; wy < H * 0.56 - 6; wy += 11) for (let wx = bx + 5; wx < bx + bw - 6; wx += 9) if (Math.random() < 0.2) x.fillRect(wx, wy, 4, 5);
        if (Math.random() < 0.15) { x.fillStyle = '#ff2e63'; x.fillRect(bx + bw / 2 - 1, H * 0.56 - bh - 14, 2, 14); x.fillRect(bx + bw / 2 - 2, H * 0.56 - bh - 16, 4, 3); }
        bx += bw + 3;
      }
    });
    const hills = layer(1920, (x) => {
      x.fillStyle = '#0b0818';
      x.beginPath(); x.moveTo(0, H);
      for (let i = 0; i <= 1920; i += 10) x.lineTo(i, H * 0.58 - 30 - Math.sin(i * 0.006) * 22 - Math.sin(i * 0.017 + 1) * 10);
      x.lineTo(1920, H); x.closePath(); x.fill();
    });

    const poly = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, x4: number, y4: number, c: string) => {
      ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4); ctx.closePath(); ctx.fill();
    };
    const project = (p: Pt, camX: number, camY: number, camZ: number) => {
      p.camera.x = p.world.x - camX; p.camera.y = p.world.y - camY; p.camera.z = p.world.z - camZ;
      p.screen.scale = CAM_DEPTH / p.camera.z;
      p.screen.x = Math.round(W / 2 + p.screen.scale * p.camera.x * W / 2);
      p.screen.y = Math.round(H / 2 - p.screen.scale * p.camera.y * H / 2);
      p.screen.w = Math.round(p.screen.scale * ROAD_W * W / 2);
    };
    const drawLayer = (l: { c: HTMLCanvasElement; wid: number }, off: number, y: number) => {
      let o = ((off % 1) + 1) % 1 * l.wid;
      ctx.drawImage(l.c, -o, y, l.wid, H);
      if (o + W > l.wid) ctx.drawImage(l.c, l.wid - o, y, l.wid, H);
      void o; o = 0;
    };
    const drawSprite = (img: HTMLCanvasElement, worldW: number, scale: number, destX: number, destY: number, offX: number, clipY: number) => {
      const destW = scale * worldW * W / 2;
      const ratio = img.height / img.width;
      const destH = destW * ratio;
      const x = destX + destW * offX, y = destY - destH;
      const clipH = clipY ? Math.max(0, y + destH - clipY) : 0;
      if (clipH >= destH || destW < 1) return;
      const srcH = img.height * (1 - clipH / destH);
      ctx.drawImage(img, 0, 0, img.width, srcH, x, y, destW, destH - clipH);
    };

    const render = () => {
      ctx.save();
      if (shake > 0.5) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      const base = findSeg(position);
      const basePct = (position % SEG) / SEG;
      const playerSeg = findSeg(position + PLAYER_Z);
      const playerPct = ((position + PLAYER_Z) % SEG) / SEG;
      const playerY = playerSeg.p1.world.y + (playerSeg.p2.world.y - playerSeg.p1.world.y) * playerPct;

      ctx.drawImage(sky, 0, 0, W, H);
      const climb = playerY / 40;
      drawLayer(city, skyOff, climb * 0.2);
      drawLayer(hills, hillOff, climb * 0.4);

      let maxY = H, x = 0, dx = -(base.curve * basePct);
      for (let n = 0; n < DRAW; n++) {
        const seg = segments[(base.index + n) % segments.length];
        const looped = seg.index < base.index;
        seg.fog = Math.min(1, Math.pow(n / DRAW, 1.6) * 1.1);
        seg.clip = maxY;
        const camZ = position - (looped ? trackLen() : 0);
        project(seg.p1, playerX * ROAD_W - x, playerY + CAM_H, camZ);
        project(seg.p2, playerX * ROAD_W - x - dx, playerY + CAM_H, camZ);
        x += dx; dx += seg.curve;
        if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) continue;
        const { x: x1, y: y1, w: w1 } = seg.p1.screen, { x: x2, y: y2, w: w2 } = seg.p2.screen;
        const r1 = w1 / 6, r2 = w2 / 6, l1 = w1 / 32, l2 = w2 / 32;
        ctx.fillStyle = seg.dark ? '#0d2219' : '#10291e'; ctx.fillRect(0, y2, W, y1 - y2);
        const rumble = seg.check ? (seg.dark ? '#111' : '#f3f3f3') : seg.dark ? '#c3133d' : '#eaeaea';
        poly(x1 - w1 - r1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - r2, y2, rumble);
        poly(x1 + w1 + r1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + r2, y2, rumble);
        poly(x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, seg.check ? (seg.dark ? '#f3f3f3' : '#111') : seg.dark ? '#2a2a33' : '#2f2f39');
        if (!seg.dark && !seg.check) {
          const lw1 = (w1 * 2) / LANES, lw2 = (w2 * 2) / LANES;
          let lx1 = x1 - w1 + lw1, lx2 = x2 - w2 + lw2;
          for (let l = 1; l < LANES; l++, lx1 += lw1, lx2 += lw2) poly(lx1 - l1 / 2, y1, lx1 + l1 / 2, y1, lx2 + l2 / 2, y2, lx2 - l2 / 2, y2, '#d8d8d8');
        }
        if (seg.fog > 0.02) { ctx.fillStyle = `rgba(28,15,52,${seg.fog})`; ctx.fillRect(0, y2, W, y1 - y2); }
        maxY = y2;
      }

      // sprites and cars, back to front
      for (let n = DRAW - 1; n > 0; n--) {
        const seg = segments[(base.index + n) % segments.length];
        if (seg.p1.camera.z <= CAM_DEPTH) continue;
        for (const c of seg.cars) {
          const pct = (c.z % SEG) / SEG;
          const scale = seg.p1.screen.scale + (seg.p2.screen.scale - seg.p1.screen.scale) * pct;
          const sx = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * pct + scale * c.offset * ROAD_W * W / 2;
          const sy = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * pct;
          ctx.globalAlpha = 1 - seg.fog * 0.8;
          drawSprite(c.img, CAR_W, scale, sx, sy, -0.5, seg.clip);
          ctx.globalAlpha = 1;
        }
        for (const sp of seg.sprites) {
          const scale = seg.p1.screen.scale;
          const sx = seg.p1.screen.x + scale * sp.offset * ROAD_W * W / 2;
          ctx.globalAlpha = 1 - seg.fog * 0.85;
          drawSprite(sp.img, sp.worldW, scale, sx, seg.p1.screen.y, sp.offset < 0 ? -1 : 0, seg.clip);
          ctx.globalAlpha = 1;
        }
      }

      // headlight pool
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const hl = ctx.createRadialGradient(W / 2, H - 40, 10, W / 2, H - 120, 320);
      hl.addColorStop(0, 'rgba(255,240,200,0.16)'); hl.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = hl; ctx.fillRect(0, H * 0.45, W, H * 0.55);
      ctx.restore();

      // player car
      const bounce = (speed / MAX_SPEED) * (Math.random() < 0.5 ? -1 : 1) * 1.5 * (Math.abs(playerX) > 1 ? 3 : 1);
      const pw = 300, ph = pw * (playerImg.height / playerImg.width);
      ctx.save();
      ctx.translate(W / 2, H - 14 + bounce);
      ctx.transform(1, 0, steer * -0.06, 1, 0, 0);
      ctx.rotate(steer * 0.03);
      ctx.drawImage(playerImg, -pw / 2, -ph, pw, ph);
      if (speed > MAX_SPEED * 0.1) {
        ctx.globalCompositeOperation = 'lighter';
        for (const ex of [-pw * 0.21, pw * 0.21]) {
          const fg = ctx.createRadialGradient(ex, -ph * 0.17, 0, ex, -ph * 0.17, 16);
          fg.addColorStop(0, 'rgba(255,160,80,0.6)'); fg.addColorStop(1, 'rgba(255,80,40,0)');
          ctx.fillStyle = fg; ctx.fillRect(ex - 16, -ph * 0.17 - 16, 32, 32);
        }
        const tl = ctx.createRadialGradient(0, -ph * 0.48, 0, 0, -ph * 0.48, pw * 0.6);
        tl.addColorStop(0, 'rgba(255,40,70,0.12)'); tl.addColorStop(1, 'rgba(255,40,70,0)');
        ctx.fillStyle = tl; ctx.fillRect(-pw * 0.6, -ph, pw * 1.2, ph);
      }
      ctx.restore();
      drawParticles(ctx, parts);

      // speed streaks
      const sp = speed / MAX_SPEED;
      if (sp > 0.75) {
        ctx.strokeStyle = `rgba(255,255,255,${(sp - 0.75) * 0.5})`; ctx.lineWidth = 2;
        for (let i = 0; i < 10; i++) {
          const a = Math.random() * Math.PI * 2, r1 = 220 + Math.random() * 200;
          ctx.beginPath(); ctx.moveTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1 * 0.6); ctx.lineTo(W / 2 + Math.cos(a) * (r1 + 80), H / 2 + Math.sin(a) * (r1 + 80) * 0.6); ctx.stroke();
        }
      }

      // HUD
      ctx.fillStyle = 'rgba(6,4,14,0.6)'; roundRect(ctx, 18, 16, 210, 70, 16); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '700 26px Unbounded Variable, sans-serif'; ctx.fillText(String(score), 34, 50);
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = '600 13px Onest Variable, sans-serif';
      ctx.fillText(`${Math.floor(distance / 150)} m   ${overtakes} passed`, 34, 72);
      // timer
      const tCol = timeLeft < 10 ? (Math.floor(time * 4) % 2 ? '#ff4f6d' : '#fff') : '#fff';
      ctx.fillStyle = 'rgba(6,4,14,0.6)'; roundRect(ctx, W / 2 - 70, 16, 140, 58, 16); ctx.fill();
      ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = '600 11px Onest Variable, sans-serif'; ctx.fillText('Time', W / 2, 33);
      ctx.fillStyle = tCol; ctx.font = '700 26px Unbounded Variable, sans-serif'; ctx.fillText(timeLeft.toFixed(1), W / 2, 64);
      // speedo
      const kmh = Math.round((speed / MAX_SPEED) * 290);
      ctx.fillStyle = 'rgba(6,4,14,0.6)'; roundRect(ctx, W - 178, 16, 160, 70, 16); ctx.fill();
      ctx.fillStyle = '#ffd447'; ctx.font = '700 30px Unbounded Variable, sans-serif'; ctx.textAlign = 'right'; ctx.fillText(String(kmh), W - 70, 58);
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = '600 13px Onest Variable, sans-serif'; ctx.fillText('km/h', W - 30, 58);
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; roundRect(ctx, W - 162, 68, 128, 6, 3); ctx.fill();
      ctx.fillStyle = '#ffd447'; roundRect(ctx, W - 162, 68, 128 * (speed / MAX_SPEED), 6, 3); ctx.fill();
      ctx.textAlign = 'left';
      if (msgT > 0) {
        ctx.globalAlpha = Math.min(1, msgT * 2); ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
        ctx.font = '800 40px Unbounded Variable, sans-serif'; ctx.fillText(msg, W / 2, H * 0.36); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
      }
      ctx.restore();
    };

    const stop = startLoop(update, render, 60);
    return () => { stop(); handlers.forEach(([n, f, t]) => t.removeEventListener(n, f)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, demo]);

  return <canvas ref={ref} className="game-canvas" style={{ aspectRatio: `${W}/${H}`, touchAction: 'none' }} />;
}
