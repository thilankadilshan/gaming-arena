'use client';
import { useEffect, useRef } from 'react';
import { GameProps, setupCanvas, startLoop, useLatest, Particle, burst, stepParticles, drawParticles, onSwipe, roundRect } from '@/lib/games/engine';
import { sfx } from '@/lib/games/sfx';

const W = 480, H = 600, COLS = 10, ROWS = 20, S = 26, BX = 110, BY = 50;
type Kind = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
const SHAPES: Record<Kind, number[][]> = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  O: [[1, 1], [1, 1]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
};
const COLORS: Record<Kind, string> = { I: '#3fe0f0', O: '#ffd447', T: '#b57bff', S: '#54e38a', Z: '#ff5a6e', J: '#4f8bff', L: '#ff9c3f' };
const KINDS: Kind[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

const rotate = (m: number[][]) => m[0].map((_, i) => m.map((r) => r[i]).reverse());
function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  r = Math.max(0, Math.min(255, r + amt)); g = Math.max(0, Math.min(255, g + amt)); b = Math.max(0, Math.min(255, b + amt));
  return `rgb(${r},${g},${b})`;
}

function drawBlock(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = shade(color, -70);
  roundRect(ctx, x + 1, y + 1, s - 2, s - 2, 4); ctx.fill();
  const g = ctx.createLinearGradient(x, y, x + s, y + s);
  g.addColorStop(0, shade(color, 50)); g.addColorStop(0.5, color); g.addColorStop(1, shade(color, -30));
  ctx.fillStyle = g;
  roundRect(ctx, x + 2, y + 2, s - 4, s - 5, 3); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  roundRect(ctx, x + 4, y + 4, s - 8, (s - 8) * 0.35, 2); ctx.fill();
  ctx.restore();
}

