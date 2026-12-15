'use client';
import { useEffect, useRef } from 'react';
import { GameProps, setupCanvas, startLoop, useLatest, Particle, burst, stepParticles, drawParticles, roundRect } from '@/lib/games/engine';
import { sfx, tone } from '@/lib/games/sfx';

const W = 420, H = 720, GAP = 150, G = 1900, EGG_W = 25, EGG_H = 32;
const JUMP_V = Math.sqrt(2 * G * (GAP + 70));

type Nest = { i: number; x: number; y: number; w: number; speed: number; dir: number; mode: 'slide' | 'wave'; phase: number; cx: number; range: number };
type Cloud = { x: number; y: number; s: number; layer: number };

// Sky colours by height (nest index)
const SKY: [number, string, string][] = [
  [0, '#5fb8ff', '#d8f1ff'],
  [20, '#7aa7ff', '#ffe6c8'],
  [40, '#ff8f70', '#ffd59a'],
  [60, '#3b2a78', '#c26fb0'],
  [80, '#07051a', '#2a1a5a'],
  [100, '#ffd56b', '#fff6d8'],
];
const STAGES: [number, string][] = [[20, 'Above the clouds'], [40, 'Sunset sky'], [60, 'Edge of space'], [80, 'Among the stars'], [100, 'Welcome to Heaven']];

function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) + ((((pb >> 16) & 255) - ((pa >> 16) & 255)) * t));
  const g = Math.round(((pa >> 8) & 255) + ((((pb >> 8) & 255) - ((pa >> 8) & 255)) * t));
  const bl = Math.round((pa & 255) + (((pb & 255) - (pa & 255)) * t));
  return `rgb(${r},${g},${bl})`;
}
function skyAt(level: number): [string, string] {
  for (let k = 0; k < SKY.length - 1; k++) {
    const [l0, t0, b0] = SKY[k], [l1, t1, b1] = SKY[k + 1];
    if (level <= l1) { const t = Math.max(0, (level - l0) / (l1 - l0)); return [mix(t0, t1, t), mix(b0, b1, t)]; }
  }
  return [SKY[SKY.length - 1][1], SKY[SKY.length - 1][2]];
}

