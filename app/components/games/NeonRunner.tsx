'use client';
import { useEffect, useRef } from 'react';
import { GameProps, setupCanvas, startLoop, useLatest, Particle, burst, stepParticles, drawParticles, onSwipe, roundRect } from '@/lib/games/engine';
import { sfx } from '@/lib/games/sfx';

const W = 960, H = 540, GROUND = 430, PX = 200;
type Seg = { x: number; w: number; h: number };
type Obs = { x: number; kind: 'crate' | 'wall' | 'drone'; w: number; h: number; y: number };
type Coin = { x: number; y: number; got: boolean };

export default function NeonRunner({ demo, status, runId, onScore, onGameOver }: GameProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const statusRef = useLatest(status);
  const cbs = useLatest({ onScore, onGameOver });

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = setupCanvas(canvas, W, H);
    let segs: Seg[] = [], obs: Obs[] = [], coins: Coin[] = [];
    let y = 0, vy = 0, jumps = 0, onGround = true, slideT = 0, runT = 0;
    let speed = 380, dist = 0, coinCount = 0, score = 0, lastScore = -1, time = 0, shake = 0;
    let dead = false, deadT = 0, reported = false;
    let farX = 0, midX = 0, airT = 0, aiT = 0;
    let plannedDbl: number | null = null;
    const parts: Particle[] = [];

    const groundAt = (x: number) => { for (const s of segs) if (x >= s.x && x <= s.x + s.w) return s.h; return null; };
    const genSeg = () => {
      const last = segs[segs.length - 1];
      const gap = segs.length < 3 ? 0 : 90 + Math.random() * Math.min(160, speed * 0.25);
      const w = 600 + Math.random() * 700;
      const h = GROUND + (segs.length < 3 ? 0 : Math.round((Math.random() - 0.5) * 60));
      const s = { x: last ? last.x + last.w + gap : -100, w, h };
      segs.push(s);
      if (segs.length > 3) {
        // obstacles
        let ox = s.x + 220;
        while (ox < s.x + s.w - 160) {
          const r = Math.random();
          if (r < 0.4) obs.push({ x: ox, kind: 'crate', w: 44, h: 44, y: s.h - 44 });
          else if (r < 0.62 && speed > 430) obs.push({ x: ox, kind: 'wall', w: 30, h: 96, y: s.h - 96 });
          else if (r < 0.85) obs.push({ x: ox, kind: 'drone', w: 50, h: 26, y: s.h - 78 });
          else for (let k = 0; k < 5; k++) coins.push({ x: ox + k * 36, y: s.h - 60 - Math.sin((k / 4) * Math.PI) * 70, got: false });
          ox += 300 + Math.random() * 380;
        }
        if (gap > 0) for (let k = 0; k < 4; k++) coins.push({ x: s.x - gap + (gap / 3) * k - 10, y: s.h - 120 - Math.sin((k / 3) * Math.PI) * 40, got: false });
      }
    };
    const reset = () => {
      segs = []; obs = []; coins = [];
      for (let i = 0; i < 4; i++) genSeg();
      y = GROUND; vy = 0; jumps = 0; onGround = true; slideT = 0; plannedDbl = null; airT = 0;
      speed = 380; dist = 0; coinCount = 0; score = 0; lastScore = -1; dead = false; deadT = 0; reported = false; parts.length = 0;
      cbs.current.onScore?.(0);
    };
    reset();

    const jump = () => {
      if (dead) return;
      if (onGround || jumps < 2) {
        vy = jumps === 0 ? -880 : -760; jumps++; onGround = false; slideT = 0;
        burst(parts, PX, y, '#ff4f8b', 8, 140, 3);
        if (!demo) sfx.jump();
      }
    };
    const slide = () => { if (dead) return; if (onGround) { slideT = 0.65; if (!demo) sfx.move(); } else vy = Math.max(vy, 900); };

    let kd: ((e: KeyboardEvent) => void) | null = null, swipeOff: (() => void) | null = null;
    let pd: ((e: PointerEvent) => void) | null = null;
    if (!demo) {
      kd = (e) => {
        if (statusRef.current !== 'playing') return;
        if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) { e.preventDefault(); if (!e.repeat) jump(); }
        if (['ArrowDown', 'KeyS'].includes(e.code)) { e.preventDefault(); slide(); }
      };
      window.addEventListener('keydown', kd);
      swipeOff = onSwipe(canvas, (d) => { if (statusRef.current !== 'playing') return; if (d === 'down') slide(); else jump(); });
      pd = (e) => { if (e.pointerType === 'mouse' && statusRef.current === 'playing') jump(); };
      canvas.addEventListener('pointerdown', pd);
    }

    // look-ahead used only by the demo autopilot
    const sim = (jumpAt: number | null, dblAt: number | null, slideNow: boolean) => {
      let sy = y, svy = vy, sj = jumps, sg = onGround, st = slideNow ? 0.65 : slideT, t = 0, off = 0, usedJ = false, usedD = false;
      const h = 1 / 60;
      while (t < 1.15) {
        if (jumpAt !== null && !usedJ && t >= jumpAt && (sg || sj < 2)) { svy = sj === 0 ? -880 : -760; sj++; sg = false; st = 0; usedJ = true; }
        else if (dblAt !== null && usedJ && !usedD && t >= dblAt && sj < 2) { svy = -760; sj++; usedD = true; }
        t += h; off += speed * h; st -= h;
        svy += 2500 * h; sy += svy * h;
        const g = groundAt(PX + off);
        if (g !== null && svy >= 0 && sy >= g && sy - svy * h <= g + 4) { sy = g; svy = 0; sg = true; sj = 0; }
        else if (g === null || sy < g - 1) sg = false;
        if (g !== null && sy > g + 10 && !sg && svy > 0 && sy - g < 40) return false;
        if (sy > H) return false;
        const ph = st > 0 ? 34 : 70;
        const bx = PX + off - 14;
        for (const o of obs) if (bx < o.x + o.w && bx + 28 > o.x && sy - ph < o.y + o.h && sy > o.y) return false;
      }
      return true;
    };

    const die = () => {
      dead = true; deadT = 0; shake = 16;
      burst(parts, PX, y - 30, '#ff4f8b', 40, 300, 5, 600); burst(parts, PX, y - 30, '#4de8f0', 30, 260, 4, 600);
      if (!demo) sfx.over();
    };

    const update = (dt: number) => {
      time += dt; shake *= 0.9; stepParticles(parts, dt);
      const playing = demo || statusRef.current === 'playing';
      if (!playing) return;
      if (dead) { deadT += dt; if (deadT > 1.1) { if (demo) reset(); else if (!reported) { reported = true; cbs.current.onGameOver?.(score, { coins: coinCount, distance: Math.floor(dist / 10) }); } } return; }

      speed = Math.min(900, speed + dt * 9);
      const dx = speed * dt;
      dist += dx; farX += dx * 0.12; midX += dx * 0.35; runT += dt * speed / 60;
      segs.forEach((s) => (s.x -= dx)); obs.forEach((o) => (o.x -= dx)); coins.forEach((c) => (c.x -= dx));
      if (segs[0].x + segs[0].w < -200) segs.shift();
      obs = obs.filter((o) => o.x > -100); coins = coins.filter((c) => c.x > -50);
      while (segs[segs.length - 1].x < W + 400) genSeg();

      if (demo) {
        airT = onGround ? 0 : airT + dt;
        aiT -= dt;
        if (onGround && aiT <= 0) {
          aiT = 1 / 30;
          if (!sim(null, null, false)) {
            if (sim(null, null, true)) slide();
            else {
              let chosen: number | null | undefined;
              for (const d of [null, 0.22, 0.3, 0.38, 0.46, 0.55, 0.12]) if (sim(0, d, false)) { chosen = d; break; }
              plannedDbl = chosen === undefined ? 0.35 : chosen;
              jump();
            }
          }
        } else if (!onGround && jumps === 1 && plannedDbl !== null && airT >= plannedDbl) { plannedDbl = null; jump(); }
        else if (!onGround && jumps === 1 && plannedDbl === null && aiT <= 0) { aiT = 1 / 30; if (!sim(null, null, false) && sim(0, null, false)) jump(); }
      }

      slideT -= dt;
      vy += 2500 * dt;
      y += vy * dt;
      const g = groundAt(PX);
      if (g !== null && vy >= 0 && y >= g && y - vy * dt <= g + 4) {
        if (!onGround) burst(parts, PX, g, '#ffffff', 6, 90, 2);
        y = g; vy = 0; onGround = true; jumps = 0;
      } else if (g === null || y < g - 1) onGround = false;
      if (g !== null && y > g + 10 && onGround === false && vy > 0 && y - g < 40) {
        // ran into a taller rooftop edge
        die(); return;
      }
      if (y > H + 80) { die(); return; }

      const ph = slideT > 0 ? 34 : 70;
      const box = { x: PX - 14, y: y - ph, w: 28, h: ph };
      for (const o of obs) {
        if (box.x < o.x + o.w && box.x + box.w > o.x && box.y < o.y + o.h && box.y + box.h > o.y) { die(); return; }
      }
      for (const c of coins) {
        if (!c.got && Math.abs(c.x - PX) < 24 && Math.abs(c.y - (y - ph / 2)) < 44) {
          c.got = true; coinCount++; burst(parts, c.x, c.y, '#ffd447', 10, 140, 3);
          if (!demo) sfx.coin();
        }
      }
      score = Math.floor(dist / 10) + coinCount * 50;
      if (score !== lastScore && Math.floor(time * 10) % 2 === 0) { lastScore = score; cbs.current.onScore?.(score); }
    };

    // --- prerendered layers ---
    const sky = document.createElement('canvas');
    const s = setupCanvas(sky, W, H);
    const sg = s.createLinearGradient(0, 0, 0, H); sg.addColorStop(0, '#1a0b2e'); sg.addColorStop(0.55, '#4a1640'); sg.addColorStop(1, '#ff5a7a');
    s.fillStyle = sg; s.fillRect(0, 0, W, H);
    // sun with stripes
    const sunY = 330;
    const sun = s.createLinearGradient(0, sunY - 150, 0, sunY + 50); sun.addColorStop(0, '#ffe08a'); sun.addColorStop(1, '#ff4f8b');
    s.fillStyle = sun; s.beginPath(); s.arc(W * 0.68, sunY, 150, Math.PI, 0); s.fill();
    s.fillStyle = sg;
    for (let i = 0; i < 7; i++) s.fillRect(W * 0.68 - 160, sunY - 60 + i * 13, 320, 2 + i * 1.3);
    for (let i = 0; i < 80; i++) { s.fillStyle = `rgba(255,255,255,${Math.random() * 0.6})`; s.fillRect(Math.random() * W, Math.random() * 220, 1.5, 1.5); }

    const makeSkyline = (h0: number, h1: number, color: string, win: string, density: number) => {
      const c = document.createElement('canvas');
      const cw = 1200;
      const x = setupCanvas(c, cw, H);
      let bx = 0;
      while (bx < cw) {
        const bw = 50 + Math.random() * 90, bh = h0 + Math.random() * (h1 - h0);
        x.fillStyle = color; x.fillRect(bx, H - bh, bw, bh);
        if (Math.random() < 0.3) { x.fillRect(bx + bw / 2 - 2, H - bh - 30, 4, 30); }
        x.fillStyle = win;
        for (let wy = H - bh + 12; wy < H - 10; wy += 16) for (let wx = bx + 8; wx < bx + bw - 10; wx += 14) if (Math.random() < density) x.fillRect(wx, wy, 6, 8);
        bx += bw + 4;
      }
      return { c, cw };
    };
    const far = makeSkyline(160, 300, '#2a1240', 'rgba(255,160,200,0.35)', 0.25);
    const mid = makeSkyline(120, 230, '#160a24', 'rgba(77,232,240,0.55)', 0.18);

    const drawRunner = (x: number, yy: number) => {
      ctx.save(); ctx.translate(x, yy);
      const sliding = slideT > 0 && onGround;
      const legA = Math.sin(runT * 1.0) * (onGround ? 0.9 : 0.3);
      ctx.lineCap = 'round';
      if (sliding) {
        ctx.strokeStyle = '#1b2a4a'; ctx.lineWidth = 9;
        ctx.beginPath(); ctx.moveTo(-6, -12); ctx.lineTo(24, -6); ctx.stroke();
        ctx.fillStyle = '#e8ecf8'; roundRect(ctx, -26, -30, 34, 20, 9); ctx.fill();
        ctx.fillStyle = '#ff4f8b'; ctx.beginPath(); ctx.arc(-26, -26, 11, 0, 7); ctx.fill();
        ctx.fillStyle = '#4de8f0'; roundRect(ctx, -34, -30, 10, 5, 2); ctx.fill();
        ctx.restore(); return;
      }
      // back leg / arm
      const leg = (a: number, col: string) => {
        ctx.strokeStyle = col; ctx.lineWidth = 9;
        ctx.beginPath(); ctx.moveTo(0, -30); const kx = Math.sin(a) * 14, ky = -16; ctx.lineTo(kx, ky); ctx.lineTo(kx + Math.sin(a - 0.8) * 12 - 2, 0); ctx.stroke();
      };
      leg(-legA, '#0f1a33'); 
      ctx.strokeStyle = '#c3cbe0'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(2, -54); ctx.lineTo(2 + Math.sin(legA) * 14, -38); ctx.stroke();
      // torso
      const tg = ctx.createLinearGradient(-10, -62, 10, -28); tg.addColorStop(0, '#ffffff'); tg.addColorStop(1, '#b9c2dc');
      ctx.fillStyle = tg; roundRect(ctx, -11, -62, 22, 36, 10); ctx.fill();
      ctx.fillStyle = '#ff4f8b'; ctx.fillRect(-11, -46, 22, 4);
      leg(legA, '#1b2a4a');
      ctx.strokeStyle = '#e8ecf8'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-2, -54); ctx.lineTo(-2 - Math.sin(legA) * 14, -38); ctx.stroke();
      // head
      ctx.fillStyle = '#ff4f8b'; ctx.beginPath(); ctx.arc(2, -72, 12, 0, 7); ctx.fill();
      ctx.fillStyle = '#4de8f0'; roundRect(ctx, 2, -76, 13, 6, 3); ctx.fill();
      // scarf
      ctx.strokeStyle = '#ffd447'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-6, -62);
      ctx.quadraticCurveTo(-22, -64 + Math.sin(time * 18) * 4, -32, -58 + Math.sin(time * 14) * 6); ctx.stroke();
      ctx.restore();
    };

    const render = () => {
      ctx.save();
      if (shake > 0.5) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      ctx.drawImage(sky, 0, 0, W, H);
      for (const [layer, off, yoff] of [[far, farX, -60], [mid, midX, -20]] as const) {
        const o = off % layer.cw;
        ctx.drawImage(layer.c, -o, yoff, layer.cw, H); ctx.drawImage(layer.c, layer.cw - o, yoff, layer.cw, H);
      }
      // street glow far below the rooftops
      const ab = ctx.createLinearGradient(0, GROUND - 20, 0, H); ab.addColorStop(0, 'rgba(12,6,20,0)'); ab.addColorStop(1, '#0c0614');
      ctx.fillStyle = ab; ctx.fillRect(0, GROUND - 20, W, H - GROUND + 20);
      // rooftops
      for (const sg2 of segs) {
        if (sg2.x > W || sg2.x + sg2.w < 0) continue;
        const rg = ctx.createLinearGradient(0, sg2.h, 0, H); rg.addColorStop(0, '#2a1a3e'); rg.addColorStop(1, '#0c0614');
        ctx.fillStyle = rg; ctx.fillRect(sg2.x, sg2.h, sg2.w, H - sg2.h);
        ctx.fillStyle = '#ff4f8b'; ctx.fillRect(sg2.x, sg2.h, sg2.w, 3);
        ctx.fillStyle = 'rgba(255,79,139,0.15)'; ctx.fillRect(sg2.x, sg2.h + 3, sg2.w, 8);
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        for (let vx = sg2.x + 30; vx < sg2.x + sg2.w - 40; vx += 120) { ctx.fillRect(vx, sg2.h + 30, 40, 24); }
      }
      // coins
      for (const c of coins) {
        if (c.got) continue;
        const sx = Math.abs(Math.cos(time * 4 + c.x * 0.01));
        ctx.fillStyle = '#ffd447'; ctx.beginPath(); ctx.ellipse(c.x, c.y, 10 * sx + 1, 10, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff6c4'; ctx.beginPath(); ctx.ellipse(c.x - 2 * sx, c.y - 2, 3 * sx, 4, 0, 0, 7); ctx.fill();
      }
      // obstacles
      for (const o of obs) {
        if (o.kind === 'crate') {
          ctx.fillStyle = '#3a2a5a'; roundRect(ctx, o.x, o.y, o.w, o.h, 4); ctx.fill();
          ctx.strokeStyle = '#4de8f0'; ctx.lineWidth = 2; roundRect(ctx, o.x + 1, o.y + 1, o.w - 2, o.h - 2, 4); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(o.x + 6, o.y + 6); ctx.lineTo(o.x + o.w - 6, o.y + o.h - 6); ctx.moveTo(o.x + o.w - 6, o.y + 6); ctx.lineTo(o.x + 6, o.y + o.h - 6); ctx.stroke();
        } else if (o.kind === 'wall') {
          const wg = ctx.createLinearGradient(o.x, 0, o.x + o.w, 0); wg.addColorStop(0, '#5a1a40'); wg.addColorStop(1, '#2a0a20');
          ctx.fillStyle = wg; ctx.fillRect(o.x, o.y, o.w, o.h);
          ctx.fillStyle = '#ffd447';
          for (let k = 0; k < o.h; k += 18) { ctx.beginPath(); ctx.moveTo(o.x, o.y + k); ctx.lineTo(o.x + o.w, o.y + k + 9); ctx.lineTo(o.x + o.w, o.y + k + 14); ctx.lineTo(o.x, o.y + k + 5); ctx.fill(); }
        } else {
          const by = o.y + Math.sin(time * 6 + o.x * 0.02) * 4;
          ctx.fillStyle = '#1b1030'; roundRect(ctx, o.x, by, o.w, o.h, 10); ctx.fill();
          ctx.fillStyle = '#ff3b5c'; ctx.beginPath(); ctx.arc(o.x + 14, by + o.h / 2, 5, 0, 7); ctx.fill();
          ctx.fillStyle = 'rgba(255,59,92,0.25)'; ctx.beginPath(); ctx.moveTo(o.x + 14, by + o.h / 2); ctx.lineTo(o.x - 40, by + o.h + 30); ctx.lineTo(o.x - 10, by + o.h + 40); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(200,210,255,0.8)'; ctx.lineWidth = 2;
          const sp = Math.sin(time * 50) * 10;
          ctx.beginPath(); ctx.moveTo(o.x + 4 - sp, by - 4); ctx.lineTo(o.x + 20 + sp, by - 4); ctx.moveTo(o.x + 30 - sp, by - 4); ctx.lineTo(o.x + 46 + sp, by - 4); ctx.stroke();
        }
      }
      if (!dead) drawRunner(PX, y);
      drawParticles(ctx, parts);
      // HUD
      ctx.fillStyle = '#fff'; ctx.font = '700 26px Unbounded Variable, sans-serif'; ctx.fillText(String(score), 28, 48);
      ctx.font = '600 14px Onest Variable, sans-serif'; ctx.fillStyle = 'rgba(255,230,240,0.8)';
      ctx.fillText(`${Math.floor(dist / 10)} m   ●  ${coinCount}`, 28, 72);
      ctx.restore();
    };

    const stop = startLoop(update, render, 120);
    return () => { stop(); if (kd) window.removeEventListener('keydown', kd); swipeOff?.(); if (pd) canvas.removeEventListener('pointerdown', pd); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, demo]);

  return <canvas ref={ref} className="game-canvas" style={{ aspectRatio: `${W}/${H}`, touchAction: 'none' }} />;
}
