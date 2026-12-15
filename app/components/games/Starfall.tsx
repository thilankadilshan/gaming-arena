'use client';
import { useEffect, useRef } from 'react';
import { GameProps, setupCanvas, startLoop, useLatest, Particle, burst, stepParticles, drawParticles, pointerPos, roundRect } from '@/lib/games/engine';
import { sfx } from '@/lib/games/sfx';

const W = 480, H = 720;
type Enemy = { kind: 'drone' | 'fighter' | 'tank' | 'boss'; x: number; y: number; hp: number; max: number; t: number; ox: number; oy: number; phase: number; cd: number; flash: number; pts: number; r: number };
type Bullet = { x: number; y: number; vx: number; vy: number; r: number; color: string };
type Pick = { x: number; y: number; kind: 'P' | 'S' | 'B'; t: number };
const PICK_COLORS = { P: '#ff9c3f', S: '#4de8f0', B: '#ff4f8b' };

export default function Starfall({ demo, status, runId, onScore, onGameOver }: GameProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const statusRef = useLatest(status);
  const cbs = useLatest({ onScore, onGameOver });

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = setupCanvas(canvas, W, H);
    let p = { x: W / 2, y: H - 110, inv: 0, shield: false, power: 1, bombs: 2, lives: 3, fireCd: 0 };
    let enemies: Enemy[] = [], shots: Bullet[] = [], ebullets: Bullet[] = [], picks: Pick[] = [];
    let wave = 0, waveDelay = 1.5, score = 0, time = 0, shake = 0, bombFlash = 0, scroll = 0, msg = '', msgT = 0;
    let over = false, overT = 0, reported = false;
    const keys: Record<string, boolean> = {};
    let drag: { x: number; y: number } | null = null;
    const parts: Particle[] = [];

    const reset = () => {
      p = { x: W / 2, y: H - 110, inv: 2, shield: false, power: 1, bombs: 2, lives: 3, fireCd: 0 };
      enemies = []; shots = []; ebullets = []; picks = []; wave = 0; waveDelay = 1.2; score = 0; over = false; overT = 0; reported = false;
      parts.length = 0;
      cbs.current.onScore?.(0);
    };
    reset();

    const spawnWave = () => {
      wave++;
      if (wave % 5 === 0) {
        const hp = 140 + wave * 20;
        enemies.push({ kind: 'boss', x: W / 2, y: -120, hp, max: hp, t: 0, ox: W / 2, oy: 150, phase: 0, cd: 2, flash: 0, pts: 5000, r: 70 });
        msg = 'Warning: mothership'; msgT = 2.2;
        return;
      }
      msg = `Wave ${wave}`; msgT = 1.4;
      const pattern = wave % 4;
      const n = 6 + Math.min(wave, 10);
      for (let i = 0; i < n; i++) {
        const kind: Enemy['kind'] = wave > 2 && i % 5 === 4 ? 'tank' : wave > 1 && i % 3 === 0 ? 'fighter' : 'drone';
        const hp = kind === 'tank' ? 8 + wave : kind === 'fighter' ? 3 : 1 + Math.floor(wave / 4);
        let ox: number, oy: number;
        if (pattern === 0) { ox = 60 + (i % 6) * 72; oy = 90 + Math.floor(i / 6) * 60; }
        else if (pattern === 1) { const a = (i / n) * Math.PI; ox = W / 2 + Math.cos(a) * 170; oy = 110 + Math.sin(a) * 110; }
        else if (pattern === 2) { ox = W / 2 + (i - n / 2) * 30; oy = 80 + Math.abs(i - n / 2) * 18; }
        else { ox = 60 + (i % 7) * 60; oy = 80 + Math.floor(i / 7) * 55 + (i % 2) * 22; }
        enemies.push({ kind, x: i % 2 ? -40 : W + 40, y: -60 - i * 40, hp, max: hp, t: -i * 0.18, ox, oy, phase: Math.random() * 6, cd: 1.5 + Math.random() * 3, flash: 0, pts: kind === 'tank' ? 500 : kind === 'fighter' ? 200 : 100, r: kind === 'tank' ? 26 : kind === 'fighter' ? 18 : 15 });
      }
    };

    const fireAt = (e: Enemy, speed: number, spread = 0, count = 1, color = '#ff6b9a') => {
      const base = Math.atan2(p.y - e.y, p.x - e.x);
      for (let i = 0; i < count; i++) {
        const a = base + (count > 1 ? (i - (count - 1) / 2) * spread : 0);
        ebullets.push({ x: e.x, y: e.y + e.r * 0.5, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r: 5, color });
      }
    };

    const hurt = () => {
      if (p.inv > 0 || demo) return;
      if (p.shield) { p.shield = false; p.inv = 1.2; sfx.hit(); burst(parts, p.x, p.y, '#4de8f0', 30, 240, 3); return; }
      p.lives--; p.inv = 2.5; p.power = Math.max(1, p.power - 1); p.bombs = Math.max(p.bombs, 2); shake = 16;
      burst(parts, p.x, p.y, '#ffffff', 50, 320, 4); burst(parts, p.x, p.y, '#ff9c3f', 40, 260, 5);
      sfx.explode();
      if (p.lives <= 0) { over = true; overT = 0; }
    };
    const bomb = () => {
      if (p.bombs <= 0 || over) return;
      p.bombs--; bombFlash = 1; shake = 18; ebullets = [];
      if (!demo) sfx.explode();
      enemies.forEach((e) => { e.hp -= e.kind === 'boss' ? 30 : 12; e.flash = 0.2; });
    };

    const handlers: [string, EventListener, EventTarget][] = [];
    if (!demo) {
      const kd = (e: KeyboardEvent) => {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
        keys[e.code] = true;
        if (e.code === 'Space' && statusRef.current === 'playing') bomb();
      };
      const ku = (e: KeyboardEvent) => { keys[e.code] = false; };
      const pd = (e: PointerEvent) => { drag = pointerPos(canvas, e, W, H); canvas.setPointerCapture(e.pointerId); };
      const pm = (e: PointerEvent) => {
        if (!drag || statusRef.current !== 'playing') return;
        const q = pointerPos(canvas, e, W, H);
        p.x += (q.x - drag.x) * 1.3; p.y += (q.y - drag.y) * 1.3; drag = q;
      };
      const pu = () => { drag = null; };
      const tm = (e: TouchEvent) => e.preventDefault();
      handlers.push(['keydown', kd as EventListener, window], ['keyup', ku as EventListener, window], ['pointerdown', pd as EventListener, canvas], ['pointermove', pm as EventListener, canvas], ['pointerup', pu as EventListener, canvas], ['touchmove', tm as EventListener, canvas]);
      handlers.forEach(([n, f, t]) => t.addEventListener(n, f, n === 'touchmove' ? { passive: false } : undefined));
    }

    const kill = (e: Enemy, i: number) => {
      enemies.splice(i, 1);
      score += e.pts; cbs.current.onScore?.(score);
      const big = e.kind === 'boss';
      burst(parts, e.x, e.y, '#ffffff', big ? 80 : 14, big ? 400 : 200, big ? 6 : 3);
      burst(parts, e.x, e.y, e.kind === 'tank' ? '#ff9c3f' : '#c77dff', big ? 120 : 22, big ? 340 : 220, big ? 7 : 4);
      shake = Math.max(shake, big ? 24 : e.kind === 'tank' ? 8 : 3);
      if (!demo) (big ? sfx.explode() : sfx.small());
      const roll = Math.random();
      if (big) { picks.push({ x: e.x - 30, y: e.y, kind: 'P', t: 0 }, { x: e.x + 30, y: e.y, kind: 'S', t: 0 }, { x: e.x, y: e.y, kind: 'B', t: 0 }); msg = 'Mothership down'; msgT = 2; }
      else if (roll < (e.kind === 'tank' ? 0.5 : 0.06)) picks.push({ x: e.x, y: e.y, kind: roll < 0.025 ? 'B' : Math.random() < 0.6 ? 'P' : 'S', t: 0 });
    };

    const update = (dt: number) => {
      time += dt; shake *= 0.9; bombFlash = Math.max(0, bombFlash - dt * 2); msgT -= dt;
      scroll = (scroll + dt * 40) % H;
      stepParticles(parts, dt);
      const playing = demo || statusRef.current === 'playing';
      if (!playing) return;
      if (over) { overT += dt; if (overT > 1.5) { if (demo) reset(); else if (!reported) { reported = true; cbs.current.onGameOver?.(score, { wave }); } } return; }

      // player
      p.inv -= dt;
      if (demo) {
        let tx = W / 2, ty = H - 120;
        const target = enemies.filter((e) => e.y > 0).sort((a, b) => b.y - a.y)[0];
        if (target) tx = target.x;
        for (const b of ebullets) {
          const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy);
          if (d < 110 && b.y < p.y + 20) { tx += (dx / d) * 160; ty += (dy / d) * 60; }
        }
        p.x += Math.max(-1, Math.min(1, (tx - p.x) / 40)) * 300 * dt;
        p.y += Math.max(-1, Math.min(1, (ty - p.y) / 40)) * 200 * dt;
        if (ebullets.length > 40 && p.bombs > 0 && Math.random() < 0.002) bomb();
      } else {
        const sp = 330;
        if (keys.ArrowLeft || keys.KeyA) p.x -= sp * dt;
        if (keys.ArrowRight || keys.KeyD) p.x += sp * dt;
        if (keys.ArrowUp || keys.KeyW) p.y -= sp * dt;
        if (keys.ArrowDown || keys.KeyS) p.y += sp * dt;
      }
      p.x = Math.max(20, Math.min(W - 20, p.x)); p.y = Math.max(60, Math.min(H - 30, p.y));
      p.fireCd -= dt;
      if (p.fireCd <= 0) {
        p.fireCd = 0.11;
        const pw = p.power;
        shots.push({ x: p.x - 6, y: p.y - 20, vx: 0, vy: -820, r: 3, color: '#fff3c4' }, { x: p.x + 6, y: p.y - 20, vx: 0, vy: -820, r: 3, color: '#fff3c4' });
        if (pw >= 2) shots.push({ x: p.x - 14, y: p.y - 6, vx: -110, vy: -780, r: 3, color: '#ffc47a' }, { x: p.x + 14, y: p.y - 6, vx: 110, vy: -780, r: 3, color: '#ffc47a' });
        if (pw >= 3) shots.push({ x: p.x - 20, y: p.y, vx: -240, vy: -720, r: 3, color: '#ff9c3f' }, { x: p.x + 20, y: p.y, vx: 240, vy: -720, r: 3, color: '#ff9c3f' });
        if (pw >= 4) shots.push({ x: p.x, y: p.y - 26, vx: 0, vy: -900, r: 5, color: '#c77dff' });
        if (!demo && Math.random() < 0.35) sfx.shoot();
      }

      // waves
      if (!enemies.length) { waveDelay -= dt; if (waveDelay <= 0) { spawnWave(); waveDelay = 1.6; } }

      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        e.t += dt; e.flash = Math.max(0, e.flash - dt);
        if (e.t < 0) continue;
        if (e.kind === 'boss') {
          if (e.y < e.oy) e.y += 60 * dt;
          else {
            e.x = W / 2 + Math.sin(e.t * 0.6) * 140;
            e.cd -= dt;
            if (e.cd <= 0) {
              e.phase = (e.phase + 1) % 3;
              if (e.phase === 0) { for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2 + e.t; ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, r: 6, color: '#ff4f8b' }); } e.cd = 1.4; }
              else if (e.phase === 1) { fireAt(e, 260, 0.18, 5, '#ffd447'); e.cd = 0.9; }
              else { for (const sx of [-50, 50]) ebullets.push({ x: e.x + sx, y: e.y + 30, vx: 0, vy: 300, r: 7, color: '#4de8f0' }); e.cd = 0.35; if (Math.random() < 0.2) e.cd = 1.2; }
            }
          }
        } else {
          // fly into formation then sway / dive
          const k = Math.min(1, e.t / 1.6);
          const ease = 1 - Math.pow(1 - k, 3);
          const sx = e.ox + Math.sin(time * 1.2 + e.phase) * 26;
          const sy = e.oy + Math.sin(time * 2 + e.phase) * 6;
          if (k < 1) { e.x += (sx - e.x) * ease * 0.12; e.y += (sy - e.y) * ease * 0.12; }
          else { e.x += (sx - e.x) * 0.1; e.y += (sy - e.y) * 0.1; }
          if (e.kind === 'drone' && k >= 1 && Math.random() < 0.0008 * Math.min(wave, 8)) { e.oy = H + 80; }
          if (e.y > H + 60) { e.y = -40; e.oy = 90 + Math.random() * 120; }
          e.cd -= dt;
          if (e.cd <= 0 && k >= 1 && e.y < p.y - 80) {
            if (e.kind === 'fighter') { fireAt(e, 220); e.cd = 2 + Math.random() * 2; }
            else if (e.kind === 'tank') { fireAt(e, 180, 0.3, 3, '#ffd447'); e.cd = 2.5 + Math.random(); }
            else { if (wave > 3) fireAt(e, 170); e.cd = 3 + Math.random() * 4; }
          }
        }
        if (e.hp <= 0) { kill(e, i); continue; }
        if (Math.hypot(e.x - p.x, e.y - p.y) < e.r + 12) { if (e.kind !== 'boss') { e.hp = 0; kill(e, i); } hurt(); }
      }

      for (let i = shots.length - 1; i >= 0; i--) {
        const s = shots[i]; s.x += s.vx * dt; s.y += s.vy * dt;
        if (s.y < -20) { shots.splice(i, 1); continue; }
        for (let j = enemies.length - 1; j >= 0; j--) {
          const e = enemies[j];
          if (e.t < 0) continue;
          if (Math.abs(s.x - e.x) < e.r && Math.abs(s.y - e.y) < e.r * (e.kind === 'boss' ? 0.6 : 1)) {
            e.hp -= s.r > 4 ? 2 : 1; e.flash = 0.06; shots.splice(i, 1);
            burst(parts, s.x, s.y, '#fff3c4', 2, 90, 2);
            if (e.hp <= 0) kill(e, j);
            break;
          }
        }
      }
      for (let i = ebullets.length - 1; i >= 0; i--) {
        const b = ebullets[i]; b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.y > H + 20 || b.y < -40 || b.x < -20 || b.x > W + 20) { ebullets.splice(i, 1); continue; }
        if (Math.hypot(b.x - p.x, b.y - p.y) < b.r + 6) { ebullets.splice(i, 1); hurt(); }
      }
      for (let i = picks.length - 1; i >= 0; i--) {
        const k = picks[i]; k.t += dt; k.y += 90 * dt; k.x += Math.sin(k.t * 3) * 0.6;
        if (Math.hypot(k.x - p.x, k.y - p.y) < 30) {
          picks.splice(i, 1);
          if (k.kind === 'P') p.power = Math.min(4, p.power + 1);
          if (k.kind === 'S') p.shield = true;
          if (k.kind === 'B') p.bombs = Math.min(5, p.bombs + 1);
          if (!demo) sfx.powerup();
          burst(parts, k.x, k.y, PICK_COLORS[k.kind], 18, 180, 3);
        } else if (k.y > H + 20) picks.splice(i, 1);
      }
    };

    // background layers
    const bg = document.createElement('canvas');
    const b = setupCanvas(bg, W, H);
    const g = b.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#120a26'); g.addColorStop(1, '#05030d');
    b.fillStyle = g; b.fillRect(0, 0, W, H);
    for (const [x, y, r, c] of [[100, 200, 220, 'rgba(199,125,255,0.16)'], [380, 520, 260, 'rgba(77,232,240,0.09)'], [260, 680, 200, 'rgba(255,79,139,0.08)']] as [number, number, number, string][]) {
      const n = b.createRadialGradient(x, y, 0, x, y, r); n.addColorStop(0, c); n.addColorStop(1, 'rgba(0,0,0,0)'); b.fillStyle = n; b.fillRect(0, 0, W, H);
    }
    const stars = Array.from({ length: 140 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: Math.random() * 1.6 + 0.3, z: Math.random() * 2 + 0.5 }));

    const drawShip = (x: number, y: number) => {
      ctx.save(); ctx.translate(x, y);
      // flame
      ctx.globalCompositeOperation = 'lighter';
      const fl = 14 + Math.random() * 10;
      const fg = ctx.createLinearGradient(0, 14, 0, 14 + fl); fg.addColorStop(0, 'rgba(255,240,200,0.95)'); fg.addColorStop(0.4, 'rgba(255,140,60,0.8)'); fg.addColorStop(1, 'rgba(255,60,120,0)');
      ctx.fillStyle = fg;
      for (const sx of [-7, 7]) { ctx.beginPath(); ctx.moveTo(sx - 4, 14); ctx.lineTo(sx + 4, 14); ctx.lineTo(sx, 14 + fl); ctx.closePath(); ctx.fill(); }
      ctx.globalCompositeOperation = 'source-over';
      // wings
      const wg = ctx.createLinearGradient(-26, 0, 26, 0); wg.addColorStop(0, '#5a3a9a'); wg.addColorStop(0.5, '#c9b6ff'); wg.addColorStop(1, '#5a3a9a');
      ctx.fillStyle = wg;
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(26, 12); ctx.lineTo(22, 18); ctx.lineTo(8, 12); ctx.lineTo(-8, 12); ctx.lineTo(-22, 18); ctx.lineTo(-26, 12); ctx.closePath(); ctx.fill();
      // body
      const bgr = ctx.createLinearGradient(-9, 0, 9, 0); bgr.addColorStop(0, '#d8dceb'); bgr.addColorStop(0.5, '#ffffff'); bgr.addColorStop(1, '#8a90a8');
      ctx.fillStyle = bgr;
      ctx.beginPath(); ctx.moveTo(0, -26); ctx.quadraticCurveTo(10, -8, 10, 14); ctx.lineTo(-10, 14); ctx.quadraticCurveTo(-10, -8, 0, -26); ctx.fill();
      ctx.fillStyle = '#4de8f0'; ctx.beginPath(); ctx.ellipse(0, -8, 4, 8, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.ellipse(-1.5, -11, 1.5, 3, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#ff4f8b'; ctx.fillRect(-25, 10, 3, 6); ctx.fillRect(22, 10, 3, 6);
      ctx.restore();
    };
    const drawEnemy = (e: Enemy) => {
      ctx.save(); ctx.translate(e.x, e.y);
      const white = e.flash > 0;
      if (e.kind === 'drone') {
        ctx.rotate(Math.sin(time * 3 + e.phase) * 0.2);
        ctx.fillStyle = white ? '#fff' : '#7b3fc4';
        ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(16, -6); ctx.lineTo(8, -12); ctx.lineTo(0, -4); ctx.lineTo(-8, -12); ctx.lineTo(-16, -6); ctx.closePath(); ctx.fill();
        ctx.fillStyle = white ? '#fff' : '#e3c6ff'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, 7); ctx.fill();
        ctx.fillStyle = '#ff4f8b'; ctx.beginPath(); ctx.arc(0, 1, 3, 0, 7); ctx.fill();
      } else if (e.kind === 'fighter') {
        ctx.fillStyle = white ? '#fff' : '#2b8a9a';
        ctx.beginPath(); ctx.moveTo(0, 20); ctx.lineTo(20, -4); ctx.lineTo(18, -16); ctx.lineTo(6, -8); ctx.lineTo(0, -18); ctx.lineTo(-6, -8); ctx.lineTo(-18, -16); ctx.lineTo(-20, -4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = white ? '#fff' : '#9ff6ff'; ctx.beginPath(); ctx.ellipse(0, 2, 5, 9, 0, 0, 7); ctx.fill();
      } else if (e.kind === 'tank') {
        const tg = ctx.createLinearGradient(0, -26, 0, 26); tg.addColorStop(0, white ? '#fff' : '#ffb26b'); tg.addColorStop(1, white ? '#fff' : '#8a3a10');
        ctx.fillStyle = tg;
        ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3 + Math.PI / 6; ctx.lineTo(Math.cos(a) * 28, Math.sin(a) * 24); } ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#2a1206'; ctx.beginPath(); ctx.arc(0, 4, 9, 0, 7); ctx.fill();
        ctx.fillStyle = '#ffd447'; ctx.beginPath(); ctx.arc(0, 4, 4 + Math.sin(time * 6) * 1.5, 0, 7); ctx.fill();
        // hp bar
        ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(-20, -34, 40, 4); ctx.fillStyle = '#ffd447'; ctx.fillRect(-20, -34, 40 * (e.hp / e.max), 4);
      } else {
        const bgr = ctx.createLinearGradient(0, -60, 0, 60); bgr.addColorStop(0, white ? '#fff' : '#5c2a8a'); bgr.addColorStop(1, white ? '#fff' : '#1e0b33');
        ctx.fillStyle = bgr;
        ctx.beginPath(); ctx.moveTo(0, 60); ctx.lineTo(80, 10); ctx.lineTo(110, -30); ctx.lineTo(60, -50); ctx.lineTo(0, -30); ctx.lineTo(-60, -50); ctx.lineTo(-110, -30); ctx.lineTo(-80, 10); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(199,125,255,0.8)'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#ff4f8b';
        for (const sx of [-70, -35, 35, 70]) { ctx.beginPath(); ctx.arc(sx, -8, 6, 0, 7); ctx.fill(); }
        ctx.globalCompositeOperation = 'lighter';
        const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 30); core.addColorStop(0, 'rgba(255,255,255,0.95)'); core.addColorStop(0.4, 'rgba(255,79,139,0.7)'); core.addColorStop(1, 'rgba(255,79,139,0)');
        ctx.fillStyle = core; ctx.beginPath(); ctx.arc(0, 0, 30 + Math.sin(time * 5) * 4, 0, 7); ctx.fill();
      }
      ctx.restore();
    };

    const render = () => {
      ctx.save();
      if (shake > 0.5) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      ctx.drawImage(bg, 0, 0, W, H);
      ctx.fillStyle = '#ffffff';
      for (const s of stars) { const y = (s.y + scroll * s.z) % H; ctx.globalAlpha = 0.3 + s.z * 0.25; ctx.fillRect(s.x, y, s.s, s.s * (1 + s.z)); }
      ctx.globalAlpha = 1;
      for (const k of picks) {
        ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(k.t * 2);
        ctx.fillStyle = PICK_COLORS[k.kind]; roundRect(ctx, -12, -12, 24, 24, 6); ctx.fill();
        ctx.rotate(-k.t * 2); ctx.fillStyle = '#12061f'; ctx.font = '800 13px Unbounded Variable, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(k.kind, 0, 5);
        ctx.restore();
      }
      enemies.forEach((e) => e.t >= 0 && drawEnemy(e));
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const s of shots) { ctx.fillStyle = s.color; ctx.fillRect(s.x - s.r / 2, s.y - 10, s.r, 16); }
      for (const b2 of ebullets) {
        const gg = ctx.createRadialGradient(b2.x, b2.y, 0, b2.x, b2.y, b2.r * 2); gg.addColorStop(0, '#ffffff'); gg.addColorStop(0.4, b2.color); gg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(b2.x, b2.y, b2.r * 2, 0, 7); ctx.fill();
      }
      ctx.restore();
      if (!over && (p.inv <= 0 || Math.floor(time * 12) % 2 === 0)) drawShip(p.x, p.y);
      if (p.shield && !over) {
        ctx.strokeStyle = `rgba(77,232,240,${0.5 + Math.sin(time * 6) * 0.2})`; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, 32, 0, 7); ctx.stroke();
      }
      drawParticles(ctx, parts);
      // boss bar
      const boss = enemies.find((e) => e.kind === 'boss');
      if (boss) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)'; roundRect(ctx, 60, 70, W - 120, 8, 4); ctx.fill();
        ctx.fillStyle = '#ff4f8b'; roundRect(ctx, 60, 70, (W - 120) * Math.max(0, boss.hp / boss.max), 8, 4); ctx.fill();
      }
      // HUD
      ctx.fillStyle = '#fff'; ctx.font = '700 22px Unbounded Variable, sans-serif'; ctx.fillText(String(score), 18, 40);
      ctx.font = '600 13px Onest Variable, sans-serif'; ctx.fillStyle = 'rgba(230,215,255,0.75)';
      ctx.fillText(`Wave ${Math.max(1, wave)}`, 18, 60);
      for (let i = 0; i < p.lives; i++) { ctx.save(); ctx.translate(W - 24 - i * 26, 32); ctx.scale(0.45, 0.45); ctx.fillStyle = '#c9b6ff'; ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(26, 16); ctx.lineTo(-26, 16); ctx.closePath(); ctx.fill(); ctx.restore(); }
      for (let i = 0; i < p.bombs; i++) { ctx.fillStyle = '#ff4f8b'; ctx.beginPath(); ctx.arc(W - 24 - i * 18, 58, 6, 0, 7); ctx.fill(); }
      if (msgT > 0) {
        ctx.globalAlpha = Math.min(1, msgT * 2); ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '700 26px Unbounded Variable, sans-serif';
        ctx.fillText(msg, W / 2, H / 2 - 40); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
      }
      if (bombFlash > 0) { ctx.fillStyle = `rgba(255,220,240,${bombFlash * 0.7})`; ctx.fillRect(0, 0, W, H); }
      ctx.restore();
    };

    const stop = startLoop(update, render, 120);
    return () => { stop(); handlers.forEach(([n, f, t]) => t.removeEventListener(n, f)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, demo]);

  return <canvas ref={ref} className="game-canvas" style={{ aspectRatio: `${W}/${H}`, touchAction: 'none' }} />;
}
