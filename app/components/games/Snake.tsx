'use client';
import { useEffect, useRef } from 'react';
import { GameProps, setupCanvas, startLoop, useLatest, Particle, burst, stepParticles, drawParticles, onSwipe } from '@/lib/games/engine';
import { sfx } from '@/lib/games/sfx';

const W = 600, H = 600, N = 20, C = W / N;
type P = { x: number; y: number };
const DIRS: Record<string, P> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };

function lerpColor(a: number[], b: number[], t: number) {
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
}

export default function Snake({ demo, status, runId, onScore, onGameOver }: GameProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const statusRef = useLatest(status);
  const cbs = useLatest({ onScore, onGameOver });

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = setupCanvas(canvas, W, H);

    let body: P[], prev: P[], dir: P, queue: P[], food: P, gold: P | null, goldTime: number;
    let reported = false;
    let tick: number, acc: number, score: number, apples: number, golds: number, dead: boolean, deadT: number, shake: number, time: number;
    const parts: Particle[] = [];

    const free = (p: P) => !body.some((b) => b.x === p.x && b.y === p.y) && !(food && food.x === p.x && food.y === p.y);
    const randFree = (): P => {
      for (let i = 0; i < 500; i++) {
        const p = { x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * N) };
        if (free(p)) return p;
      }
      return { x: 0, y: 0 };
    };

    const reset = () => {
      body = [{ x: 7, y: 10 }, { x: 6, y: 10 }, { x: 5, y: 10 }, { x: 4, y: 10 }];
      prev = body.map((b) => ({ ...b }));
      dir = { x: 1, y: 0 }; queue = [];
      food = { x: 14, y: 10 }; gold = null; goldTime = 0;
      tick = 0.125; acc = 0; score = 0; apples = 0; golds = 0; dead = false; deadT = 0; shake = 0; time = 0; reported = false;
      parts.length = 0;
      cbs.current.onScore?.(0);
    };
    reset();

    const turn = (name: string) => {
      const d = DIRS[name]; if (!d) return;
      const last = queue[queue.length - 1] || dir;
      if (d.x === -last.x && d.y === -last.y) return;
      if (d.x === last.x && d.y === last.y) return;
      if (queue.length < 3) queue.push(d);
    };

    // --- autopilot (demo) ---
    const blocked = (p: P, ignoreTail = true) => {
      if (p.x < 0 || p.y < 0 || p.x >= N || p.y >= N) return true;
      const len = ignoreTail ? body.length - 1 : body.length;
      for (let i = 0; i < len; i++) if (body[i].x === p.x && body[i].y === p.y) return true;
      return false;
    };
    const flood = (s: P) => {
      const seen = new Set<number>(); const st = [s]; let n = 0;
      while (st.length && n < 200) {
        const p = st.pop()!; const k = p.y * N + p.x;
        if (seen.has(k) || blocked(p)) continue;
        seen.add(k); n++;
        for (const d of Object.values(DIRS)) st.push({ x: p.x + d.x, y: p.y + d.y });
      }
      return n;
    };
    const autopilot = () => {
      const head = body[0];
      const target = gold || food;
      // BFS
      const q: P[] = [head]; const from = new Map<number, number>(); from.set(head.y * N + head.x, -1);
      let found = false;
      while (q.length) {
        const p = q.shift()!;
        if (p.x === target.x && p.y === target.y) { found = true; break; }
        for (const d of Object.values(DIRS)) {
          const n = { x: p.x + d.x, y: p.y + d.y }; const k = n.y * N + n.x;
          if (from.has(k) || blocked(n)) continue;
          from.set(k, p.y * N + p.x); q.push(n);
        }
      }
      let next: P | null = null;
      if (found) {
        let k = target.y * N + target.x;
        while (from.get(k) !== head.y * N + head.x && from.get(k) !== -1) k = from.get(k)!;
        next = { x: k % N, y: Math.floor(k / N) };
        if (flood(next) < body.length) next = null;
      }
      if (!next) {
        let best = -1;
        for (const d of Object.values(DIRS)) {
          const n = { x: head.x + d.x, y: head.y + d.y };
          if (blocked(n)) continue;
          const f = flood(n);
          if (f > best) { best = f; next = n; }
        }
      }
      if (next) {
        const d = { x: next.x - head.x, y: next.y - head.y };
        if (!(d.x === -dir.x && d.y === -dir.y)) queue = [d];
      }
    };

    const step = () => {
      if (demo) autopilot();
      if (queue.length) dir = queue.shift()!;
      prev = body.map((b) => ({ ...b }));
      const head = { x: body[0].x + dir.x, y: body[0].y + dir.y };
      const willEat = head.x === food.x && head.y === food.y;
      const willGold = !!gold && head.x === gold.x && head.y === gold.y;
      const hitSelf = body.slice(0, willEat || willGold ? body.length : body.length - 1).some((b) => b.x === head.x && b.y === head.y);
      if (head.x < 0 || head.y < 0 || head.x >= N || head.y >= N || hitSelf) {
        dead = true; shake = 14;
        burst(parts, (body[0].x + 0.5) * C, (body[0].y + 0.5) * C, '#ff5d73', 40, 260, 5);
        if (!demo) sfx.over();
        return;
      }
      body.unshift(head);
      if (willEat) {
        apples++; score += 10;
        burst(parts, (head.x + 0.5) * C, (head.y + 0.5) * C, '#ff6b6b', 18, 200, 4);
        if (!demo) sfx.pickup();
        food = randFree();
        tick = Math.max(0.06, tick - 0.003);
        if (apples % 5 === 0 && !gold) { gold = randFree(); goldTime = 6; }
      } else if (willGold) {
        golds++; score += 50; gold = null;
        burst(parts, (head.x + 0.5) * C, (head.y + 0.5) * C, '#ffd54a', 30, 260, 5);
        if (!demo) sfx.bonus();
      } else {
        body.pop();
      }
      if (willEat || willGold) cbs.current.onScore?.(score);
    };

    let keyHandler: ((e: KeyboardEvent) => void) | null = null;
    let swipeOff: (() => void) | null = null;
    if (!demo) {
      keyHandler = (e) => {
        const m: Record<string, string> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
        if (m[e.code]) { e.preventDefault(); if (statusRef.current === 'playing') turn(m[e.code]); }
      };
      window.addEventListener('keydown', keyHandler);
      swipeOff = onSwipe(canvas, (d) => { if (d !== 'tap' && statusRef.current === 'playing') turn(d); });
    }

    const update = (dt: number) => {
      time += dt;
      stepParticles(parts, dt);
      shake *= 0.9;
      const playing = demo || statusRef.current === 'playing';
      if (!playing) return;
      if (dead) {
        deadT += dt;
        if (deadT > 0.9) {
          if (demo) reset();
          else if (!reported) { reported = true; cbs.current.onGameOver?.(score, { applesEaten: apples, starsCollected: golds }); }
        }
        return;
      }
      if (gold) { goldTime -= dt; if (goldTime <= 0) gold = null; }
      acc += dt;
      while (acc >= tick && !dead) { acc -= tick; step(); }
    };

    // static board layer
    const board = document.createElement('canvas');
    const bctx = setupCanvas(board, W, H);
    const bg = bctx.createRadialGradient(W / 2, H / 2, 50, W / 2, H / 2, W * 0.75);
    bg.addColorStop(0, '#163a32'); bg.addColorStop(1, '#0a1c19');
    bctx.fillStyle = bg; bctx.fillRect(0, 0, W, H);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if ((x + y) % 2 === 0) { bctx.fillStyle = 'rgba(255,255,255,0.025)'; bctx.fillRect(x * C, y * C, C, C); }
    }
    bctx.fillStyle = 'rgba(57,230,161,0.12)';
    for (let y = 1; y < N; y++) for (let x = 1; x < N; x++) bctx.fillRect(x * C - 1, y * C - 1, 2, 2);

    const headColor = [120, 255, 190], tailColor = [20, 120, 95];

    const drawApple = (cx: number, cy: number, r: number) => {
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.95, r * 0.8, r * 0.25, 0, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
      g.addColorStop(0, '#ff9a8a'); g.addColorStop(0.5, '#f0324b'); g.addColorStop(1, '#9e1028');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx - r * 0.25, cy, r * 0.8, 0, Math.PI * 2); ctx.arc(cx + r * 0.25, cy, r * 0.8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#5b3a1a'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.6); ctx.quadraticCurveTo(cx + 1, cy - r * 1.1, cx + 3, cy - r * 1.25); ctx.stroke();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath(); ctx.ellipse(cx + r * 0.45, cy - r * 1.05, r * 0.42, r * 0.2, -0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.ellipse(cx - r * 0.45, cy - r * 0.3, r * 0.18, r * 0.28, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    };

    const drawGold = (cx: number, cy: number, r: number, t: number) => {
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(Math.sin(time * 3) * 0.2);
      ctx.globalCompositeOperation = 'lighter';
      const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.4);
      halo.addColorStop(0, 'rgba(255,213,74,0.5)'); halo.addColorStop(1, 'rgba(255,213,74,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, r * 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 === 0 ? r * 1.1 : r * 0.5;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(0, -r, 0, r);
      g.addColorStop(0, '#fff3b0'); g.addColorStop(1, '#f5a700');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = '#a86a00'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.restore();
      // timer ring
      ctx.strokeStyle = 'rgba(255,213,74,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, r * 1.7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (t / 6)); ctx.stroke();
    };

    const render = (alpha: number) => {
      const playing = demo || statusRef.current === 'playing';
      const t = playing && !dead ? Math.min(1, acc / tick) : 1;
      ctx.save();
      if (shake > 0.5) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      ctx.drawImage(board, 0, 0, W, H);

      drawApple((food.x + 0.5) * C, (food.y + 0.5) * C + Math.sin(time * 4) * 2, C * 0.36);
      if (gold) drawGold((gold.x + 0.5) * C, (gold.y + 0.5) * C, C * 0.38, goldTime);

      // interpolated points
      const pts = body.map((b, i) => {
        const p = prev[i] || prev[prev.length - 1];
        return { x: (p.x + (b.x - p.x) * t + 0.5) * C, y: (p.y + (b.y - p.y) * t + 0.5) * C };
      });
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      // shadow
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = C * 0.82;
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x + 3, p.y + 5) : ctx.moveTo(p.x + 3, p.y + 5))); ctx.stroke();
      // body
      for (let i = pts.length - 1; i > 0; i--) {
        const k = i / Math.max(1, pts.length - 1);
        ctx.strokeStyle = dead ? lerpColor([255, 120, 130], [110, 30, 50], k) : lerpColor(headColor, tailColor, k);
        ctx.lineWidth = C * (0.78 - k * 0.22);
        ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[i - 1].x, pts[i - 1].y); ctx.stroke();
      }
      // scale highlight
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = C * 0.16;
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x - 3, p.y - 4) : ctx.moveTo(p.x - 3, p.y - 4))); ctx.stroke();
      // head
      const h = pts[0];
      const hd = queue.length && !demo ? dir : dir;
      ctx.fillStyle = dead ? '#ff8090' : '#8dffc9';
      ctx.beginPath(); ctx.arc(h.x, h.y, C * 0.46, 0, Math.PI * 2); ctx.fill();
      const ex = -hd.y, ey = hd.x;
      for (const s of [-1, 1]) {
        const x = h.x + hd.x * C * 0.14 + ex * s * C * 0.2, y = h.y + hd.y * C * 0.14 + ey * s * C * 0.2;
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, C * 0.13, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#062019';
        if (dead) {
          ctx.strokeStyle = '#062019'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3); ctx.moveTo(x + 3, y - 3); ctx.lineTo(x - 3, y + 3); ctx.stroke();
        } else { ctx.beginPath(); ctx.arc(x + hd.x * 2, y + hd.y * 2, C * 0.07, 0, Math.PI * 2); ctx.fill(); }
      }
      // tongue flick
      if (!dead && Math.sin(time * 6) > 0.6) {
        ctx.strokeStyle = '#ff4f6d'; ctx.lineWidth = 2;
        const tx = h.x + hd.x * C * 0.5, ty = h.y + hd.y * C * 0.5;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + hd.x * 9, ty + hd.y * 9); ctx.stroke();
      }
      drawParticles(ctx, parts);
      ctx.restore();
      void alpha;
    };

    const stop = startLoop(update, render, 120);
    return () => {
      stop();
      if (keyHandler) window.removeEventListener('keydown', keyHandler);
      swipeOff?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, demo]);

  return <canvas ref={ref} className="game-canvas" style={{ aspectRatio: `${W}/${H}` }} />;
}
