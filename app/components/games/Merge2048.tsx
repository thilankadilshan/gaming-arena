'use client';
import { useEffect, useRef } from 'react';
import { GameProps, setupCanvas, startLoop, useLatest, Particle, burst, stepParticles, drawParticles, onSwipe, roundRect } from '@/lib/games/engine';
import { sfx } from '@/lib/games/sfx';

const W = 520, H = 520, N = 4, PAD = 16, GAP = 14, CS = (W - PAD * 2 - GAP * (N - 1)) / N;
type Tile = { id: number; v: number; r: number; c: number; fr: number; fc: number; born: number; pop: number; dying?: boolean };
const PALETTE: Record<number, [string, string]> = {
  2: ['#3a3020', '#f5e6c8'], 4: ['#4a3b22', '#f5e6c8'], 8: ['#c66a2b', '#fff'], 16: ['#d9542f', '#fff'], 32: ['#e0403e', '#fff'],
  64: ['#e8283a', '#fff'], 128: ['#f2b632', '#2a1a05'], 256: ['#f5c23d', '#2a1a05'], 512: ['#f7cf47', '#2a1a05'], 1024: ['#ffd955', '#2a1a05'], 2048: ['#ffe46b', '#2a1a05'],
};
const pos = (i: number) => PAD + i * (CS + GAP);

