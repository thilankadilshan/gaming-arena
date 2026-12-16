'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { GAMES, GameMeta } from '@/lib/games/catalog';

// which tiles span two columns on large screens, so the grid fills evenly
const WIDE = new Set(['night-circuit', 'neon-runner', 'hyper-pong', 'snake', 'merge-2048', 'stackfall']);

const GENRES = ['All', 'Racing', 'Arcade', 'Puzzle', 'Action', 'Shooter', 'Sports'] as const;

function Tile({ g, featured, wide }: { g: GameMeta; featured?: boolean; wide?: boolean }) {
  return (
    <Link
      href={`/games/${g.id}`}
      className={`group relative flex flex-col overflow-hidden rounded-[26px] border border-line bg-ink-2 ${featured ? 'md:col-span-2 md:row-span-2' : wide ? 'lg:col-span-2' : ''}`}
      style={{ ['--c' as string]: g.color }}
    >
      <div className={`relative overflow-hidden ${featured ? 'aspect-[16/11] md:aspect-auto md:flex-1' : wide ? 'aspect-[16/10] lg:aspect-auto lg:flex-1 lg:min-h-[200px]' : 'aspect-[16/10]'}`} style={{ background: g.colorSoft }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/covers/${g.id}.jpg`} alt={`${g.title} gameplay`} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-2 via-transparent to-transparent" />
        <span className="absolute left-4 top-4 flex gap-2">
          <span className="rounded-full bg-black/55 backdrop-blur px-3 py-1 text-xs font-semibold text-white">{g.genre}</span>
          {g.isNew && <span className="rounded-full px-3 py-1 text-xs font-bold text-ink" style={{ background: g.color }}>New</span>}
        </span>
      </div>
      <div className="relative p-4 sm:p-6">
        <div className="flex items-end justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h3 className={`font-display font-bold tracking-tight ${featured ? 'text-2xl sm:text-4xl' : 'text-xl'}`} style={{ color: g.color }}>{g.title}</h3>
            <p className={`mt-1.5 text-muted ${featured ? 'text-base max-w-md' : 'text-sm'}`}>{featured ? g.description : g.tagline}</p>
          </div>
          <span
            className="shrink-0 grid h-11 w-11 place-items-center rounded-full transition-transform group-hover:scale-110"
            style={{ background: g.color, color: '#120d24' }}
            aria-hidden="true"
          >
            <svg width="14" height="16" viewBox="0 0 14 16"><path d="M1 1.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 1 1.5Z" fill="currentColor" /></svg>
          </span>
        </div>
      </div>
    </Link>
  );
}

export default function GameLibrary() {
  const [genre, setGenre] = useState<(typeof GENRES)[number]>('All');
  const list = GAMES.filter((g) => genre === 'All' || g.genre === genre);
  return (
    <section id="games" className="mx-auto max-w-7xl px-5 sm:px-8 pt-14 sm:pt-20 scroll-mt-20">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 mb-8">
        <div className="min-w-0">
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">The games</h2>
          <p className="mt-2 text-muted">All free, all in the browser. Your best score is kept on this device even without an account.</p>
        </div>
        <div className="flex gap-2 max-w-full overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap sm:overflow-visible [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Filter by genre">
          {GENRES.map((x) => (
            <button
              key={x}
              role="tab"
              aria-selected={genre === x}
              onClick={() => setGenre(x)}
              className={`shrink-0 inline-flex items-center min-h-[44px] rounded-full px-4 py-2 text-sm font-semibold border transition-colors ${genre === x ? 'bg-cream text-ink border-cream' : 'border-line text-muted hover:text-cream'}`}
            >
              {x}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:gap-5 sm:grid-cols-2 lg:grid-cols-4 md:auto-rows-fr grid-flow-row-dense">
        {list.map((g, i) => <Tile key={g.id} g={g} featured={genre === 'All' && i === 0} wide={genre === 'All' && i > 0 && WIDE.has(g.id)} />)}
      </div>
    </section>
  );
}