export default function EggToHeaven({ demo, status, runId, onScore, onGameOver }: GameProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const statusRef = useLatest(status);
  const cbs = useLatest({ onScore, onGameOver });

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = setupCanvas(canvas, W, H);
    let nests: Nest[] = [], clouds: Cloud[] = [];
    let cur = 0, egg = { x: W / 2, y: 0, vy: 0, inNest: true, squash: 0, rot: 0 };
    let camY = -160, lives = 3, score = 0, height = 0, combo = 0, time = 0, settle = 0, shake = 0;
    let msg = '', msgT = 0, cracked = false, crackT = 0, over = false, overT = 0, reported = false, stage = 0;
    let blink = 0;
    const parts: Particle[] = [];
    const stars = Array.from({ length: 120 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: Math.random() * 1.8 + 0.4, p: Math.random() * 6 }));

    const makeNest = (i: number): Nest => {
      const w = i === 0 ? 120 : Math.max(66, 96 - i * 0.25);
      const speed = i === 0 ? 0 : Math.min(300, 70 + i * 3.2) * (0.8 + Math.random() * 0.45);
      const wave = i > 12 && Math.random() < 0.35;
      const cx = W / 2 + (Math.random() - 0.5) * 80;
      return { i, x: i === 0 ? W / 2 : 70 + Math.random() * (W - 140), y: i * GAP, w, speed, dir: Math.random() < 0.5 ? -1 : 1, mode: wave ? 'wave' : 'slide', phase: Math.random() * 6, cx, range: 90 + Math.random() * 70 };
    };
    const reset = () => {
      nests = []; for (let i = 0; i < 8; i++) nests.push(makeNest(i));
      clouds = []; for (let i = 0; i < 14; i++) clouds.push({ x: Math.random() * W, y: 200 + i * 260 + Math.random() * 120, s: 0.6 + Math.random() * 0.9, layer: Math.random() < 0.5 ? 0.5 : 0.8 });
      cur = 0; egg = { x: W / 2, y: 0, vy: 0, inNest: true, squash: 0, rot: 0 };
      camY = -170; lives = 3; score = 0; height = 0; combo = 0; settle = 0; msg = ''; msgT = 0; cracked = false; over = false; overT = 0; reported = false; stage = 0;
      parts.length = 0;
      cbs.current.onScore?.(0);
    };
    reset();

    const moveNest = (n: Nest, t: number, dt: number) => {
      if (n.mode === 'wave') { n.x = n.cx + Math.sin(t * (n.speed / 110) + n.phase) * n.range; return; }
      n.x += n.dir * n.speed * dt;
      const m = n.w / 2 + 8;
      if (n.x < m) { n.x = m; n.dir = 1; }
      if (n.x > W - m) { n.x = W - m; n.dir = -1; }
    };
    // where will nest n be after `ahead` seconds (used by the demo)
    const predictX = (n: Nest, ahead: number) => {
      const c = { ...n };
      const steps = Math.ceil(ahead / (1 / 120));
      for (let k = 0; k < steps; k++) moveNest(c, time + k / 120, 1 / 120);
      return c.x;
    };

    const jump = () => {
      if (!egg.inNest || cracked || over) return;
      egg.inNest = false; egg.vy = JUMP_V; egg.squash = -0.25; settle = 0;
      burst(parts, egg.x, toScreen(egg.y), '#f3e2b0', 6, 90, 3);
      if (!demo) sfx.jump();
    };
    const toScreen = (wy: number) => H - (wy - camY);

    const handlers: [string, EventListener, EventTarget][] = [];
    if (!demo) {
      const kd = (e: KeyboardEvent) => { if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) { e.preventDefault(); if (!e.repeat && statusRef.current === 'playing') jump(); } };
      const pd = (e: PointerEvent) => { if (statusRef.current === 'playing') { e.preventDefault(); jump(); } };
      const tm = (e: TouchEvent) => e.preventDefault();
      handlers.push(['keydown', kd as EventListener, window], ['pointerdown', pd as EventListener, canvas], ['touchmove', tm as EventListener, canvas]);
      handlers.forEach(([n, f, t]) => t.addEventListener(n, f, n === 'touchmove' ? { passive: false } : undefined));
    }

    const loseLife = () => {
      cracked = true; crackT = 0; lives--; combo = 0; shake = 10;
      if (!demo) sfx.over();
    };

    const update = (dt: number) => {
      time += dt; shake *= 0.88; msgT -= dt; stepParticles(parts, dt);
      blink = (Math.sin(time * 1.7) > 0.985) ? 1 : 0;
      egg.squash *= Math.pow(0.0001, dt);
      const playing = demo || statusRef.current === 'playing';
      if (!playing) return;
      for (const n of nests) if (n.i > 0) moveNest(n, time, dt);

      if (over) { overT += dt; if (overT > 1.3) { if (demo) reset(); else if (!reported) { reported = true; cbs.current.onGameOver?.(score, { nests: cur }); } } return; }

      if (cracked) {
        crackT += dt;
        if (crackT > 1.1) {
          cracked = false;
          if (lives <= 0) { over = true; overT = 0; return; }
          egg = { x: nests[cur].x, y: nests[cur].y, vy: 0, inNest: true, squash: 0.3, rot: 0 };
          msg = `${lives} ${lives === 1 ? 'egg' : 'eggs'} left`; msgT = 1;
        }
        return;
      }

      if (egg.inNest) {
        const n = nests[cur];
        egg.x = n.x; egg.y = n.y; settle += dt;
        if (demo && settle > 0.35) {
          const next = nests[cur + 1];
          const d = next.y - n.y;
          const tLand = (JUMP_V + Math.sqrt(JUMP_V * JUMP_V - 2 * G * d)) / G;
          const px = predictX(next, tLand);
          if (Math.abs(px - egg.x) < next.w / 2 - 15) jump();
        }
      } else {
        const prevY = egg.y;
        egg.vy -= G * dt;
        egg.y += egg.vy * dt;
        egg.rot += dt * 2.5;
        if (egg.vy < 0) {
          for (const n of nests) {
            if (n.i < cur || n.i > cur + 2) continue;
            if (prevY >= n.y && egg.y <= n.y && Math.abs(egg.x - n.x) < n.w / 2 - 10) {
              const dx = Math.abs(egg.x - n.x);
              egg.inNest = true; egg.y = n.y; egg.vy = 0; egg.squash = 0.35; egg.rot = 0; settle = 0;
              burst(parts, egg.x, toScreen(n.y), '#c89a5a', 10, 120, 3, 300);
              if (n.i > cur) {
                cur = n.i;
                const perfect = dx < 9;
                combo = perfect ? combo + 1 : 0;
                score += 10 + (perfect ? 5 * combo : 0);
                if (perfect) { msg = combo > 1 ? `Perfect x${combo}` : 'Perfect'; msgT = 0.8; burst(parts, egg.x, toScreen(n.y) - 20, '#fff6b0', 18, 200, 3); if (!demo) sfx.bonus(); }
                else if (!demo) tone(520 + Math.min(cur, 40) * 12, 0.09, 'triangle', 0.22);
                cbs.current.onScore?.(score);
                while (nests.length < cur + 8) nests.push(makeNest(nests.length));
                const st = STAGES.find(([lv]) => lv === cur);
                if (st) { msg = st[1]; msgT = 2.2; stage++; if (!demo) sfx.win(); if (cur === 100) burst(parts, W / 2, H / 2, '#ffe27a', 80, 320, 5); }
              } else if (!demo) tone(300, 0.06, 'triangle', 0.15);
              break;
            }
          }
        }
        if (!egg.inNest && egg.y < camY - 40) loseLife();
      }
      height = Math.max(height, egg.y);
      const target = nests[cur].y - 170;
      camY += (target - camY) * Math.min(1, dt * 3);
      // drop nests far below
      void stage;
    };

    const drawCloud = (x: number, y: number, s: number, a: number, golden: boolean) => {
      ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = golden ? '#fff4cc' : '#ffffff';
      ctx.beginPath();
      ctx.ellipse(x, y, 60 * s, 22 * s, 0, 0, 7);
      ctx.ellipse(x - 34 * s, y + 4 * s, 34 * s, 18 * s, 0, 0, 7);
      ctx.ellipse(x + 36 * s, y + 3 * s, 38 * s, 18 * s, 0, 0, 7);
      ctx.ellipse(x + 6 * s, y - 16 * s, 36 * s, 24 * s, 0, 0, 7);
      ctx.fill();
      ctx.restore();
    };

    const drawNestBack = (n: Nest, sy: number) => {
      ctx.fillStyle = '#5a3a1c';
      ctx.beginPath(); ctx.ellipse(n.x, sy - 2, n.w / 2, 11, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#e9cf8a';
      ctx.beginPath(); ctx.ellipse(n.x, sy, n.w / 2 - 8, 7, 0, 0, 7); ctx.fill();
    };
    const drawNestFront = (n: Nest, sy: number) => {
      const w = n.w / 2;
      const g = ctx.createLinearGradient(0, sy - 4, 0, sy + 30);
      g.addColorStop(0, '#b57a3c'); g.addColorStop(1, '#6b4320');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(n.x - w, sy); ctx.quadraticCurveTo(n.x - w + 4, sy + 32, n.x, sy + 32); ctx.quadraticCurveTo(n.x + w - 4, sy + 32, n.x + w, sy); ctx.ellipse(n.x, sy, w, 9, 0, 0, Math.PI); ctx.closePath(); ctx.fill();
      // woven twigs
      ctx.strokeStyle = 'rgba(60,35,12,0.65)'; ctx.lineWidth = 1.6;
      for (let k = 0; k < 4; k++) { const yy = sy + 6 + k * 6; const ww = w * (1 - k * 0.14); ctx.beginPath(); ctx.moveTo(n.x - ww, yy); ctx.quadraticCurveTo(n.x, yy + 6, n.x + ww, yy); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(230,190,120,0.5)'; ctx.lineWidth = 1.2;
      for (let k = -3; k <= 3; k++) { ctx.beginPath(); ctx.moveTo(n.x + k * w * 0.26 - 6, sy + 4); ctx.lineTo(n.x + k * w * 0.24 + 6, sy + 24); ctx.stroke(); }
      ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(n.x, sy, w, 9, 0, 0, Math.PI); ctx.stroke();
      // stray straws
      ctx.strokeStyle = '#d9b46a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(n.x - w + 2, sy + 2); ctx.lineTo(n.x - w - 10, sy - 6); ctx.moveTo(n.x + w - 2, sy + 4); ctx.lineTo(n.x + w + 9, sy + 10); ctx.stroke();
    };
    const drawEgg = (x: number, sy: number, inNest: boolean) => {
      const sq = egg.squash;
      ctx.save();
      ctx.translate(x, sy - EGG_H * (1 + sq * -0.5) + (inNest ? 10 : 0));
      if (!inNest) ctx.rotate(Math.sin(egg.rot * 3) * 0.12);
      ctx.scale(1 + sq * 0.5, 1 - sq * 0.5);
      const g = ctx.createRadialGradient(-7, -10, 2, 0, 0, EGG_H * 1.1);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#fbf2dc'); g.addColorStop(1, '#d9c39a');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -EGG_H);
      ctx.bezierCurveTo(EGG_W, -EGG_H, EGG_W, EGG_H * 0.9, 0, EGG_H * 0.9);
      ctx.bezierCurveTo(-EGG_W, EGG_H * 0.9, -EGG_W, -EGG_H, 0, -EGG_H);
      ctx.fill();
      // face
      ctx.fillStyle = '#2b1d12';
      if (blink) { ctx.fillRect(-9, -3, 6, 2); ctx.fillRect(3, -3, 6, 2); }
      else { ctx.beginPath(); ctx.arc(-6, -2, 2.6, 0, 7); ctx.arc(6, -2, 2.6, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-5.2, -3, 0.9, 0, 7); ctx.arc(6.8, -3, 0.9, 0, 7); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,120,120,0.45)'; ctx.beginPath(); ctx.ellipse(-11, 4, 3.5, 2, 0, 0, 7); ctx.ellipse(11, 4, 3.5, 2, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#2b1d12'; ctx.lineWidth = 1.6; ctx.beginPath();
      if (egg.vy < -200 && !inNest) ctx.ellipse(0, 7, 3, 3.5, 0, 0, 7); else ctx.arc(0, 4, 4, 0.2, Math.PI - 0.2);
      ctx.stroke();
      // halo once in heaven
      if (cur >= 100) { ctx.strokeStyle = '#ffd447'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, -EGG_H - 8, 13, 4, 0, 0, 7); ctx.stroke(); }
      ctx.restore();
    };

    const render = () => {
      ctx.save();
      if (shake > 0.4) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      const level = Math.max(0, camY + H / 2) / GAP;
      const [top, bottom] = skyAt(level);
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, top); bg.addColorStop(1, bottom);
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      // stars between levels 55 and 100
      const starA = Math.max(0, Math.min(1, (level - 55) / 15)) * Math.max(0, Math.min(1, (102 - level) / 8));
      if (starA > 0) {
        ctx.fillStyle = '#fff';
        for (const st of stars) { ctx.globalAlpha = starA * (0.5 + Math.sin(time * 2 + st.p) * 0.5); const y = ((st.y + camY * 0.1) % H + H) % H; ctx.fillRect(st.x, H - y, st.s, st.s); }
        ctx.globalAlpha = 1;
      }
      // heaven light rays
      const heavenA = Math.max(0, Math.min(1, (level - 92) / 8));
      if (heavenA > 0) {
        ctx.save(); ctx.globalAlpha = heavenA * 0.35; ctx.globalCompositeOperation = 'lighter';
        ctx.translate(W / 2, -60);
        for (let k = 0; k < 9; k++) {
          ctx.rotate(Math.PI / 9 + Math.sin(time * 0.3) * 0.01);
          const rg = ctx.createLinearGradient(0, 0, 0, H * 1.2); rg.addColorStop(0, 'rgba(255,240,180,0.9)'); rg.addColorStop(1, 'rgba(255,240,180,0)');
          ctx.fillStyle = rg; ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.lineTo(70, H * 1.2); ctx.lineTo(-70, H * 1.2); ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      }
      // ground at the start
      const gy = toScreen(-30);
      if (gy < H + 200) {
        ctx.fillStyle = '#4caf50'; ctx.beginPath(); ctx.moveTo(0, gy + 20); ctx.quadraticCurveTo(W * 0.3, gy - 30, W * 0.6, gy + 10); ctx.quadraticCurveTo(W * 0.85, gy + 30, W, gy - 5); ctx.lineTo(W, H + 300); ctx.lineTo(0, H + 300); ctx.fill();
        ctx.fillStyle = '#3d8f41'; ctx.fillRect(0, gy + 40, W, H + 300);
        // farm fence
        ctx.fillStyle = '#c89a5a';
        for (let fx = 10; fx < W; fx += 34) ctx.fillRect(fx, gy + 6, 6, 34);
        ctx.fillRect(0, gy + 14, W, 5); ctx.fillRect(0, gy + 28, W, 5);
      }
      // clouds (parallax, wrap vertically)
      for (const c of clouds) {
        const span = 14 * 260;
        let wy = c.y - ((camY * (1 - c.layer)) % span);
        while (toScreen(wy) > H + 80) wy += span;
        const sy = toScreen(wy);
        if (sy < -60) continue;
        const a = level > 60 && level < 92 ? 0.15 : 0.85;
        drawCloud((c.x + time * 8 * c.layer) % (W + 160) - 80, sy, c.s, a * c.layer, level > 92);
      }
      // heaven gate at nest 100
      const gateY = toScreen(100 * GAP);
      if (gateY > -260 && gateY < H + 260) {
        ctx.save();
        ctx.fillStyle = '#fff8e0'; ctx.strokeStyle = '#e6b840'; ctx.lineWidth = 4;
        for (const gx of [40, W - 70]) { roundRect(ctx, gx, gateY - 230, 30, 230, 8); ctx.fill(); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(40, gateY - 225); ctx.quadraticCurveTo(W / 2, gateY - 330, W - 40, gateY - 225); ctx.lineWidth = 10; ctx.stroke();
        ctx.lineWidth = 3;
        for (let bx = 85; bx < W - 80; bx += 22) { ctx.beginPath(); ctx.moveTo(bx, gateY - 10); ctx.lineTo(bx, gateY - 215 - Math.sin(((bx - 40) / (W - 80)) * Math.PI) * 70); ctx.stroke(); }
        ctx.restore();
      }
      // nests (back), egg, nests (front)
      const visible = nests.filter((n) => { const sy = toScreen(n.y); return sy > -60 && sy < H + 60; });
      for (const n of visible) drawNestBack(n, toScreen(n.y));
      const eggSy = toScreen(egg.y);
      if (!cracked) {
        const inNestIdx = egg.inNest ? cur : -1;
        // egg below a nest front should be drawn before that nest's front
        for (const n of visible) { if (n.i === inNestIdx) drawEgg(egg.x, eggSy, true); drawNestFront(n, toScreen(n.y)); }
        if (!egg.inNest) drawEgg(egg.x, eggSy, false);
      } else {
        for (const n of visible) drawNestFront(n, toScreen(n.y));
        // falling broken shell halves
        const fy = Math.min(H - 20, eggSy + crackT * 200);
        ctx.save(); ctx.translate(egg.x, fy);
        ctx.fillStyle = '#fbf2dc';
        ctx.save(); ctx.translate(-12 - crackT * 40, 0); ctx.rotate(-crackT * 3); ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-8, -10); ctx.lineTo(-2, -3); ctx.lineTo(4, -12); ctx.lineTo(8, 0); ctx.quadraticCurveTo(0, 18, -14, 0); ctx.fill(); ctx.restore();
        ctx.save(); ctx.translate(12 + crackT * 40, 0); ctx.rotate(crackT * 3); ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(-4, -12); ctx.lineTo(2, -3); ctx.lineTo(8, -10); ctx.lineTo(14, 0); ctx.quadraticCurveTo(0, 18, -8, 0); ctx.fill(); ctx.restore();
        ctx.fillStyle = '#ffb81c'; ctx.beginPath(); ctx.arc(0, 4 + crackT * 30, 9, 0, 7); ctx.fill();
        ctx.restore();
      }
      drawParticles(ctx, parts);

      // HUD
      const dark = level > 55 && level < 95;
      ctx.fillStyle = dark ? 'rgba(255,255,255,0.12)' : 'rgba(20,20,40,0.22)'; roundRect(ctx, 14, 14, 130, 60, 16); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '700 26px Unbounded Variable, sans-serif'; ctx.fillText(String(score), 28, 48);
      ctx.font = '600 12px Onest Variable, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillText(`Nest ${cur}`, 28, 66);
      for (let i = 0; i < 3; i++) {
        const ex = W - 30 - i * 26, ey = 34;
        ctx.globalAlpha = i < lives ? 1 : 0.25;
        ctx.fillStyle = '#fbf2dc'; ctx.beginPath(); ctx.ellipse(ex, ey, 8, 10.5, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // progress to heaven
      const prog = Math.min(1, cur / 100);
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; roundRect(ctx, W - 18, 70, 6, H - 140, 3); ctx.fill();
      ctx.fillStyle = '#ffd447'; roundRect(ctx, W - 18, 70 + (H - 140) * (1 - prog), 6, (H - 140) * prog, 3); ctx.fill();
      ctx.font = '700 10px Onest Variable, sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'right'; ctx.fillText('Heaven', W - 24, 76); ctx.textAlign = 'left';
      if (msgT > 0) {
        ctx.globalAlpha = Math.min(1, msgT * 2); ctx.textAlign = 'center';
        ctx.font = '800 26px Unbounded Variable, sans-serif';
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillText(msg, W / 2 + 2, H * 0.3 + 2);
        ctx.fillStyle = '#fff'; ctx.fillText(msg, W / 2, H * 0.3);
        ctx.textAlign = 'left'; ctx.globalAlpha = 1;
      }
      if (!demo && cur === 0 && egg.inNest && msgT <= 0 && !over) {
        ctx.textAlign = 'center'; ctx.font = '600 15px Onest Variable, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.fillText('Tap or press Space to jump into the next nest', W / 2, H * 0.42); ctx.textAlign = 'left';
      }
      ctx.restore();
    };

    const stop = startLoop(update, render, 120);
    return () => { stop(); handlers.forEach(([n, f, t]) => t.removeEventListener(n, f)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, demo]);

  return <canvas ref={ref} className="game-canvas" style={{ aspectRatio: `${W}/${H}`, touchAction: 'none' }} />;
}
