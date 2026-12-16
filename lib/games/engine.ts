'use client';
import { useEffect, useRef } from 'react';

export type GameStatus = 'ready' | 'playing' | 'paused' | 'over';

export interface GameProps {
  demo?: boolean;
  status: GameStatus;
  runId: number;
  onScore?: (score: number) => void;
  onGameOver?: (score: number, stats?: Record<string, number>) => void;
  onRequestPause?: () => void;
}

/** Sets up a crisp, DPR-aware canvas with a fixed logical resolution. */
export function setupCanvas(canvas: HTMLCanvasElement, w: number, h: number) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

/** Keeps a ref in sync with the latest value (for use inside RAF loops). */
export function useLatest<T>(v: T) {
  const r = useRef(v);
  r.current = v;
  return r;
}

/** Fixed-step loop. update(dt) is called at `hz`; render(alpha) every frame. */
export function startLoop(update: (dt: number) => void, render: (alpha: number) => void, hz = 120) {
  let raf = 0;
  let last = performance.now();
  let acc = 0;
  const step = 1 / hz;
  const frame = (now: number) => {
    let delta = (now - last) / 1000;
    last = now;
    if (delta > 0.25) delta = 0.25;
    acc += delta;
    while (acc >= step) {
      update(step);
      acc -= step;
    }
    render(acc / step);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}

export interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; g?: number }

export function burst(list: Particle[], x: number, y: number, color: string, n = 16, speed = 180, size = 3, g = 0) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.3 + Math.random() * 0.9);
    const life = 0.4 + Math.random() * 0.5;
    list.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, size: size * (0.5 + Math.random()), color, g });
  }
}

export function stepParticles(list: Particle[], dt: number) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life -= dt;
    if (p.life <= 0) { list.splice(i, 1); continue; }
    p.vx *= 0.98; p.vy *= 0.98;
    p.vy += (p.g || 0) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
  }
}

export function drawParticles(ctx: CanvasRenderingContext2D, list: Particle[]) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of list) {
    const k = p.life / p.max;
    ctx.globalAlpha = k;
    ctx.fillStyle = p.color;
    const s = p.size * (0.4 + k * 0.6);
    ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
  }
  ctx.restore();
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Swipe / tap detection on an element. Returns cleanup. */
export function onSwipe(
  el: HTMLElement,
  cb: (dir: 'up' | 'down' | 'left' | 'right' | 'tap') => void,
  threshold = 24,
) {
  let sx = 0, sy = 0, active = false;
  const start = (e: TouchEvent) => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; active = true; };
  const end = (e: TouchEvent) => {
    if (!active) return;
    active = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return cb('tap');
    if (Math.abs(dx) > Math.abs(dy)) cb(dx > 0 ? 'right' : 'left');
    else cb(dy > 0 ? 'down' : 'up');
  };
  const prevent = (e: TouchEvent) => e.preventDefault();
  el.addEventListener('touchstart', start, { passive: true });
  el.addEventListener('touchend', end);
  el.addEventListener('touchmove', prevent, { passive: false });
  return () => {
    el.removeEventListener('touchstart', start);
    el.removeEventListener('touchend', end);
    el.removeEventListener('touchmove', prevent);
  };
}

/** Pointer position in logical canvas coordinates. */
export function pointerPos(canvas: HTMLCanvasElement, e: { clientX: number; clientY: number }, w: number, h: number) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * w, y: ((e.clientY - r.top) / r.height) * h };
}

export const useMountEffect = useEffect;
