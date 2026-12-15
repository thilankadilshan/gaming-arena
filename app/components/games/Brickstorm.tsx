'use client';
import { useEffect, useRef } from 'react';
import { GameProps, setupCanvas, startLoop, useLatest, Particle, burst, stepParticles, drawParticles, roundRect, pointerPos } from '@/lib/games/engine';
import { sfx } from '@/lib/games/sfx';

const W = 600, H = 800, COLS = 10, BW = 54, BH = 22, GAP = 4, OX = (W - (COLS * (BW + GAP) - GAP)) / 2, OY = 110;
const PY = 730, PH = 16;
const TIER = ['#ff5a6e', '#ff9c3f', '#ffd447', '#54e38a', '#4fb4ff', '#b57bff'];
const LEVELS = [
  ['..........', '1111111111', '2222222222', '3333333333', '4444444444', '5555555555', '..........'],
  ['....AA....', '...1111...', '..222222..', '.33333333.', '4444444444', '.55555555.', '..666666..', '...1111...'],
  ['A1A1A1A1A1', '2.2.2.2.2.', '.3.3.3.3.3', '4.4.4.4.4.', '.5.5.5.5.5', '6666666666'],
  ['11......11', '122....221', '1233..3321', '1234AA4321', '1234AA4321', '1233..3321', '122....221', '11......11'],
  ['AAAAAAAAAA', 'A55555555A', 'A54444445A', 'A54333345A', 'A54333345A', 'A54444445A', 'A55555555A', 'AAAAAAAAAA'],
];
type Brick = { x: number; y: number; hp: number; max: number; color: string; flash: number; pts: number };
type Ball = { x: number; y: number; vx: number; vy: number; stuck: boolean; trail: { x: number; y: number }[] };
type Cap = { x: number; y: number; kind: 'W' | 'M' | 'L' | 'S' | '+' };
const CAP_COLORS: Record<Cap['kind'], string> = { W: '#4fb4ff', M: '#ff5a6e', L: '#ff9c3f', S: '#54e38a', '+': '#ffd447' };

