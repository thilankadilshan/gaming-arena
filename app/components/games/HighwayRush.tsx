'use client';
import { useEffect, useRef } from 'react';
import { GameProps, setupCanvas, startLoop, useLatest, Particle, burst, stepParticles, drawParticles, roundRect, pointerPos } from '@/lib/games/engine';
import { sfx, tone } from '@/lib/games/sfx';

const W = 450, H = 750, LANES = 4, ROAD_L = 55, ROAD_W = 340, LANE_W = ROAD_W / LANES;
const PY = 600, CAR_W = 44, CAR_H = 86;
const laneX = (l: number) => ROAD_L + LANE_W * (l + 0.5);

type Traffic = { x: number; y: number; lane: number; w: number; h: number; speed: number; kind: 'sedan' | 'van' | 'truck' | 'taxi'; color: string; passed: boolean; shift: number };
type Pick = { x: number; y: number; kind: 'coin' | 'nitro' };
const CAR_COLORS = ['#e8eef7', '#2b2f3a', '#c0392b', '#2f6fd6', '#1f8a5b', '#8e44ad', '#d4d9e1', '#7a1f2b'];

// pre-render a top-down car into an offscreen canvas
function makeCar(color: string, kind: Traffic['kind'] | 'player', w: number, h: number) {
  const c = document.createElement('canvas');
  const pad = 10;
  const ctx = setupCanvas(c, w + pad * 2, h + pad * 2);
  ctx.translate(pad, pad);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, 3, 6, w, h, 10); ctx.fill();
  // tyres
  ctx.fillStyle = '#0d0d10';
  const ty = kind === 'truck' ? [h * 0.12, h * 0.55, h * 0.8] : [h * 0.16, h * 0.7];
  for (const y of ty) { roundRect(ctx, -3, y, 7, h * 0.15, 2); ctx.fill(); roundRect(ctx, w - 4, y, 7, h * 0.15, 2); ctx.fill(); }
  // body
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, shade(color, -45)); g.addColorStop(0.25, color); g.addColorStop(0.55, shade(color, 35)); g.addColorStop(1, shade(color, -50));
  ctx.fillStyle = g;
  if (kind === 'truck') {
    roundRect(ctx, 0, 0, w, h * 0.26, 8); ctx.fill();
    ctx.fillStyle = '#c9ccd3'; roundRect(ctx, 1, h * 0.28, w - 2, h * 0.72, 4); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 1;
    for (let y = h * 0.34; y < h; y += 10) { ctx.beginPath(); ctx.moveTo(4, y); ctx.lineTo(w - 4, y); ctx.stroke(); }
    ctx.fillStyle = 'rgba(20,30,45,0.85)'; roundRect(ctx, 5, h * 0.05, w - 10, h * 0.09, 3); ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(w * 0.18, 0); ctx.quadraticCurveTo(w * 0.5, -4, w * 0.82, 0);
    ctx.quadraticCurveTo(w, h * 0.06, w, h * 0.22); ctx.lineTo(w, h * 0.86);
    ctx.quadraticCurveTo(w, h, w * 0.8, h); ctx.lineTo(w * 0.2, h);
    ctx.quadraticCurveTo(0, h, 0, h * 0.86); ctx.lineTo(0, h * 0.22);
    ctx.quadraticCurveTo(0, h * 0.06, w * 0.18, 0);
    ctx.fill();
    // windscreen / roof / rear window
    const glass = ctx.createLinearGradient(0, h * 0.2, 0, h * 0.4);
    glass.addColorStop(0, '#9fd8ff'); glass.addColorStop(1, '#1c2b44');
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.moveTo(w * 0.16, h * 0.36); ctx.lineTo(w * 0.84, h * 0.36); ctx.lineTo(w * 0.76, h * 0.22); ctx.lineTo(w * 0.24, h * 0.22); ctx.closePath(); ctx.fill();
    ctx.fillStyle = kind === 'van' ? shade(color, 20) : shade(color, -10);
    roundRect(ctx, w * 0.17, h * 0.37, w * 0.66, kind === 'van' ? h * 0.48 : h * 0.3, 5); ctx.fill();
    ctx.fillStyle = '#16233a';
    ctx.beginPath(); ctx.moveTo(w * 0.2, kind === 'van' ? h * 0.86 : h * 0.68); ctx.lineTo(w * 0.8, kind === 'van' ? h * 0.86 : h * 0.68); ctx.lineTo(w * 0.74, kind === 'van' ? h * 0.92 : h * 0.79); ctx.lineTo(w * 0.26, kind === 'van' ? h * 0.92 : h * 0.79); ctx.closePath(); ctx.fill();
    if (kind === 'taxi') { ctx.fillStyle = '#222'; roundRect(ctx, w * 0.32, h * 0.47, w * 0.36, 7, 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = 'bold 5px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('TAXI', w / 2, h * 0.47 + 5.5); }
    if (kind === 'player') {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillRect(w * 0.42, 2, w * 0.06, h * 0.2); ctx.fillRect(w * 0.52, 2, w * 0.06, h * 0.2);
      ctx.fillRect(w * 0.42, h * 0.7, w * 0.06, h * 0.28); ctx.fillRect(w * 0.52, h * 0.7, w * 0.06, h * 0.28);
      ctx.fillStyle = '#111'; roundRect(ctx, w * 0.06, h * 0.9, w * 0.88, h * 0.07, 2); ctx.fill(); // spoiler
    }
    // mirrors
    ctx.fillStyle = shade(color, -30); ctx.fillRect(-3, h * 0.3, 4, 6); ctx.fillRect(w - 1, h * 0.3, 4, 6);
  }
  // lights
  ctx.fillStyle = '#fff6d0'; roundRect(ctx, w * 0.1, 1, w * 0.18, 4, 2); ctx.fill(); roundRect(ctx, w * 0.72, 1, w * 0.18, 4, 2); ctx.fill();
  ctx.fillStyle = '#ff3040'; roundRect(ctx, w * 0.08, h - 4, w * 0.2, 3.5, 1.5); ctx.fill(); roundRect(ctx, w * 0.72, h - 4, w * 0.2, 3.5, 1.5); ctx.fill();
  return { c, pad };
}

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

export default function HighwayRush({ demo, status, runId, onScore, onGameOver }: GameProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const statusRef = useLatest(status);
  const cbs = useLatest({ onScore, onGameOver });

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = setupCanvas(canvas, W, H);
    const playerSprite = makeCar('#ff3b5c', 'player', CAR_W, CAR_H);
    const spriteCache = new Map<string, { c: HTMLCanvasElement; pad: number }>();
    const sprite = (t: Traffic) => {
      const k = `${t.kind}${t.color}`;
      if (!spriteCache.has(k)) spriteCache.set(k, makeCar(t.color, t.kind, t.w, t.h));
      return spriteCache.get(k)!;
    };

    let px = laneX(1), vx = 0, targetX = px, speed = 0, baseSpeed = 340, nitro = 100, boosting = false;
    let traffic: Traffic[] = [], picks: Pick[] = [];
    let dist = 0, coins = 0, nears = 0, score = 0, lastScore = -1, roadOff = 0, sideOff = 0, spawnT = 0, pickT = 2, time = 0;
    let shake = 0, flash = 0, msg = '', msgT = 0, crashed = false, crashT = 0, reported = false;
    let aiLane = 1, aiT = 0;
    const keys: Record<string, boolean> = {};
    let pointer: number | null = null, touchBoost = false;
    const parts: Particle[] = [];
    const skids: { x: number; y: number; a: number }[] = [];

    const reset = () => {
      px = targetX = laneX(1); vx = 0; speed = 0; baseSpeed = 340; nitro = 100;
      traffic = []; picks = []; dist = 0; coins = 0; nears = 0; score = 0; lastScore = -1; spawnT = 0.6; pickT = 2;
      crashed = false; crashT = 0; reported = false; parts.length = 0; skids.length = 0; aiLane = 1;
      cbs.current.onScore?.(0);
    };
    reset();

    const handlers: [string, EventListener, EventTarget][] = [];
    if (!demo) {
      const kd = (e: KeyboardEvent) => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault(); keys[e.code] = true; };
      const ku = (e: KeyboardEvent) => { keys[e.code] = false; };
      const pd = (e: PointerEvent) => { const q = pointerPos(canvas, e, W, H); if (q.y < H * 0.4) touchBoost = true; else pointer = q.x; canvas.setPointerCapture(e.pointerId); };
      const pm = (e: PointerEvent) => { if (pointer !== null) pointer = pointerPos(canvas, e, W, H).x; };
      const pu = () => { pointer = null; touchBoost = false; };
      const tm = (e: TouchEvent) => e.preventDefault();
      handlers.push(['keydown', kd as EventListener, window], ['keyup', ku as EventListener, window], ['pointerdown', pd as EventListener, canvas], ['pointermove', pm as EventListener, canvas], ['pointerup', pu as EventListener, canvas], ['pointercancel', pu as EventListener, canvas], ['touchmove', tm as EventListener, canvas]);
      handlers.forEach(([n, f, t]) => t.addEventListener(n, f, n === 'touchmove' ? { passive: false } : undefined));
    }

    const spawnTraffic = () => {
      // keep at least one lane open in every row
      const busy = new Set(traffic.filter((t) => t.y < 140).map((t) => t.lane));
      const free = [0, 1, 2, 3].filter((l) => !busy.has(l));
      if (free.length <= 1) return;
      const lane = free[Math.floor(Math.random() * free.length)];
      const r = Math.random();
      const kind: Traffic['kind'] = r < 0.15 ? 'truck' : r < 0.32 ? 'van' : r < 0.42 ? 'taxi' : 'sedan';
      const h = kind === 'truck' ? 150 : kind === 'van' ? 96 : 84;
      const w = kind === 'truck' ? 50 : kind === 'van' ? 46 : 42;
      const color = kind === 'taxi' ? '#f5c518' : kind === 'truck' ? ['#2f6fd6', '#c0392b', '#1f8a5b', '#444a55'][Math.floor(Math.random() * 4)] : CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)];
      traffic.push({ x: laneX(lane), y: -h - 20, lane, w, h, speed: (kind === 'truck' ? 150 : 190) + Math.random() * 70, kind, color, passed: false, shift: 0 });
    };

    const crash = () => {
      crashed = true; crashT = 0; shake = 22; flash = 1;
      burst(parts, px, PY, '#ffd08a', 40, 320, 5); burst(parts, px, PY, '#ff5a3d', 40, 260, 6); burst(parts, px, PY, '#555', 30, 160, 8);
      if (!demo) sfx.explode();
    };

    const update = (dt: number) => {
      time += dt; shake *= 0.9; flash = Math.max(0, flash - dt * 2); msgT -= dt; stepParticles(parts, dt);
      const playing = demo || statusRef.current === 'playing';
      if (!playing) return;
      if (crashed) {
        crashT += dt; speed *= 0.95;
        if (crashT > 1.3) { if (demo) reset(); else if (!reported) { reported = true; cbs.current.onGameOver?.(score, { coins, nearMisses: nears }); } }
        return;
      }
      // controls
      let steer = 0, brake = false;
      boosting = false;
      if (demo) {
        aiT -= dt;
        if (aiT <= 0) {
          aiT = 0.15;
          const clearAhead = (l: number) => {
            let d = 900;
            for (const t of traffic) if (t.lane === l && t.y < PY + 40) d = Math.min(d, PY - (t.y + t.h));
            for (const t of traffic) if (Math.abs(t.x - laneX(l)) < 40 && t.y + t.h > PY - 40 && t.y < PY + CAR_H) d = -1;
            return d;
          };
          const cur = clearAhead(aiLane);
          if (cur < 260) {
            let best = aiLane, bd = cur;
            for (const l of [aiLane - 1, aiLane + 1]) if (l >= 0 && l < LANES) { const d = clearAhead(l); if (d > bd + 40) { bd = d; best = l; } }
            aiLane = best;
          }
        }
        targetX = laneX(aiLane);
        boosting = nitro > 50 && Math.sin(time * 0.7) > 0.6;
      } else {
        if (keys.ArrowLeft || keys.KeyA) steer -= 1;
        if (keys.ArrowRight || keys.KeyD) steer += 1;
        if (keys.ArrowUp || keys.KeyW || keys.Space || touchBoost) boosting = nitro > 0;
        if (keys.ArrowDown || keys.KeyS) brake = true;
        if (pointer !== null) targetX = pointer; else if (steer) targetX = px + steer * 60;
      }
      targetX = Math.max(ROAD_L + CAR_W / 2 + 4, Math.min(ROAD_L + ROAD_W - CAR_W / 2 - 4, targetX));
      const desiredV = Math.max(-520, Math.min(520, (targetX - px) * 9));
      vx += (desiredV - vx) * Math.min(1, dt * 10);
      px += vx * dt;
      if (Math.abs(vx) > 330 && speed > 300 && Math.random() < 0.5) skids.push({ x: px, y: PY + CAR_H * 0.35, a: 0.5 });

      baseSpeed = Math.min(820, baseSpeed + dt * 7);
      if (boosting) nitro = Math.max(0, nitro - dt * 34);
      else nitro = Math.min(100, nitro + dt * 3);
      const target = brake ? baseSpeed * 0.55 : boosting ? baseSpeed * 1.55 : baseSpeed;
      speed += (target - speed) * Math.min(1, dt * (boosting ? 2.5 : 1.6));
      if (boosting && Math.random() < 0.7) {
        for (const sx of [-10, 10]) parts.push({ x: px + sx, y: PY + CAR_H / 2 + 2, vx: (Math.random() - 0.5) * 30, vy: 120 + Math.random() * 120, life: 0.25, max: 0.25, size: 6, color: Math.random() < 0.5 ? '#4de8f0' : '#9ff6ff' });
        if (!demo && Math.random() < 0.08) tone(90 + Math.random() * 40, 0.12, 'sawtooth', 0.05);
      }

      dist += speed * dt;
      roadOff = (roadOff + speed * dt) % 60;
      sideOff = (sideOff + speed * dt) % 160;
      for (const s of skids) { s.y += speed * dt; s.a -= dt * 0.25; }
      while (skids.length && (skids[0].y > H + 10 || skids[0].a <= 0)) skids.shift();

      spawnT -= dt;
      if (spawnT <= 0) { spawnTraffic(); spawnT = Math.max(0.32, 0.95 - dist / 60000) * (0.7 + Math.random() * 0.6); }
      pickT -= dt;
      if (pickT <= 0) {
        pickT = 1.4 + Math.random() * 1.8;
        const l = Math.floor(Math.random() * LANES);
        if (Math.random() < 0.22) picks.push({ x: laneX(l), y: -40, kind: 'nitro' });
        else for (let k = 0; k < 4; k++) picks.push({ x: laneX(l), y: -40 - k * 46, kind: 'coin' });
      }

      for (let i = traffic.length - 1; i >= 0; i--) {
        const t = traffic[i];
        t.y += (speed - t.speed) * dt;
        // occasional lane change
        if (t.shift === 0 && t.y > 40 && t.y < 260 && Math.random() < 0.0015 * Math.min(4, dist / 8000)) {
          const nl = t.lane + (Math.random() < 0.5 ? -1 : 1);
          if (nl >= 0 && nl < LANES && !traffic.some((o) => o !== t && o.lane === nl && Math.abs(o.y - t.y) < 200)) { t.lane = nl; t.shift = 1; }
        }
        t.x += (laneX(t.lane) - t.x) * Math.min(1, dt * 2.5);
        if (Math.abs(laneX(t.lane) - t.x) < 1) t.shift = 0;
        // collision (slightly forgiving boxes)
        if (Math.abs(t.x - px) < (t.w + CAR_W) / 2 - 6 && t.y < PY + CAR_H / 2 - 8 && t.y + t.h > PY - CAR_H / 2 + 8) { crash(); return; }
        if (!t.passed && t.y > PY + CAR_H / 2) {
          t.passed = true;
          const gap = Math.abs(t.x - px) - (t.w + CAR_W) / 2;
          if (gap < 14) { nears++; msg = 'Near miss +50'; msgT = 0.9; if (!demo) sfx.pickup(); nitro = Math.min(100, nitro + 8); }
        }
        if (t.y > H + 40) traffic.splice(i, 1);
      }
      for (let i = picks.length - 1; i >= 0; i--) {
        const p = picks[i];
        p.y += speed * dt;
        if (Math.abs(p.x - px) < 34 && Math.abs(p.y - PY) < 56) {
          picks.splice(i, 1);
          if (p.kind === 'coin') { coins++; burst(parts, p.x, p.y, '#ffd447', 8, 120, 3); if (!demo) sfx.coin(); }
          else { nitro = 100; msg = 'Nitro full'; msgT = 0.9; burst(parts, p.x, p.y, '#4de8f0', 18, 180, 4); if (!demo) sfx.powerup(); }
        } else if (p.y > H + 30) picks.splice(i, 1);
      }
      score = Math.floor(dist / 20) + coins * 25 + nears * 50;
      if (score !== lastScore) { lastScore = score; cbs.current.onScore?.(score); }
    };

    // static roadside layer, scrolled
    const side = document.createElement('canvas');
    const sc = setupCanvas(side, W, 160);
    sc.fillStyle = '#1d3a24'; sc.fillRect(0, 0, W, 160);
    for (let i = 0; i < 160; i++) { sc.fillStyle = `rgba(${40 + Math.random() * 30},${80 + Math.random() * 40},${40 + Math.random() * 20},0.5)`; sc.fillRect(Math.random() * W, Math.random() * 160, 2, 2); }
    // trees
    for (const [x, y] of [[22, 30], [18, 110], [W - 22, 70], [W - 18, 140]] as [number, number][]) {
      sc.fillStyle = 'rgba(0,0,0,0.3)'; sc.beginPath(); sc.arc(x + 4, y + 6, 17, 0, 7); sc.fill();
      const tg = sc.createRadialGradient(x - 5, y - 5, 2, x, y, 18); tg.addColorStop(0, '#5fb35a'); tg.addColorStop(1, '#1f5a25');
      sc.fillStyle = tg; sc.beginPath(); sc.arc(x, y, 17, 0, 7); sc.fill();
    }

    const render = () => {
      ctx.save();
      if (shake > 0.5) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      // roadside
      for (let y = -160 + sideOff; y < H; y += 160) ctx.drawImage(side, 0, y, W, 160);
      // road
      const rg = ctx.createLinearGradient(ROAD_L, 0, ROAD_L + ROAD_W, 0);
      rg.addColorStop(0, '#2a2c33'); rg.addColorStop(0.5, '#33363e'); rg.addColorStop(1, '#2a2c33');
      ctx.fillStyle = rg; ctx.fillRect(ROAD_L, 0, ROAD_W, H);
      // kerbs
      const ko = (roadOff * 2) % 40;
      for (let y = -40 + ko, i = 0; y < H; y += 20, i++) {
        ctx.fillStyle = i % 2 ? '#e8e8e8' : '#d63031';
        ctx.fillRect(ROAD_L - 8, y, 8, 20); ctx.fillRect(ROAD_L + ROAD_W, y, 8, 20);
      }
      ctx.fillStyle = '#f2f2f2'; ctx.fillRect(ROAD_L + 4, 0, 3, H); ctx.fillRect(ROAD_L + ROAD_W - 7, 0, 3, H);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let l = 1; l < LANES; l++) for (let y = -60 + roadOff; y < H; y += 60) ctx.fillRect(ROAD_L + LANE_W * l - 2, y, 4, 30);
      // skids
      ctx.fillStyle = '#111';
      for (const s of skids) { ctx.globalAlpha = Math.max(0, s.a); ctx.fillRect(s.x - 14, s.y, 5, 8); ctx.fillRect(s.x + 9, s.y, 5, 8); }
      ctx.globalAlpha = 1;
      // pickups
      for (const p of picks) {
        if (p.kind === 'coin') {
          const sx = Math.abs(Math.cos(time * 5 + p.y * 0.02));
          ctx.fillStyle = '#b8860b'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, 11 * sx + 1, 11, 0, 0, 7); ctx.fill();
          ctx.fillStyle = '#ffd447'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 11 * sx + 1, 11, 0, 0, 7); ctx.fill();
        } else {
          ctx.save(); ctx.translate(p.x, p.y);
          ctx.fillStyle = '#0e6f78'; roundRect(ctx, -11, -17, 22, 34, 6); ctx.fill();
          ctx.fillStyle = '#4de8f0'; roundRect(ctx, -8, -13, 16, 26, 4); ctx.fill();
          ctx.fillStyle = '#063035'; ctx.font = '800 11px Unbounded Variable, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('N', 0, 5);
          ctx.restore();
        }
      }
      // traffic
      for (const t of traffic) {
        const s = sprite(t);
        ctx.save(); ctx.translate(t.x, t.y + t.h / 2);
        if (t.shift) ctx.rotate((laneX(t.lane) - t.x) * 0.004);
        ctx.drawImage(s.c, -t.w / 2 - s.pad, -t.h / 2 - s.pad, t.w + s.pad * 2, t.h + s.pad * 2);
        ctx.restore();
      }
      // player
      if (!crashed || Math.floor(crashT * 10) % 2 === 0) {
        if (boosting && !crashed) {
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          const fg = ctx.createLinearGradient(0, PY + CAR_H / 2, 0, PY + CAR_H / 2 + 50);
          fg.addColorStop(0, 'rgba(160,250,255,0.9)'); fg.addColorStop(1, 'rgba(77,232,240,0)');
          ctx.fillStyle = fg;
          for (const sx of [-10, 10]) { ctx.beginPath(); ctx.moveTo(px + sx - 5, PY + CAR_H / 2 - 2); ctx.lineTo(px + sx + 5, PY + CAR_H / 2 - 2); ctx.lineTo(px + sx, PY + CAR_H / 2 + 36 + Math.random() * 14); ctx.closePath(); ctx.fill(); }
          ctx.restore();
        }
        ctx.save(); ctx.translate(px, PY);
        ctx.rotate(crashed ? crashT * 4 : vx * 0.0006);
        ctx.drawImage(playerSprite.c, -CAR_W / 2 - playerSprite.pad, -CAR_H / 2 - playerSprite.pad, CAR_W + playerSprite.pad * 2, CAR_H + playerSprite.pad * 2);
        ctx.restore();
        // headlight beams
        if (!crashed) {
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          const hb = ctx.createLinearGradient(0, PY - CAR_H / 2, 0, PY - CAR_H / 2 - 130);
          hb.addColorStop(0, 'rgba(255,245,200,0.22)'); hb.addColorStop(1, 'rgba(255,245,200,0)');
          ctx.fillStyle = hb;
          ctx.beginPath(); ctx.moveTo(px - 16, PY - CAR_H / 2); ctx.lineTo(px + 16, PY - CAR_H / 2); ctx.lineTo(px + 46, PY - CAR_H / 2 - 130); ctx.lineTo(px - 46, PY - CAR_H / 2 - 130); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }
      drawParticles(ctx, parts);
      // speed lines when boosting
      if (boosting && !crashed) {
        ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2;
        for (let i = 0; i < 6; i++) { const x = Math.random() * W, y = Math.random() * H; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 60); ctx.stroke(); }
      }
      // HUD
      ctx.fillStyle = 'rgba(8,10,16,0.55)'; roundRect(ctx, 12, 12, 150, 64, 14); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '700 24px Unbounded Variable, sans-serif'; ctx.fillText(String(score), 26, 44);
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = '600 12px Onest Variable, sans-serif';
      ctx.fillText(`${Math.round(speed * 0.32)} km/h   ● ${coins}`, 26, 64);
      // nitro gauge
      ctx.fillStyle = 'rgba(8,10,16,0.55)'; roundRect(ctx, W - 132, 12, 120, 40, 14); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = '600 11px Onest Variable, sans-serif'; ctx.fillText('Nitro', W - 120, 28);
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; roundRect(ctx, W - 120, 34, 96, 8, 4); ctx.fill();
      ctx.fillStyle = nitro > 25 ? '#4de8f0' : '#ff5a6e'; roundRect(ctx, W - 120, 34, 96 * (nitro / 100), 8, 4); ctx.fill();
      if (msgT > 0) {
        ctx.globalAlpha = Math.min(1, msgT * 2); ctx.textAlign = 'center'; ctx.fillStyle = '#ffd447';
        ctx.font = '700 22px Unbounded Variable, sans-serif'; ctx.fillText(msg, W / 2, 200); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
      }
      if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash * 0.6})`; ctx.fillRect(0, 0, W, H); }
      ctx.restore();
    };

    const stop = startLoop(update, render, 120);
    return () => { stop(); handlers.forEach(([n, f, t]) => t.removeEventListener(n, f)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, demo]);

  return <canvas ref={ref} className="game-canvas" style={{ aspectRatio: `${W}/${H}`, touchAction: 'none' }} />;
}