export default function Merge2048({ demo, status, runId, onScore, onGameOver }: GameProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const statusRef = useLatest(status);
  const cbs = useLatest({ onScore, onGameOver });

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = setupCanvas(canvas, W, H);
    let tiles: Tile[] = [], nextId = 1, score = 0, anim = 1, time = 0, over = false, overT = 0, reported = false, won = false, winT = 0;
    let history: { tiles: { v: number; r: number; c: number }[]; score: number } | null = null;
    let demoT = 0;
    const parts: Particle[] = [];

    const at = (r: number, c: number) => tiles.find((t) => !t.dying && t.r === r && t.c === c);
    const addRandom = () => {
      const empty: [number, number][] = [];
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!at(r, c)) empty.push([r, c]);
      if (!empty.length) return;
      const [r, c] = empty[Math.floor(Math.random() * empty.length)];
      tiles.push({ id: nextId++, v: Math.random() < 0.9 ? 2 : 4, r, c, fr: r, fc: c, born: 0, pop: 0 });
    };
    const reset = () => {
      tiles = []; score = 0; over = false; overT = 0; reported = false; won = false; history = null; parts.length = 0;
      addRandom(); addRandom();
      tiles.forEach((t) => (t.born = 1));
      cbs.current.onScore?.(0);
    };
    reset();

    const canMove = () => {
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const t = at(r, c); if (!t) return true;
        const rt = at(r, c + 1), dn = at(r + 1, c);
        if ((rt && rt.v === t.v) || (dn && dn.v === t.v)) return true;
      }
      return false;
    };

    const move = (dir: 'up' | 'down' | 'left' | 'right', dry = false): boolean => {
      tiles = tiles.filter((t) => !t.dying);
      const vec = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[dir];
      const order = [0, 1, 2, 3];
      const rows = vec[0] === 1 ? [...order].reverse() : order;
      const cols = vec[1] === 1 ? [...order].reverse() : order;
      const snapshot = { tiles: tiles.map((t) => ({ v: t.v, r: t.r, c: t.c })), score };
      const grid: (Tile | null)[][] = Array.from({ length: N }, () => Array(N).fill(null));
      const clones = dry ? tiles.map((t) => ({ ...t })) : tiles;
      clones.forEach((t) => (grid[t.r][t.c] = t));
      const merged = new Set<number>();
      let moved = false, gained = 0;
      clones.forEach((t) => { t.fr = t.r; t.fc = t.c; });
      for (const r of rows) for (const c of cols) {
        const t = grid[r][c]; if (!t) continue;
        let nr = r, nc = c;
        while (true) {
          const tr = nr + vec[0], tc = nc + vec[1];
          if (tr < 0 || tr >= N || tc < 0 || tc >= N) break;
          const o = grid[tr][tc];
          if (!o) { nr = tr; nc = tc; continue; }
          if (o.v === t.v && !merged.has(o.id)) {
            grid[r][c] = null;
            t.r = tr; t.c = tc; t.dying = true;
            o.v *= 2; o.pop = 1; merged.add(o.id); gained += o.v; moved = true;
            if (!dry) burst(parts, pos(tc) + CS / 2, pos(tr) + CS / 2, (PALETTE[o.v] || PALETTE[2048])[0], 10, 160, 4);
            if (!dry && o.v >= 2048 && !won) { won = true; winT = 2.5; }
            nr = -1; break;
          }
          break;
        }
        if (nr === -1) continue;
        if (nr !== r || nc !== c) { grid[r][c] = null; grid[nr][nc] = t; t.r = nr; t.c = nc; moved = true; }
      }
      if (dry) return moved;
      if (moved) {
        history = snapshot;
        score += gained; anim = 0;
        cbs.current.onScore?.(score);
        if (!demo) gained ? sfx.merge(gained) : sfx.move();
        setTimeout(() => {}, 0);
        addRandom();
        if (!canMove()) { over = true; overT = 0; if (!demo) sfx.over(); }
      }
      return moved;
    };
    const undo = () => {
      if (!history || over) return;
      tiles = history.tiles.map((t) => ({ id: nextId++, v: t.v, r: t.r, c: t.c, fr: t.r, fc: t.c, born: 1, pop: 0 }));
      score = history.score; history = null; anim = 1;
      cbs.current.onScore?.(score);
      if (!demo) sfx.rotate();
    };

    let keyHandler: ((e: KeyboardEvent) => void) | null = null;
    let swipeOff: (() => void) | null = null;
    if (!demo) {
      keyHandler = (e) => {
        const m: Record<string, 'up' | 'down' | 'left' | 'right'> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
        if (statusRef.current !== 'playing') return;
        if (m[e.code]) { e.preventDefault(); if (!over) move(m[e.code]); }
        if (e.code === 'KeyU' || e.code === 'KeyZ') undo();
      };
      window.addEventListener('keydown', keyHandler);
      swipeOff = onSwipe(canvas, (d) => { if (d !== 'tap' && statusRef.current === 'playing' && !over) move(d); });
    }

    const update = (dt: number) => {
      time += dt; stepParticles(parts, dt);
      anim = Math.min(1, anim + dt / 0.11);
      tiles.forEach((t) => { if (anim >= 1) t.born = Math.min(1, t.born + dt / 0.15); t.pop = Math.max(0, t.pop - dt / 0.2); });
      if (anim >= 1) tiles = tiles.filter((t) => !t.dying);
      winT -= dt;
      const playing = demo || statusRef.current === 'playing';
      if (!playing) return;
      if (over) { overT += dt; if (overT > 1.2) { if (demo) reset(); else if (!reported) { reported = true; cbs.current.onGameOver?.(score, { maxTile: Math.max(...tiles.map((t) => t.v)) }); } } return; }
      if (demo) {
        demoT += dt;
        if (demoT > 0.32 && anim >= 1) {
          demoT = 0;
          for (const d of ['down', 'left', 'right', 'up'] as const) if (move(d, true)) { move(d); break; }
        }
      }
    };

    const bg = document.createElement('canvas');
    const b = setupCanvas(bg, W, H);
    b.fillStyle = '#241c10'; roundRect(b, 0, 0, W, H, 18); b.fill();
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { b.fillStyle = 'rgba(255,220,150,0.06)'; roundRect(b, pos(c), pos(r), CS, CS, 12); b.fill(); }

    const render = () => {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(bg, 0, 0, W, H);
      const e = 1 - Math.pow(1 - anim, 3);
      const sorted = [...tiles].sort((a, b2) => (a.dying ? -1 : 0) - (b2.dying ? -1 : 0));
      for (const t of sorted) {
        const x = pos(t.fc) + (pos(t.c) - pos(t.fc)) * e;
        const y = pos(t.fr) + (pos(t.r) - pos(t.fr)) * e;
        let s = 1;
        if (t.born < 1) s = anim < 1 ? 0 : t.born < 1 ? 0.3 + 0.7 * (1 - Math.pow(1 - t.born, 3)) : 1;
        if (t.pop > 0 && anim >= 1) s = 1 + Math.sin(t.pop * Math.PI) * 0.12;
        if (s <= 0) continue;
        const [bgc, fg] = PALETTE[t.v] || ['#fff07a', '#2a1a05'];
        ctx.save();
        ctx.translate(x + CS / 2, y + CS / 2); ctx.scale(s, s);
        ctx.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(ctx, -CS / 2 + 2, -CS / 2 + 5, CS, CS, 12); ctx.fill();
        const g = ctx.createLinearGradient(0, -CS / 2, 0, CS / 2); g.addColorStop(0, shade(bgc, 25)); g.addColorStop(1, shade(bgc, -15));
        ctx.fillStyle = g; roundRect(ctx, -CS / 2, -CS / 2, CS, CS, 12); ctx.fill();
        if (t.v >= 128) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = `rgba(255,220,120,${0.12 + Math.sin(time * 3) * 0.06})`; roundRect(ctx, -CS / 2, -CS / 2, CS, CS, 12); ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
        }
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; roundRect(ctx, -CS / 2 + 6, -CS / 2 + 5, CS - 12, CS * 0.3, 8); ctx.fill();
        ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const fs = t.v < 100 ? 46 : t.v < 1000 ? 38 : 30;
        ctx.font = `700 ${fs}px Unbounded Variable, sans-serif`;
        ctx.fillText(String(t.v), 0, 3);
        ctx.restore();
      }
      drawParticles(ctx, parts);
      if (winT > 0) {
        ctx.fillStyle = `rgba(36,28,16,${Math.min(0.7, winT)})`; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#ffe46b'; ctx.textAlign = 'center'; ctx.font = '800 54px Unbounded Variable, sans-serif'; ctx.fillText('2048!', W / 2, H / 2);
        ctx.font = '500 16px Onest Variable, sans-serif'; ctx.fillStyle = '#fff'; ctx.fillText('Keep going for a bigger tile', W / 2, H / 2 + 44);
      }
      if (over) { ctx.fillStyle = `rgba(20,14,6,${Math.min(0.55, overT)})`; ctx.fillRect(0, 0, W, H); }
    };

    const stop = startLoop(update, render, 120);
    return () => { stop(); if (keyHandler) window.removeEventListener('keydown', keyHandler); swipeOff?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, demo]);

  return <canvas ref={ref} className="game-canvas" style={{ aspectRatio: `${W}/${H}` }} />;
}

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
}