export default function Stackfall({ demo, status, runId, onScore, onGameOver }: GameProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const statusRef = useLatest(status);
  const cbs = useLatest({ onScore, onGameOver });

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = setupCanvas(canvas, W, H);
    let grid: (Kind | null)[][];
    let bag: Kind[] = [];
    let queue: Kind[];
    let cur: { k: Kind; m: number[][]; x: number; y: number };
    let hold: Kind | null, canHold: boolean;
    let score: number, lines: number, level: number;
    let fallT: number, lockT: number, lockResets: number;
    let clearing: number[], clearT: number;
    let over: boolean, overT: number, reported: boolean, time = 0, shake = 0;
    let plan: { rot: number; x: number } | null = null, aiT = 0;
    const parts: Particle[] = [];

    const nextFromBag = (): Kind => {
      if (!bag.length) { bag = [...KINDS]; for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } }
      return bag.pop()!;
    };
    const collides = (m: number[][], x: number, y: number, g = grid) => {
      for (let r = 0; r < m.length; r++) for (let c = 0; c < m[r].length; c++) {
        if (!m[r][c]) continue;
        const gx = x + c, gy = y + r;
        if (gx < 0 || gx >= COLS || gy >= ROWS) return true;
        if (gy >= 0 && g[gy][gx]) return true;
      }
      return false;
    };
    const spawn = (k?: Kind) => {
      const kind = k || queue.shift()!;
      if (!k) queue.push(nextFromBag());
      const m = SHAPES[kind].map((r) => [...r]);
      cur = { k: kind, m, x: Math.floor((COLS - m[0].length) / 2), y: kind === 'I' ? -1 : 0 };
      lockT = 0; lockResets = 0; fallT = 0; plan = null;
      if (collides(cur.m, cur.x, cur.y)) {
        over = true; overT = 0; shake = 10;
        if (!demo) sfx.over();
      }
    };
    const reset = () => {
      grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
      bag = []; queue = Array.from({ length: 5 }, nextFromBag);
      hold = null; canHold = true; score = 0; lines = 0; level = 1;
      clearing = []; clearT = 0; over = false; overT = 0; reported = false; parts.length = 0;
      spawn();
      cbs.current.onScore?.(0);
    };
    const gravity = () => Math.pow(0.8 - (level - 1) * 0.007, level - 1);
    const ghostY = () => { let y = cur.y; while (!collides(cur.m, cur.x, y + 1)) y++; return y; };
    const touchLock = () => { if (lockResets < 15 && collides(cur.m, cur.x, cur.y + 1)) { lockT = 0; lockResets++; } };

    const move = (dx: number) => {
      if (!collides(cur.m, cur.x + dx, cur.y)) { cur.x += dx; touchLock(); if (!demo) sfx.move(); return true; }
      return false;
    };
    const rot = (dirn = 1) => {
      let m = cur.m;
      for (let i = 0; i < (dirn === 1 ? 1 : 3); i++) m = rotate(m);
      for (const [ox, oy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [-2, 0], [2, 0], [0, -2]]) {
        if (!collides(m, cur.x + ox, cur.y + oy)) { cur.m = m; cur.x += ox; cur.y += oy; touchLock(); if (!demo) sfx.rotate(); return true; }
      }
      return false;
    };
    const lock = () => {
      for (let r = 0; r < cur.m.length; r++) for (let c = 0; c < cur.m[r].length; c++) {
        if (cur.m[r][c] && cur.y + r >= 0) grid[cur.y + r][cur.x + c] = cur.k;
      }
      if (cur.m.some((row, r) => row.some((v) => v && cur.y + r < 0))) { over = true; overT = 0; if (!demo) sfx.over(); return; }
      const full: number[] = [];
      grid.forEach((row, i) => { if (row.every(Boolean)) full.push(i); });
      if (full.length) {
        clearing = full; clearT = 0.28;
        full.forEach((r) => { for (let c = 0; c < COLS; c++) burst(parts, BX + c * S + S / 2, BY + r * S + S / 2, COLORS[grid[r][c]!], 3, 160, 4, 300); });
        if (!demo) sfx.clear(full.length - 1);
        if (full.length === 4) shake = 8;
      } else {
        if (!demo) sfx.drop();
        spawn();
      }
      canHold = true;
    };
    const finishClear = () => {
      const n = clearing.length;
      grid = grid.filter((_, i) => !clearing.includes(i));
      while (grid.length < ROWS) grid.unshift(Array(COLS).fill(null));
      score += [0, 100, 300, 500, 800][n] * level;
      lines += n;
      level = Math.floor(lines / 10) + 1;
      clearing = [];
      cbs.current.onScore?.(score);
      spawn();
    };
    const hardDrop = () => {
      const gy = ghostY();
      score += (gy - cur.y) * 2; cur.y = gy;
      for (let r = 0; r < cur.m.length; r++) for (let c = 0; c < cur.m[r].length; c++) if (cur.m[r][c]) burst(parts, BX + (cur.x + c) * S + S / 2, BY + (cur.y + r) * S + S, '#ffffff', 2, 80, 2);
      shake = Math.max(shake, 3);
      cbs.current.onScore?.(score);
      lock();
    };
    const doHold = () => {
      if (!canHold) return;
      const k = cur.k;
      if (hold) spawn(hold); else spawn();
      hold = k; canHold = false;
      if (!demo) sfx.rotate();
    };

    // --- AI ---
    const evaluate = (g: (Kind | null)[][]) => {
      const heights = Array(COLS).fill(0); let holes = 0;
      for (let c = 0; c < COLS; c++) {
        let seen = false;
        for (let r = 0; r < ROWS; r++) {
          if (g[r][c]) { if (!seen) { heights[c] = ROWS - r; seen = true; } }
          else if (seen) holes++;
        }
      }
      let bump = 0; for (let c = 0; c < COLS - 1; c++) bump += Math.abs(heights[c] - heights[c + 1]);
      const agg = heights.reduce((a, b) => a + b, 0);
      return { agg, holes, bump };
    };
    const makePlan = () => {
      let best = -Infinity, bp = { rot: 0, x: cur.x };
      let m = SHAPES[cur.k].map((r) => [...r]);
      for (let rotN = 0; rotN < 4; rotN++) {
        for (let x = -2; x < COLS; x++) {
          if (collides(m, x, 0)) continue;
          let y = 0; while (!collides(m, x, y + 1)) y++;
          const g = grid.map((r) => [...r]);
          m.forEach((row, r) => row.forEach((v, c) => { if (v && y + r >= 0) g[y + r][x + c] = cur.k; }));
          const cleared = g.filter((r) => r.every(Boolean)).length;
          const g2 = g.filter((r) => !r.every(Boolean)); while (g2.length < ROWS) g2.unshift(Array(COLS).fill(null));
          const e = evaluate(g2);
          const v = -0.51 * e.agg + 0.76 * cleared - 0.36 * e.holes - 0.18 * e.bump;
          if (v > best) { best = v; bp = { rot: rotN, x }; }
        }
        m = rotate(m);
      }
      plan = bp;
    };
    let aiRot = 0;
    const aiStep = () => {
      if (!plan) { makePlan(); aiRot = 0; }
      if (aiRot < plan!.rot) { rot(); aiRot++; return; }
      if (cur.x < plan!.x) { if (!move(1)) hardDrop(); return; }
      if (cur.x > plan!.x) { if (!move(-1)) hardDrop(); return; }
      hardDrop();
    };

    reset();

    let keyHandler: ((e: KeyboardEvent) => void) | null = null;
    let swipeOff: (() => void) | null = null;
    const act = (a: string) => {
      if (statusRef.current !== 'playing' || over || clearing.length) return;
      if (a === 'left') move(-1);
      else if (a === 'right') move(1);
      else if (a === 'down') { if (!collides(cur.m, cur.x, cur.y + 1)) { cur.y++; score += 1; fallT = 0; cbs.current.onScore?.(score); } }
      else if (a === 'rot') rot(1);
      else if (a === 'rotl') rot(-1);
      else if (a === 'drop') hardDrop();
      else if (a === 'hold') doHold();
    };
    if (!demo) {
      keyHandler = (e) => {
        const m: Record<string, string> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'down', KeyS: 'down', ArrowUp: 'rot', KeyX: 'rot', KeyW: 'rot', KeyZ: 'rotl', Space: 'drop', KeyC: 'hold', ShiftLeft: 'hold', ShiftRight: 'hold' };
        if (m[e.code]) { e.preventDefault(); act(m[e.code]); }
      };
      window.addEventListener('keydown', keyHandler);
      swipeOff = onSwipe(canvas, (d) => act(d === 'tap' ? 'rot' : d === 'up' ? 'drop' : d));
    }

    const update = (dt: number) => {
      time += dt; shake *= 0.88; stepParticles(parts, dt);
      const playing = demo || statusRef.current === 'playing';
      if (!playing) return;
      if (over) {
        overT += dt;
        if (overT > 1.2) { if (demo) reset(); else if (!reported) { reported = true; cbs.current.onGameOver?.(score, { lines }); } }
        return;
      }
      if (clearing.length) { clearT -= dt; if (clearT <= 0) finishClear(); return; }
      if (demo) { aiT += dt; if (aiT > 0.07) { aiT = 0; aiStep(); if (over || clearing.length) return; } }
      fallT += dt;
      if (fallT >= gravity()) {
        fallT = 0;
        if (!collides(cur.m, cur.x, cur.y + 1)) cur.y++;
      }
      if (collides(cur.m, cur.x, cur.y + 1)) { lockT += dt; if (lockT > 0.5) lock(); }
    };

    // static background
    const bgc = document.createElement('canvas');
    const b = setupCanvas(bgc, W, H);
    const bg = b.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0f2240'); bg.addColorStop(1, '#081426');
    b.fillStyle = bg; b.fillRect(0, 0, W, H);
    b.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(b, BX - 6, BY - 6, COLS * S + 12, ROWS * S + 12, 10); b.fill();
    b.strokeStyle = 'rgba(90,184,255,0.45)'; b.lineWidth = 2; roundRect(b, BX - 6, BY - 6, COLS * S + 12, ROWS * S + 12, 10); b.stroke();
    b.strokeStyle = 'rgba(255,255,255,0.04)'; b.lineWidth = 1;
    for (let c = 1; c < COLS; c++) { b.beginPath(); b.moveTo(BX + c * S, BY); b.lineTo(BX + c * S, BY + ROWS * S); b.stroke(); }
    for (let r = 1; r < ROWS; r++) { b.beginPath(); b.moveTo(BX, BY + r * S); b.lineTo(BX + COLS * S, BY + r * S); b.stroke(); }
    const panel = (x: number, y: number, w: number, h: number, label: string) => {
      b.fillStyle = 'rgba(0,0,0,0.3)'; roundRect(b, x, y, w, h, 10); b.fill();
      b.strokeStyle = 'rgba(255,255,255,0.08)'; roundRect(b, x, y, w, h, 10); b.stroke();
      b.fillStyle = 'rgba(200,225,255,0.6)'; b.font = '600 12px Onest Variable, sans-serif'; b.fillText(label, x + 10, y + 20);
    };
    panel(10, BY - 6, 90, 90, 'Hold');
    panel(380, BY - 6, 90, 300, 'Next');
    panel(10, 160, 90, 200, '');

    const drawMini = (k: Kind, cx: number, cy: number, s: number, alpha = 1) => {
      const m = SHAPES[k];
      const rows = m.filter((r) => r.some(Boolean));
      const minC = Math.min(...m.flatMap((r) => r.map((v, i) => (v ? i : 99))));
      const maxC = Math.max(...m.flatMap((r) => r.map((v, i) => (v ? i : -1))));
      const w = (maxC - minC + 1) * s, h = rows.length * s;
      rows.forEach((row, r) => row.forEach((v, c) => { if (v) drawBlock(ctx, cx - w / 2 + (c - minC) * s, cy - h / 2 + r * s, s, COLORS[k], alpha); }));
    };

    const render = () => {
      ctx.save();
      if (shake > 0.4) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      ctx.drawImage(bgc, 0, 0, W, H);
      // grid
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const k = grid[r][c];
        if (!k) continue;
        if (clearing.includes(r)) {
          const f = clearT / 0.28;
          ctx.fillStyle = `rgba(255,255,255,${f})`;
          roundRect(ctx, BX + c * S + 1, BY + r * S + 1, S - 2, S - 2, 4); ctx.fill();
        } else drawBlock(ctx, BX + c * S, BY + r * S, S, over ? '#5a6478' : COLORS[k]);
      }
      if (!over && !clearing.length) {
        const gy = ghostY();
        ctx.strokeStyle = COLORS[cur.k]; ctx.globalAlpha = 0.5; ctx.lineWidth = 2;
        cur.m.forEach((row, r) => row.forEach((v, c) => { if (v && gy + r >= 0) { roundRect(ctx, BX + (cur.x + c) * S + 3, BY + (gy + r) * S + 3, S - 6, S - 6, 4); ctx.stroke(); } }));
        ctx.globalAlpha = 1;
        cur.m.forEach((row, r) => row.forEach((v, c) => { if (v && cur.y + r >= 0) drawBlock(ctx, BX + (cur.x + c) * S, BY + (cur.y + r) * S, S, COLORS[cur.k]); }));
      }
      if (hold) drawMini(hold, 55, BY + 50, 18, canHold ? 1 : 0.35);
      queue.forEach((k, i) => drawMini(k, 425, BY + 50 + i * 54, i === 0 ? 20 : 16));
      // stats
      ctx.fillStyle = 'rgba(200,225,255,0.6)'; ctx.font = '600 12px Onest Variable, sans-serif';
      ctx.fillText('Score', 20, 185); ctx.fillText('Lines', 20, 250); ctx.fillText('Level', 20, 315);
      ctx.fillStyle = '#fff'; ctx.font = '700 20px Unbounded Variable, sans-serif';
      ctx.fillText(String(score), 20, 212); ctx.fillText(String(lines), 20, 277); ctx.fillText(String(level), 20, 342);
      drawParticles(ctx, parts);
      if (over) {
        ctx.fillStyle = `rgba(8,20,38,${Math.min(0.6, overT)})`;
        ctx.fillRect(BX, BY, COLS * S, ROWS * S);
      }
      ctx.restore();
    };

    const stop = startLoop(update, render, 120);
    return () => { stop(); if (keyHandler) window.removeEventListener('keydown', keyHandler); swipeOff?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, demo]);

  return <canvas ref={ref} className="game-canvas" style={{ aspectRatio: `${W}/${H}` }} />;
}
