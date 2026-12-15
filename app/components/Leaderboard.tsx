'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { GAMES, GameId, getGame } from '@/lib/games/catalog';

interface Row { rank: number; id: string; username: string; score: number }

export function useScores(game: GameId, limit = 10, refreshKey = 0) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setRows(null); setFailed(false);
    fetch(`/api/scores?game=${game}&limit=${limit}`)
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(); setRows(d.scores || []); })
      .catch(() => { setFailed(true); setRows([]); });
  }, [game, limit]);
  useEffect(() => { load(); }, [load, refreshKey]);
  return { rows, failed, reload: load };
}

export function ScoreList({ game, limit = 10, refreshKey = 0, highlight }: { game: GameId; limit?: number; refreshKey?: number; highlight?: string }) {
  const { rows, failed } = useScores(game, limit, refreshKey);
  const meta = getGame(game)!;
  if (!rows) {
    return (
      <ol className="space-y-2" aria-busy="true">
        {Array.from({ length: Math.min(limit, 5) }).map((_, i) => <li key={i} className="h-11 rounded-xl bg-white/[0.04] animate-pulse" />)}
      </ol>
    );
  }
  if (failed) return <p className="text-sm text-muted py-6">The leaderboard isn’t reachable right now. Your game still works — scores will show once the database is back.</p>;
  if (!rows.length) return <p className="text-sm text-muted py-6">No scores yet. Finish a run of {meta.title} while logged in to take first place.</p>;
  return (
    <ol className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.id} className={`flex items-center gap-4 py-3 ${highlight === r.username ? 'text-sun' : ''}`}>
          <span
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full font-display text-xs font-bold"
            style={r.rank <= 3 ? { background: meta.color, color: '#120d24' } : { background: 'rgba(255,255,255,0.06)' }}
          >
            {r.rank}
          </span>
          <span className="flex-1 min-w-0 truncate font-semibold">{r.username}</span>
          <span className="shrink-0 font-display text-sm font-semibold tabular-nums">{r.score.toLocaleString()}</span>
        </li>
      ))}
    </ol>
  );
}

export default function LeaderboardSection() {
  const [game, setGame] = useState<GameId>('night-circuit');
  const meta = getGame(game)!;
  return (
    <section id="leaderboard" className="mx-auto max-w-7xl px-5 sm:px-8 pt-16 sm:pt-24 scroll-mt-20">
      <div className="grid gap-8 sm:gap-10 lg:grid-cols-[0.9fr_1.1fr] items-start">
        <div className="min-w-0">
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">Leaderboard</h2>
          <p className="mt-3 max-w-md text-muted">Each player’s best run in every game. Log in before you play and your score is saved when the run ends.</p>
          <div className="mt-6 sm:mt-8 flex gap-2 max-w-full overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap sm:overflow-visible [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Choose a game">
            {GAMES.map((g) => (
              <button
                key={g.id}
                role="tab"
                aria-selected={g.id === game}
                onClick={() => setGame(g.id)}
                className="shrink-0 inline-flex items-center min-h-[44px] rounded-full px-4 py-2 text-sm font-semibold border transition-colors"
                style={g.id === game ? { background: g.color, color: '#120d24', borderColor: g.color } : { borderColor: 'rgba(255,241,220,0.12)', color: '#b9aed2' }}
              >
                {g.title}
              </button>
            ))}
          </div>
        </div>
        <div className="rounded-3xl border border-line bg-ink-2 p-4 min-[420px]:p-6 sm:p-8 relative overflow-hidden min-w-0">
          <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full blur-3xl opacity-30" style={{ background: meta.color }} />
          <div className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-1 mb-4">
            <h3 className="font-display text-lg sm:text-xl font-bold min-w-0">{meta.title}</h3>
            <a href={`/games/${meta.id}`} className="inline-flex min-h-[44px] shrink-0 items-center text-sm font-semibold hover:underline" style={{ color: meta.color }}>Play {meta.title}</a>
          </div>
          <div className="relative"><ScoreList game={game} limit={10} /></div>
        </div>
      </div>
    </section>
  );
}
