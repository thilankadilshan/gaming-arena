// Tiny procedural sound kit (Web Audio). No asset files.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

if (typeof window !== 'undefined') {
  try { muted = localStorage.getItem('ga_muted') === '1'; } catch {}
}

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem('ga_muted', m ? '1' : '0'); } catch {}
}

type Wave = OscillatorType;

export function tone(freq: number, dur = 0.1, type: Wave = 'square', vol = 0.3, slideTo?: number, delay = 0) {
  if (muted) return;
  const c = ac();
  if (!c || !master) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export function noise(dur = 0.2, vol = 0.3, cutoff = 1800, delay = 0) {
  if (muted) return;
  const c = ac();
  if (!c || !master) return;
  const t = c.currentTime + delay;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

export const sfx = {
  pickup: () => { tone(660, 0.08, 'square', 0.2); tone(990, 0.12, 'square', 0.18, undefined, 0.06); },
  bonus: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.12, 'triangle', 0.25, undefined, i * 0.06)),
  hit: () => tone(320, 0.06, 'square', 0.18, 180),
  bounce: () => tone(480, 0.05, 'triangle', 0.25),
  shoot: () => tone(900, 0.07, 'sawtooth', 0.08, 300),
  explode: () => { noise(0.35, 0.45, 1200); tone(120, 0.3, 'sawtooth', 0.15, 40); },
  small: () => noise(0.12, 0.25, 2500),
  jump: () => tone(300, 0.15, 'square', 0.15, 700),
  move: () => tone(220, 0.03, 'square', 0.06),
  rotate: () => tone(440, 0.04, 'triangle', 0.1),
  drop: () => { noise(0.08, 0.3, 900); tone(140, 0.08, 'square', 0.15, 80); },
  clear: (n = 1) => [0, 1, 2, 3].slice(0, n + 1).forEach((i) => tone(440 * Math.pow(1.26, i), 0.14, 'square', 0.18, undefined, i * 0.07)),
  over: () => { tone(400, 0.5, 'sawtooth', 0.2, 60); noise(0.4, 0.2, 600, 0.1); },
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.18, 'square', 0.18, undefined, i * 0.09)),
  merge: (v = 4) => tone(300 + Math.log2(v) * 60, 0.09, 'triangle', 0.2),
  powerup: () => [400, 600, 800, 1200].forEach((f, i) => tone(f, 0.09, 'square', 0.15, undefined, i * 0.05)),
  coin: () => { tone(988, 0.06, 'square', 0.15); tone(1319, 0.18, 'square', 0.15, undefined, 0.06); },
};
