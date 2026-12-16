'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Play } from 'lucide-react';
import { GAMES } from '@/lib/games/catalog';
import { GAME_COMPONENTS } from './games';

const REEL = ['mission-mars', 'night-circuit', 'starfall', 'egg-to-heaven', 'snake', 'highway-rush', 'neon-runner', 'stackfall', 'brickstorm', 'hyper-pong', 'merge-2048'] as const;
const HOLD_MS = 9000;

export default function HeroSection() {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const id = REEL[i];
  const meta = GAMES.find((g) => g.id === id)!;
  const Demo = GAME_COMPONENTS[id];

  useEffect(() => {
    setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);
  useEffect(() => {
    if (paused || reduced) return;
    const t = setTimeout(() => setI((n) => (n + 1) % REEL.length), HOLD_MS);
    return () => clearTimeout(t);
  }, [i, paused, reduced]);

  return (
    <section className="relative overflow-hidden grain">
      {/* colour wash follows the game on screen */}
      <div className="pointer-events-none absolute inset-0 transition-[background] duration-1000" style={{ background: `radial-gradient(60% 70% at 78% 40%, ${meta.color}2e 0%, transparent 70%)` }} />
      <div className="relative mx-auto max-w-7xl px-5 sm:px-8 pt-8 pb-12 sm:pt-12 lg:pt-20 lg:pb-24 grid gap-8 sm:gap-12 lg:grid-cols-[1fr_1.05fr] items-center">
        <div className="rise min-w-0">
          <h1 className="font-display font-bold tracking-[-0.03em] leading-[1.05] sm:leading-[0.98] lg:leading-[0.95] text-[2rem] min-[400px]:text-4xl sm:text-5xl lg:text-[clamp(2.75rem,7vw,5.6rem)]">
            Eleven games. Nothing to install.
          </h1>
          <p className="mt-4 sm:mt-6 max-w-[34rem] text-base sm:text-lg text-muted">
            Pick a game and you’re playing in a second — keyboard, mouse or touch. Log in and your best runs go on the leaderboard.
          </p>
          <div className="mt-6 sm:mt-9 flex flex-col min-[420px]:flex-row min-[420px]:flex-wrap min-[420px]:items-center gap-3 sm:gap-4">
            <Link href={`/games/${meta.id}`} className="btn-arcade min-h-[48px] w-full min-[420px]:w-auto whitespace-nowrap">
              <Play className="h-4 w-4 shrink-0 fill-current" /> Play {meta.title}
            </Link>
            <Link href="#games" className="btn-ghost min-h-[48px] justify-center w-full min-[420px]:w-auto !py-[0.9rem] !px-5 whitespace-nowrap">Browse all games</Link>
          </div>
        </div>

        <div className="rise min-w-0" style={{ animationDelay: '120ms' }} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
          <div className="cabinet mx-auto w-full max-w-[34rem] lg:max-w-none" style={{ boxShadow: `inset 0 1px 0 rgba(255,255,255,0.12), 0 50px 100px -40px ${meta.color}88` }}>
            <div className="cabinet-screen hero-demo aspect-square min-[420px]:aspect-[5/4] sm:aspect-[4/3] grid place-items-center" style={{ background: meta.colorSoft }}>
              <div key={id} className="reel-in absolute inset-0">
                <div style={{ height: '100%', aspectRatio: String(meta.aspect), maxWidth: '100%' }} className="mx-auto grid place-items-center">
                  <Demo demo status="playing" runId={0} />
                </div>
              </div>
              <div className="absolute inset-x-0 bottom-0 z-[2] flex items-end justify-between gap-3 p-3 min-[420px]:p-4 sm:p-5 bg-gradient-to-t from-black/75 via-black/30 to-transparent">
                <div className="min-w-0">
                  <p className="text-[11px] sm:text-xs text-white/70">Live demo</p>
                  <p className="font-display text-base min-[420px]:text-xl sm:text-2xl font-bold text-white truncate">{meta.title}</p>
                </div>
                <Link href={`/games/${meta.id}`} className="shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 min-h-[44px] inline-flex items-center text-sm font-bold text-ink" style={{ background: meta.color }}>
                  Play this
                </Link>
              </div>
            </div>
          </div>
          <div className="mt-3 sm:mt-5 flex flex-wrap justify-center gap-x-0.5 gap-y-1" role="tablist" aria-label="Demo reel">
            {REEL.map((g, n) => {
              const m = GAMES.find((x) => x.id === g)!;
              const on = n === i;
              return (
                <button
                  key={g}
                  role="tab"
                  aria-selected={on}
                  aria-label={`Show ${m.title} demo`}
                  onClick={() => setI(n)}
                  className="group relative flex h-11 min-w-[24px] items-center justify-center px-1.5"
                >
                  <span
                    className="block h-2.5 rounded-full transition-all duration-300"
                    style={{ width: on ? 44 : 10, background: on ? m.color : 'rgba(255,241,220,0.22)' }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
