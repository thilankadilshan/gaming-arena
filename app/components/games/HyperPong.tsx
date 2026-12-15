'use client';
import { useEffect, useRef } from 'react';
import { GameProps, setupCanvas, startLoop, useLatest, Particle, burst, stepParticles, drawParticles, pointerPos, roundRect } from '@/lib/games/engine';
import { sfx } from '@/lib/games/sfx';

const W = 800, H = 500, PW = 14, PH = 96, M = 30, R = 9, TARGET = 7;

export default function HyperPong({ demo, status, runId, onScore, onGameOver }: GameProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const statusRef = useLatest(status);
  const cbs = useLatest({ onScore, onGameOver });

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = setupCanvas(canvas, W, H);
    let ly = H / 2, ry = H / 2, lTarget = H / 2;
    let ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, spin: 0 };
    let trail: { x: number; y: number }[] = [];
    let ps = 0, as = 0, rally = 0, best = 0, score = 0, serveT = 1, server = 1;
    let time = 0, shake = 0, flashL = 0, flashR = 0, msg = '', msgT = 0;
    let aiErr = 0, aiReact = 0, aiAim = H / 2;
    let over = false, overT = 0, reported = false;
    const keys: Record<string, boolean> = {};
    const parts: Particle[] = [];

    const serve = () => {
      ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, spin: 0 }; trail = []; rally = 0; serveT = 1;
    };
    const reset = () => { ps = 0; as = 0; score = 0; best = 0; over = false; overT = 0; reported = false; ly = ry = lTarget = H / 2; parts.length = 0; serve(); cbs.current.onScore?.(0); };
    reset();

    const handlers: [string, EventListener, EventTarget][] = [];
    if (!demo) {
      const kd = (e: KeyboardEvent) => { keys[e.code] = true; if (['ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); };
      const ku = (e: KeyboardEvent) => { keys[e.code] = false; };
      const pm = (e: PointerEvent) => { lTarget = pointerPos(canvas, e, W, H).y; };
      const tm = (e: TouchEvent) => { e.preventDefault(); lTarget = pointerPos(canvas, e.touches[0], W, H).y; };
      handlers.push(['keydown', kd as EventListener, window], ['keyup', ku as EventListener, window], ['pointermove', pm as EventListener, canvas], ['touchmove', tm as EventListener, canvas], ['touchstart', tm as EventListener, canvas]);
      handlers.forEach(([n, f, t]) => t.addEventListener(n, f, n.startsWith('touch') ? { passive: false } : undefined));
    }

    const predict = () => {
      // where will the ball cross x on the right side
      let x = ball.x, y = ball.y, vx = ball.vx, vy = ball.vy;
      if (vx === 0) return H / 2;
      const tx = vx > 0 ? W - M - PW : M + PW;
      let steps = 0;
      while ((vx > 0 ? x < tx : x > tx) && steps < 2000) { x += vx / 120; y += vy / 120; if (y < R || y > H - R) vy = -vy; steps++; }
      return y;
    };

    const update = (dt: number) => {
      time += dt; shake *= 0.9; flashL *= 0.9; flashR *= 0.9; msgT -= dt; stepParticles(parts, dt);
      const playing = demo || statusRef.current === 'playing';
      if (!playing) return;
      if (over) { overT += dt; if (overT > 1.6) { if (demo) reset(); else if (!reported) { reported = true; cbs.current.onGameOver?.(score, { won: ps >= TARGET ? 1 : 0, rally: best }); } } return; }

      // player paddle
      if (demo) {
        if (ball.vx < 0) lTarget = predict() + Math.sin(time) * 20; else lTarget = H / 2;
      } else {
        if (keys.ArrowUp || keys.KeyW) lTarget = Math.min(lTarget, ly) - 640 * dt;
        if (keys.ArrowDown || keys.KeyS) lTarget = Math.max(lTarget, ly) + 640 * dt;
      }
      lTarget = Math.max(PH / 2, Math.min(H - PH / 2, lTarget));
      const prevLy = ly;
      ly += (lTarget - ly) * Math.min(1, dt * (demo ? 9 : 18));
      // AI
      const skill = demo ? 0.85 : Math.min(0.95, 0.72 + ps * 0.035);
      aiReact -= dt;
      if (aiReact <= 0) {
        aiReact = 0.12 + (1 - skill) * 0.4;
        aiErr = (Math.random() - 0.5) * PH * (1.25 - skill) * 1.4;
        aiAim = ball.vx > 0 ? predict() + aiErr : H / 2 + Math.sin(time) * 40;
      }
      const prevRy = ry;
      const maxV = 360 + skill * 260;
      ry += Math.max(-maxV * dt, Math.min(maxV * dt, aiAim - ry));
      ry = Math.max(PH / 2, Math.min(H - PH / 2, ry));

      if (serveT > 0) {
        serveT -= dt;
        if (serveT <= 0) {
          const a = (Math.random() - 0.5) * 0.7;
          const s = 420;
          ball.vx = Math.cos(a) * s * server; ball.vy = Math.sin(a) * s;
          if (!demo) sfx.bounce();
        }
        return;
      }
      trail.unshift({ x: ball.x, y: ball.y }); if (trail.length > 14) trail.pop();
      ball.vy += ball.spin * dt * 60; ball.spin *= 0.985;
      ball.x += ball.vx * dt; ball.y += ball.vy * dt;
      if (ball.y < R) { ball.y = R; ball.vy = Math.abs(ball.vy); if (!demo) sfx.bounce(); }
      if (ball.y > H - R) { ball.y = H - R; ball.vy = -Math.abs(ball.vy); if (!demo) sfx.bounce(); }

      const hit = (py: number, side: 1 | -1, pv: number) => {
        const off = (ball.y - py) / (PH / 2);
        const speed = Math.min(1100, Math.hypot(ball.vx, ball.vy) * 1.06 + 8);
        const a = off * 0.9;
        ball.vx = Math.cos(a) * speed * side; ball.vy = Math.sin(a) * speed;
        ball.spin = pv * 0.012;
        rally++; best = Math.max(best, rally);
        burst(parts, ball.x, ball.y, side === 1 ? '#4de8f0' : '#ff4f8b', 14, 220, 3);
        shake = Math.min(8, 2 + rally * 0.3);
        if (!demo) sfx.hit();
      };
      if (ball.vx < 0 && ball.x - R < M + PW && ball.x > M - 6 && Math.abs(ball.y - ly) < PH / 2 + R) { ball.x = M + PW + R; hit(ly, 1, (ly - prevLy) / dt); flashL = 1; }
      if (ball.vx > 0 && ball.x + R > W - M - PW && ball.x < W - M + 6 && Math.abs(ball.y - ry) < PH / 2 + R) { ball.x = W - M - PW - R; hit(ry, -1, (ry - prevRy) / dt); flashR = 1; }

      if (ball.x < -30 || ball.x > W + 30) {
        const playerScored = ball.x > W;
        burst(parts, playerScored ? W - 10 : 10, ball.y, playerScored ? '#4de8f0' : '#ff4f8b', 40, 320, 4);
        shake = 12;
        if (playerScored) { ps++; score += 100 + rally * 10; server = -1; msg = 'Point'; if (!demo) sfx.pickup(); }
        else { as++; server = 1; msg = 'AI point'; if (!demo) sfx.small(); }
        msgT = 0.9;
        cbs.current.onScore?.(score);
        if (ps >= TARGET || as >= TARGET) {
          over = true; overT = 0;
          if (ps >= TARGET) { score += 1000; cbs.current.onScore?.(score); msg = 'You win'; if (!demo) sfx.win(); }
          else { msg = 'AI wins'; if (!demo) sfx.over(); }
          msgT = 3;
        }
        serve();
      }
    };

    const bg = document.createElement('canvas');
    const b = setupCanvas(bg, W, H);
    const g = b.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#062a2e'); g.addColorStop(0.5, '#0a1c2a'); g.addColorStop(1, '#260a22');
    b.fillStyle = g; b.fillRect(0, 0, W, H);
    b.strokeStyle = 'rgba(255,255,255,0.08)'; b.lineWidth = 2;
    b.strokeRect(10, 10, W - 20, H - 20);
    b.beginPath(); b.arc(W / 2, H / 2, 70, 0, 7); b.stroke();
    b.setLineDash([12, 14]); b.beginPath(); b.moveTo(W / 2, 14); b.lineTo(W / 2, H - 14); b.stroke(); b.setLineDash([]);
    for (const [x, c] of [[0, 'rgba(77,232,240,0.12)'], [W, 'rgba(255,79,139,0.12)']] as [number, string][]) {
      const rg = b.createRadialGradient(x, H / 2, 0, x, H / 2, 320); rg.addColorStop(0, c); rg.addColorStop(1, 'rgba(0,0,0,0)'); b.fillStyle = rg; b.fillRect(0, 0, W, H);
    }

    const paddle = (x: number, y: number, c1: string, c2: string, flash: number) => {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const gl = ctx.createRadialGradient(x + PW / 2, y, 0, x + PW / 2, y, 90); gl.addColorStop(0, c1.replace(')', `,${0.25 + flash * 0.4})`).replace('rgb', 'rgba')); gl.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gl; ctx.fillRect(x - 90, y - 90, 180 + PW, 180);
      ctx.restore();
      const pg = ctx.createLinearGradient(x, 0, x + PW, 0); pg.addColorStop(0, c1); pg.addColorStop(1, c2);
      ctx.fillStyle = pg; roundRect(ctx, x, y - PH / 2, PW, PH, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; roundRect(ctx, x + 3, y - PH / 2 + 6, 3, PH - 12, 1.5); ctx.fill();
    };

    const render = () => {
      ctx.save();
      if (shake > 0.4) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      ctx.drawImage(bg, 0, 0, W, H);
      ctx.textAlign = 'center'; ctx.font = '800 72px Unbounded Variable, sans-serif';
      ctx.fillStyle = 'rgba(77,232,240,0.22)'; ctx.fillText(String(ps), W / 2 - 110, 100);
      ctx.fillStyle = 'rgba(255,79,139,0.22)'; ctx.fillText(String(as), W / 2 + 110, 100);
      ctx.font = '600 13px Onest Variable, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillText(demo ? 'AI vs AI' : 'You', W / 2 - 110, 126); ctx.fillText('AI', W / 2 + 110, 126);
      if (rally > 2) { ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = '600 14px Onest Variable, sans-serif'; ctx.fillText(`Rally ${rally}`, W / 2, H - 30); }
      ctx.textAlign = 'left';
      paddle(M, ly, 'rgb(77,232,240)', 'rgb(20,140,160)', flashL);
      paddle(W - M - PW, ry, 'rgb(255,79,139)', 'rgb(160,30,80)', flashR);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      trail.forEach((t, i) => { ctx.globalAlpha = (1 - i / trail.length) * 0.35; ctx.fillStyle = ball.vx > 0 ? '#4de8f0' : '#ff4f8b'; ctx.beginPath(); ctx.arc(t.x, t.y, R - i * 0.4, 0, 7); ctx.fill(); });
      ctx.restore();
      if (serveT <= 0 || Math.floor(time * 6) % 2 === 0) {
        const bgr = ctx.createRadialGradient(ball.x - 3, ball.y - 3, 1, ball.x, ball.y, R); bgr.addColorStop(0, '#fff'); bgr.addColorStop(1, '#cfe9ff');
        ctx.fillStyle = bgr; ctx.beginPath(); ctx.arc(ball.x, ball.y, R, 0, 7); ctx.fill();
      }
      drawParticles(ctx, parts);
      if (msgT > 0) {
        ctx.globalAlpha = Math.min(1, msgT * 2); ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '700 30px Unbounded Variable, sans-serif';
        ctx.fillText(msg, W / 2, H / 2 + 12); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
      }
      ctx.restore();
    };

    const stop = startLoop(update, render, 120);
    return () => { stop(); handlers.forEach(([n, f, t]) => t.removeEventListener(n, f)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, demo]);

  return <canvas ref={ref} className="game-canvas" style={{ aspectRatio: `${W}/${H}`, touchAction: 'none' }} />;
}