export default function Brickstorm({ demo, status, runId, onScore, onGameOver }: GameProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const statusRef = useLatest(status);
  const cbs = useLatest({ onScore, onGameOver });

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = setupCanvas(canvas, W, H);
    let bricks: Brick[] = [], balls: Ball[] = [], caps: Cap[] = [], bolts: { x: number; y: number }[] = [];
    let px = W / 2, pw = 110, targetX = W / 2, keys = { l: false, r: false };
    let lives = 3, score = 0, level = 0, speed = 430;
    let wideT = 0, laserT = 0, slowT = 0, fireCd = 0, time = 0, shake = 0, msgT = 0, msg = '';
    let over = false, overT = 0, reported = false;
    const parts: Particle[] = [];

    const loadLevel = (n: number) => {
      bricks = [];
      const L = LEVELS[n % LEVELS.length];
      L.forEach((row, r) => row.split('').forEach((ch, c) => {
        if (ch === '.') return;
        const armored = ch === 'A';
        const color = armored ? '#c9d2e3' : TIER[(parseInt(ch) - 1) % TIER.length];
        const hp = armored ? 3 : 1;
        bricks.push({ x: OX + c * (BW + GAP), y: OY + r * (BH + GAP), hp, max: hp, color, flash: 0, pts: armored ? 150 : 50 + (6 - parseInt(ch)) * 10 });
      }));
      speed = 430 + Math.min(n, 10) * 25;
      caps = []; bolts = [];
      newBall();
      msg = `Level ${n + 1}`; msgT = 1.6;
    };
    const newBall = () => { balls = [{ x: px, y: PY - 10, vx: 0, vy: 0, stuck: true, trail: [] }]; };
    const launch = () => balls.forEach((b) => { if (b.stuck) { b.stuck = false; const a = -Math.PI / 2 + (Math.random() - 0.5) * 0.6; b.vx = Math.cos(a) * speed; b.vy = Math.sin(a) * speed; } });
    const reset = () => {
      lives = 3; score = 0; level = 0; over = false; overT = 0; reported = false;
      wideT = laserT = slowT = 0; parts.length = 0; px = targetX = W / 2;
      loadLevel(0);
      cbs.current.onScore?.(0);
    };
    reset();

    const fire = () => {
      if (laserT > 0 && fireCd <= 0) { bolts.push({ x: px - pw / 2 + 10, y: PY }, { x: px + pw / 2 - 10, y: PY }); fireCd = 0.25; if (!demo) sfx.shoot(); }
    };
    const action = () => { if (statusRef.current !== 'playing' && !demo) return; launch(); fire(); };

    const handlers: [string, EventListener, EventTarget][] = [];
    if (!demo) {
      const kd = (e: KeyboardEvent) => {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') { keys.l = true; e.preventDefault(); }
        if (e.code === 'ArrowRight' || e.code === 'KeyD') { keys.r = true; e.preventDefault(); }
        if (e.code === 'Space') { e.preventDefault(); action(); }
      };
      const ku = (e: KeyboardEvent) => {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.l = false;
        if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.r = false;
      };
      const pm = (e: PointerEvent) => { targetX = pointerPos(canvas, e, W, H).x; };
      const pd = (e: PointerEvent) => { targetX = pointerPos(canvas, e, W, H).x; action(); };
      const tm = (e: TouchEvent) => { e.preventDefault(); targetX = pointerPos(canvas, e.touches[0], W, H).x; };
      handlers.push(['keydown', kd as EventListener, window], ['keyup', ku as EventListener, window], ['pointermove', pm as EventListener, canvas], ['pointerdown', pd as EventListener, canvas], ['touchmove', tm as EventListener, canvas]);
      handlers.forEach(([n, f, t]) => t.addEventListener(n, f, n === 'touchmove' ? { passive: false } : undefined));
    }

    const hitBrick = (br: Brick, i: number, laser = false) => {
      br.hp--; br.flash = 0.12;
      if (br.hp <= 0) {
        bricks.splice(i, 1);
        score += br.pts;
        burst(parts, br.x + BW / 2, br.y + BH / 2, br.color, 16, 220, 4, 400);
        if (!demo) sfx.small();
        if (Math.random() < 0.13) {
          const kinds: Cap['kind'][] = ['W', 'M', 'L', 'S', 'W', 'M', '+'];
          caps.push({ x: br.x + BW / 2, y: br.y + BH / 2, kind: kinds[Math.floor(Math.random() * kinds.length)] });
        }
      } else if (!demo) sfx.hit();
      void laser;
      cbs.current.onScore?.(score);
      if (bricks.length === 0) {
        score += 1000; level++; cbs.current.onScore?.(score);
        if (!demo) sfx.win();
        loadLevel(level);
      }
    };

    const update = (dt: number) => {
      time += dt; shake *= 0.9; stepParticles(parts, dt); msgT -= dt;
      bricks.forEach((b) => (b.flash = Math.max(0, b.flash - dt)));
      const playing = demo || statusRef.current === 'playing';
      if (!playing) return;
      if (over) { overT += dt; if (overT > 1) { if (demo) reset(); else if (!reported) { reported = true; cbs.current.onGameOver?.(score, { level: level + 1 }); } } return; }

      wideT -= dt; laserT -= dt; slowT -= dt; fireCd -= dt;
      const targetW = wideT > 0 ? 170 : 110;
      pw += (targetW - pw) * Math.min(1, dt * 10);
      if (demo) {
        const live = balls.filter((b) => !b.stuck);
        const b = live.sort((a, c) => (c.vy > 0 ? c.y : -1) - (a.vy > 0 ? a.y : -1))[0];
        if (b) targetX = b.x + Math.sin(time * 1.3) * pw * 0.3;
        if (balls.some((x) => x.stuck) && Math.random() < 0.02) launch();
        if (laserT > 0) fire();
      }
      if (keys.l) targetX = Math.max(0, Math.min(px, targetX) - 700 * dt);
      if (keys.r) targetX = Math.min(W, Math.max(px, targetX) + 700 * dt);
      px += (targetX - px) * Math.min(1, dt * (demo ? 12 : 22));
      px = Math.max(pw / 2, Math.min(W - pw / 2, px));

      const sp = slowT > 0 ? 0.65 : 1;
      for (let bi = balls.length - 1; bi >= 0; bi--) {
        const b = balls[bi];
        if (b.stuck) { b.x = px; b.y = PY - 9; continue; }
        b.trail.unshift({ x: b.x, y: b.y }); if (b.trail.length > 10) b.trail.pop();
        b.x += b.vx * dt * sp; b.y += b.vy * dt * sp;
        if (b.x < 7) { b.x = 7; b.vx = Math.abs(b.vx); if (!demo) sfx.bounce(); }
        if (b.x > W - 7) { b.x = W - 7; b.vx = -Math.abs(b.vx); if (!demo) sfx.bounce(); }
        if (b.y < 7) { b.y = 7; b.vy = Math.abs(b.vy); if (!demo) sfx.bounce(); }
        // paddle
        if (b.vy > 0 && b.y + 7 >= PY && b.y + 7 <= PY + PH + 6 && b.x >= px - pw / 2 - 7 && b.x <= px + pw / 2 + 7) {
          const off = Math.max(-1, Math.min(1, (b.x - px) / (pw / 2)));
          const a = -Math.PI / 2 + off * 1.05;
          const s = Math.hypot(b.vx, b.vy);
          b.vx = Math.cos(a) * s; b.vy = Math.sin(a) * s; b.y = PY - 7;
          burst(parts, b.x, PY, '#ffe2b8', 6, 120, 2);
          if (!demo) sfx.bounce();
        }
        // bricks
        for (let i = bricks.length - 1; i >= 0; i--) {
          const br = bricks[i];
          const cx = Math.max(br.x, Math.min(b.x, br.x + BW)), cy = Math.max(br.y, Math.min(b.y, br.y + BH));
          const dx = b.x - cx, dy = b.y - cy;
          if (dx * dx + dy * dy < 49) {
            const ox = Math.min(Math.abs(b.x - br.x), Math.abs(b.x - (br.x + BW)));
            const oy = Math.min(Math.abs(b.y - br.y), Math.abs(b.y - (br.y + BH)));
            if (ox < oy) b.vx = b.x < br.x + BW / 2 ? -Math.abs(b.vx) : Math.abs(b.vx);
            else b.vy = b.y < br.y + BH / 2 ? -Math.abs(b.vy) : Math.abs(b.vy);
            hitBrick(br, i);
            // gently speed up
            b.vx *= 1.004; b.vy *= 1.004;
            break;
          }
        }
        // prevent near-horizontal
        if (Math.abs(b.vy) < 120) b.vy = Math.sign(b.vy || -1) * 120;
        if (b.y > H + 20) balls.splice(bi, 1);
      }
      if (!balls.length) {
        lives--; shake = 12;
        if (!demo) sfx.over();
        if (lives <= 0) { over = true; overT = 0; }
        else { newBall(); wideT = laserT = 0; }
      }
      for (let i = caps.length - 1; i >= 0; i--) {
        const c = caps[i]; c.y += 160 * dt;
        if (c.y > PY - 8 && c.y < PY + PH + 8 && Math.abs(c.x - px) < pw / 2 + 20) {
          caps.splice(i, 1);
          if (!demo) sfx.powerup();
          burst(parts, c.x, c.y, CAP_COLORS[c.kind], 20, 200, 3);
          if (c.kind === 'W') { wideT = 14; msg = 'Wide paddle'; }
          if (c.kind === 'L') { laserT = 10; msg = 'Lasers — press Space'; }
          if (c.kind === 'S') { slowT = 10; msg = 'Slow ball'; }
          if (c.kind === '+') { lives = Math.min(5, lives + 1); msg = 'Extra life'; }
          if (c.kind === 'M') {
            msg = 'Multiball';
            const src = balls.find((b) => !b.stuck) || balls[0];
            if (src) for (const a of [-0.5, 0.5]) {
              const s = Math.max(speed, Math.hypot(src.vx, src.vy));
              const ang = Math.atan2(src.vy || -1, src.vx) + a;
              balls.push({ x: src.x, y: src.y, vx: Math.cos(ang) * s, vy: Math.sin(ang) * s, stuck: false, trail: [] });
            }
          }
          msgT = 1.4;
        } else if (c.y > H + 20) caps.splice(i, 1);
      }
      for (let i = bolts.length - 1; i >= 0; i--) {
        const bo = bolts[i]; bo.y -= 900 * dt;
        let hit = false;
        for (let j = bricks.length - 1; j >= 0; j--) {
          const br = bricks[j];
          if (bo.x > br.x && bo.x < br.x + BW && bo.y > br.y && bo.y < br.y + BH) { hitBrick(br, j, true); hit = true; break; }
        }
        if (hit || bo.y < 0) bolts.splice(i, 1);
      }
    };

    const bgc = document.createElement('canvas');
    const b = setupCanvas(bgc, W, H);
    const g = b.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#2a1408'); g.addColorStop(0.6, '#150b06'); g.addColorStop(1, '#0c0604');
    b.fillStyle = g; b.fillRect(0, 0, W, H);
    b.strokeStyle = 'rgba(255,138,61,0.06)'; b.lineWidth = 1;
    for (let y = 0; y < H; y += 34) for (let x = (y / 34) % 2 ? 0 : 20; x < W; x += 40) { b.beginPath(); for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; b.lineTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18); } b.closePath(); b.stroke(); }
    const glow = b.createRadialGradient(W / 2, H, 0, W / 2, H, 400); glow.addColorStop(0, 'rgba(255,138,61,0.18)'); glow.addColorStop(1, 'rgba(255,138,61,0)');
    b.fillStyle = glow; b.fillRect(0, 0, W, H);

    const render = () => {
      ctx.save();
      if (shake > 0.5) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      ctx.drawImage(bgc, 0, 0, W, H);
      // HUD
      ctx.fillStyle = 'rgba(255,230,210,0.7)'; ctx.font = '600 14px Onest Variable, sans-serif';
      ctx.fillText(`Level ${level + 1}`, 20, 40);
      for (let i = 0; i < lives; i++) { ctx.fillStyle = '#ff8a3d'; roundRect(ctx, W - 40 - i * 34, 28, 26, 8, 4); ctx.fill(); }
      ctx.fillStyle = '#fff'; ctx.font = '700 26px Unbounded Variable, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(score), W / 2, 50); ctx.textAlign = 'left';
      // bricks
      for (const br of bricks) {
        ctx.fillStyle = 'rgba(0,0,0,0.4)'; roundRect(ctx, br.x + 3, br.y + 4, BW, BH, 5); ctx.fill();
        const gg = ctx.createLinearGradient(0, br.y, 0, br.y + BH);
        const col = br.flash > 0 ? '#ffffff' : br.color;
        gg.addColorStop(0, col); gg.addColorStop(1, br.flash > 0 ? '#fff' : shadeHex(br.color, -60));
        ctx.fillStyle = gg; roundRect(ctx, br.x, br.y, BW, BH, 5); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)'; roundRect(ctx, br.x + 4, br.y + 3, BW - 8, 5, 2.5); ctx.fill();
        if (br.max === 3) {
          ctx.strokeStyle = 'rgba(40,50,70,0.7)'; ctx.lineWidth = 1.5;
          for (let k = 0; k < 3 - br.hp; k++) { ctx.beginPath(); ctx.moveTo(br.x + 12 + k * 14, br.y + 4); ctx.lineTo(br.x + 18 + k * 14, br.y + 12); ctx.lineTo(br.x + 14 + k * 14, br.y + BH - 3); ctx.stroke(); }
          ctx.fillStyle = 'rgba(40,50,70,0.5)'; [6, BW - 6].forEach((dx) => { ctx.beginPath(); ctx.arc(br.x + dx, br.y + BH / 2, 2, 0, 7); ctx.fill(); });
        }
      }
      // capsules
      for (const c of caps) {
        ctx.fillStyle = CAP_COLORS[c.kind]; roundRect(ctx, c.x - 20, c.y - 9, 40, 18, 9); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.4)'; roundRect(ctx, c.x - 16, c.y - 7, 32, 5, 2.5); ctx.fill();
        ctx.fillStyle = '#1a0d05'; ctx.font = '800 12px Unbounded Variable, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(c.kind, c.x, c.y + 5); ctx.textAlign = 'left';
      }
      // bolts
      ctx.fillStyle = '#ffd08a'; for (const bo of bolts) { ctx.fillRect(bo.x - 2, bo.y - 12, 4, 14); }
      // paddle
      ctx.fillStyle = 'rgba(0,0,0,0.4)'; roundRect(ctx, px - pw / 2 + 3, PY + 5, pw, PH, 8); ctx.fill();
      const pg = ctx.createLinearGradient(0, PY, 0, PY + PH); pg.addColorStop(0, '#fff1e0'); pg.addColorStop(0.5, '#ffb070'); pg.addColorStop(1, '#b8531a');
      ctx.fillStyle = pg; roundRect(ctx, px - pw / 2, PY, pw, PH, 8); ctx.fill();
      ctx.fillStyle = laserT > 0 ? '#ff5a6e' : '#5a2a10';
      roundRect(ctx, px - pw / 2 + 4, PY + 4, 12, PH - 8, 3); ctx.fill(); roundRect(ctx, px + pw / 2 - 16, PY + 4, 12, PH - 8, 3); ctx.fill();
      // balls
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const bl of balls) {
        bl.trail.forEach((t, i) => { ctx.globalAlpha = (1 - i / bl.trail.length) * 0.4; ctx.fillStyle = slowT > 0 ? '#54e38a' : '#ff9c3f'; ctx.beginPath(); ctx.arc(t.x, t.y, 7 - i * 0.5, 0, 7); ctx.fill(); });
      }
      ctx.restore();
      for (const bl of balls) {
        const bg2 = ctx.createRadialGradient(bl.x - 2, bl.y - 2, 1, bl.x, bl.y, 8); bg2.addColorStop(0, '#ffffff'); bg2.addColorStop(1, '#ffc48a');
        ctx.fillStyle = bg2; ctx.beginPath(); ctx.arc(bl.x, bl.y, 7, 0, 7); ctx.fill();
      }
      drawParticles(ctx, parts);
      if (msgT > 0) {
        ctx.globalAlpha = Math.min(1, msgT * 2); ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
        ctx.font = '700 28px Unbounded Variable, sans-serif'; ctx.fillText(msg, W / 2, 560); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
      }
      if (balls.some((x) => x.stuck) && !demo && msgT <= 0) {
        ctx.fillStyle = 'rgba(255,230,210,0.7)'; ctx.font = '500 15px Onest Variable, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('Click or press Space to launch', W / 2, 620); ctx.textAlign = 'left';
      }
      ctx.restore();
    };
    const stop = startLoop(update, render, 240);
    return () => { stop(); handlers.forEach(([n, f, t]) => t.removeEventListener(n, f)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, demo]);

  return <canvas ref={ref} className="game-canvas" style={{ aspectRatio: `${W}/${H}`, touchAction: 'none' }} />;
}

function shadeHex(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
}
