'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Pause, Play, RotateCcw, Volume2, VolumeX, Trophy, Loader2, Maximize2, Minimize2, Smartphone } from 'lucide-react';
import { GameMeta, GAMES } from '@/lib/games/catalog';
import type { GameStatus } from '@/lib/games/engine';
import { GAME_COMPONENTS } from './games';
import { ScoreList } from './Leaderboard';
import { isMuted, setMuted } from '@/lib/games/sfx';
import { openAuth, useUser } from '@/lib/useUser';

type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved'; rank: number; best: boolean } | { kind: 'error'; msg: string };

export default function GameShell({ meta }: { meta: GameMeta }) {
  const Game = GAME_COMPONENTS[meta.id];
  const { user } = useUser();
  const [status, setStatus] = useState<GameStatus>('ready');
  const [runId, setRunId] = useState(0);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [final, setFinal] = useState<{ score: number; stats?: Record<string, number>; newBest: boolean } | null>(null);
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });
  const [muted, setMutedState] = useState(false);
  const [boardKey, setBoardKey] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const bestKey = `ga_best_${meta.id}`;
  const bestRef = useRef(0);

  useEffect(() => {
    try { const b = parseInt(localStorage.getItem(bestKey) || '0', 10) || 0; bestRef.current = b; setBest(b); } catch {}
    setMutedState(isMuted());
  }, [bestKey]);

  const start = useCallback(() => {
    setFinal(null); setSave({ kind: 'idle' }); setScore(0);
    setRunId((r) => r + 1);
    setStatus('playing');
    stageRef.current?.focus();
  }, []);

  const requestPause = useCallback(() => setStatus((s) => (s === 'playing' ? 'paused' : s)), []);

  const togglePause = useCallback(() => {
    setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
  }, []);

  // ---------- fullscreen ----------
  const wrapRef = useRef<HTMLDivElement>(null);
  const [fs, setFs] = useState(false);
  const [fit, setFit] = useState({ w: 0, h: 0 });
  const [portrait, setPortrait] = useState(false);
  const [hudMode, setHudMode] = useState<'top' | 'side' | 'side-wide'>('top');
  const coarse = useRef(false);
  const wideGame = meta.aspect > 1.2;
  useEffect(() => { coarse.current = window.matchMedia('(pointer: coarse)').matches; }, []);

  const enterFs = useCallback(() => {
    setFs(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const el = wrapRef.current as any;
    try {
      const req = el?.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el?.webkitRequestFullscreen?.();
      Promise.resolve(req).then(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if (wideGame) (screen.orientation as any)?.lock?.('landscape')?.catch?.(() => {});
      }).catch(() => {});
    } catch {}
  }, [wideGame]);

  const exitFs = useCallback(() => {
    setFs(false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = document as any;
    try {
      if (d.fullscreenElement) d.exitFullscreen?.().catch(() => {});
      else if (d.webkitFullscreenElement) d.webkitExitFullscreen?.();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (screen.orientation as any)?.unlock?.();
    } catch {}
  }, []);

  useEffect(() => {
    const on = () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const d = document as any;
      if (!d.fullscreenElement && !d.webkitFullscreenElement) {
        setFs(false);
        setStatus((st) => (st === 'playing' ? 'paused' : st));
      }
    };
    document.addEventListener('fullscreenchange', on);
    document.addEventListener('webkitfullscreenchange', on);
    return () => { document.removeEventListener('fullscreenchange', on); document.removeEventListener('webkitfullscreenchange', on); };
  }, []);

  useEffect(() => {
    if (!fs) return;
    const calc = () => {
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      const w = Math.floor(Math.min(vw, vh * meta.aspect));
      const h = Math.floor(w / meta.aspect);
      setFit({ w, h });
      setPortrait(vh > vw);
      // put the buttons in the empty bar above the game, or beside it when the game fills the height
      setHudMode(vh - h >= 110 || vw - w < 110 ? 'top' : (vw - w) / 2 >= 220 ? 'side-wide' : 'side');
    };
    calc();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('resize', calc);
    window.addEventListener('orientationchange', calc);
    window.visualViewport?.addEventListener('resize', calc);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('resize', calc);
      window.removeEventListener('orientationchange', calc);
      window.visualViewport?.removeEventListener('resize', calc);
    };
  }, [fs, meta.aspect]);

  // On phones and tablets, starting a game goes fullscreen automatically.
  const play = useCallback(() => { if (coarse.current && !fs) enterFs(); start(); }, [fs, enterFs, start]);
  const authFromGame = (m: 'login' | 'register') => { if (fs) exitFs(); openAuth(m); };

  const submit = useCallback(async (f: { score: number; stats?: Record<string, number> }) => {
    setSave({ kind: 'saving' });
    try {
      const res = await fetch('/api/scores', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameName: meta.id, score: f.score, stats: f.stats }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Could not save the score.');
      setSave({ kind: 'saved', rank: d.score?.rank ?? 0, best: !!d.score?.isNewPersonalBest });
      setBoardKey((k) => k + 1);
    } catch (e) {
      setSave({ kind: 'error', msg: e instanceof Error ? e.message : 'Could not save the score.' });
    }
  }, [meta.id]);

  const onGameOver = useCallback((s: number, stats?: Record<string, number>) => {
    setStatus('over');
    const newBest = s > bestRef.current;
    if (newBest) { bestRef.current = s; setBest(s); try { localStorage.setItem(bestKey, String(s)); } catch {} }
    setFinal({ score: s, stats, newBest });
  }, [bestKey]);

  // auto-save when a logged-in player finishes a run with points
  useEffect(() => {
    if (final && user && final.score > 0 && save.kind === 'idle') submit(final);
  }, [final, user, save.kind, submit]);

  // shell keys
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.code === 'KeyF' && !e.repeat) { e.preventDefault(); if (fs) exitFs(); else enterFs(); }
      else if (status === 'ready' && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); start(); }
      else if (status === 'over' && e.code === 'Enter') { e.preventDefault(); start(); }
      else if ((status === 'playing' || status === 'paused') && (e.code === 'KeyP' || e.code === 'Escape')) { e.preventDefault(); togglePause(); }
      else if (status === 'paused' && e.code === 'Space') { e.preventDefault(); togglePause(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [status, start, togglePause, fs, enterFs, exitFs]);

  // pause when the tab is hidden
  useEffect(() => {
    const v = () => { if (document.hidden) setStatus((s) => (s === 'playing' ? 'paused' : s)); };
    document.addEventListener('visibilitychange', v);
    return () => document.removeEventListener('visibilitychange', v);
  }, []);

  const toggleMute = () => { const m = !muted; setMuted(m); setMutedState(m); };
  const others = GAMES.filter((g) => g.id !== meta.id).slice(0, 3);
  const wide = meta.aspect > 1.2;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-8 pt-6 sm:pt-10" style={{ ['--game' as string]: meta.color }}>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-4 min-w-0">
          <Link href="/#games" className="grid h-10 w-10 place-items-center rounded-full border border-line hover:border-cream/40" aria-label="Back to all games">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight truncate">{meta.title}</h1>
            <p className="text-sm text-muted truncate">{meta.tagline}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="rounded-2xl border border-line px-3 py-2 sm:px-4 text-right min-w-[76px] sm:min-w-[92px]">
            <div className="text-[11px] text-muted">Score</div>
            <div className="font-display text-base sm:text-lg font-bold tabular-nums leading-tight" style={{ color: meta.color }} aria-live="polite">{score.toLocaleString()}</div>
          </div>
          <div className="rounded-2xl border border-line px-3 py-2 sm:px-4 text-right min-w-[76px] sm:min-w-[92px]">
            <div className="text-[11px] text-muted">Your best</div>
            <div className="font-display text-base sm:text-lg font-bold tabular-nums leading-tight">{best.toLocaleString()}</div>
          </div>
          <button onClick={toggleMute} className="grid h-11 w-11 place-items-center rounded-full border border-line hover:border-cream/40" aria-label={muted ? 'Turn sound on' : 'Turn sound off'}>
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button onClick={enterFs} className="grid h-11 w-11 place-items-center rounded-full border border-line hover:border-cream/40" aria-label="Play fullscreen" title="Fullscreen (F)">
            <Maximize2 className="h-4 w-4" />
          </button>
          {(status === 'playing' || status === 'paused') && (
            <>
              <button onClick={togglePause} className="grid h-11 w-11 place-items-center rounded-full border border-line hover:border-cream/40" aria-label={status === 'paused' ? 'Resume' : 'Pause'}>
                {status === 'paused' ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
              <button onClick={start} className="grid h-11 w-11 place-items-center rounded-full border border-line hover:border-cream/40" aria-label="Restart">
                <RotateCcw className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>

      <div className={`grid gap-8 ${wide ? '' : 'lg:grid-cols-[minmax(0,1fr)_320px]'}`}>
        <div
          ref={wrapRef}
          className={fs ? 'fs-wrap' : 'cabinet w-full mx-auto self-start'}
          style={fs ? { background: `radial-gradient(ellipse at center, ${meta.colorSoft} 0%, #07050f 75%)` } : { boxShadow: `inset 0 1px 0 rgba(255,255,255,0.12), 0 40px 90px -40px ${meta.color}66`, maxWidth: wide ? '100%' : `max(340px, calc((100vh - 250px) * ${meta.aspect} + 28px))` }}
        >
          <div ref={stageRef} tabIndex={-1} className={fs ? 'fs-screen' : 'cabinet-screen'} style={fs ? { width: fit.w || undefined, height: fit.h || undefined } : undefined}>
            <Game status={status} runId={runId} onScore={setScore} onGameOver={onGameOver} onRequestPause={requestPause} />

            {fs && (
              <div className={`fs-hud ${hudMode === 'top' ? '' : hudMode === 'side' ? 'side' : 'side wide'}`}>
                <div className="fs-pill">
                  <span className="font-display font-bold" style={{ color: meta.color }}>{meta.title}</span>
                  <span className="font-display font-bold tabular-nums">{score.toLocaleString()}</span>
                </div>
                <div className="fs-btns">
                  <button onClick={toggleMute} className="fs-btn" aria-label={muted ? 'Turn sound on' : 'Turn sound off'}>
                    {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </button>
                  {(status === 'playing' || status === 'paused') && (
                    <button onClick={togglePause} className="fs-btn" aria-label={status === 'paused' ? 'Resume' : 'Pause'}>
                      {status === 'paused' ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                    </button>
                  )}
                  <button onClick={exitFs} className="fs-btn" aria-label="Exit fullscreen">
                    <Minimize2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
            {fs && wideGame && portrait && (
              <div className="fs-rotate"><Smartphone className="h-4 w-4 rotate-90" /> Turn your phone sideways for a bigger view</div>
            )}

            {status !== 'playing' && (
              <div className="absolute inset-0 z-10 grid place-items-center overflow-y-auto bg-[#0d0920]/70 backdrop-blur-[3px] p-6 text-center">
                {status === 'ready' && (
                  <div className="rise max-w-sm">
                    <p className="font-display text-3xl sm:text-4xl font-bold" style={{ color: meta.color }}>{meta.title}</p>
                    <p className="mt-3 text-muted hidden sm:block">{meta.description}</p>
                    <div className="mt-7 flex flex-wrap justify-center gap-3">
                      <button onClick={play} className="btn-arcade" autoFocus><Play className="h-4 w-4 fill-current" /> Start game</button>
                      {!fs && <button onClick={() => { enterFs(); start(); }} className="btn-ghost !py-[0.9rem]"><Maximize2 className="h-4 w-4" /> Play fullscreen</button>}
                    </div>
                    <p className="mt-4 text-xs text-muted/80 hidden sm:block">or press <span className="kbd">Enter</span> · <span className="kbd">F</span> for fullscreen</p>
                    <p className="mt-4 text-xs text-muted/80 sm:hidden">{meta.touch}</p>
                  </div>
                )}
                {status === 'paused' && (
                  <div className="rise">
                    <p className="font-display text-3xl font-bold">Paused</p>
                    <div className="mt-6 flex flex-wrap gap-3 justify-center">
                      <button onClick={togglePause} className="btn-arcade"><Play className="h-4 w-4 fill-current" /> Resume</button>
                      <button onClick={start} className="btn-ghost"><RotateCcw className="h-4 w-4" /> Restart</button>
                    </div>
                  </div>
                )}
                {status === 'over' && final && (
                  <div className="rise w-full max-w-xs">
                    <p className="text-sm text-muted">Game over</p>
                    <p className="font-display text-5xl font-bold tabular-nums mt-1" style={{ color: meta.color }}>{final.score.toLocaleString()}</p>
                    {final.newBest && final.score > 0 && <p className="mt-2 inline-block rounded-full bg-sun px-3 py-1 text-xs font-bold text-ink">New personal best</p>}
                    <div className="mt-6 rounded-2xl border border-line bg-ink/60 p-4 text-sm">
                      {!user && final.score > 0 && (
                        <>
                          <p className="text-muted">Log in to put this score on the leaderboard.</p>
                          <div className="mt-3 flex gap-2 justify-center">
                            <button className="btn-ghost" onClick={() => authFromGame('login')}>Log in</button>
                            <button className="btn-ghost" onClick={() => authFromGame('register')}>Create account</button>
                          </div>
                        </>
                      )}
                      {user && save.kind === 'saving' && <p className="flex items-center justify-center gap-2 text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Saving your score…</p>}
                      {user && save.kind === 'saved' && (
                        <p className="flex items-center justify-center gap-2"><Trophy className="h-4 w-4 text-sun" /> Saved{save.rank ? ` — you’re #${save.rank} in ${meta.title}` : ''}</p>
                      )}
                      {user && save.kind === 'error' && (
                        <div>
                          <p className="text-coral">{save.msg}</p>
                          <button className="btn-ghost mt-3" onClick={() => submit(final)}>Try saving again</button>
                        </div>
                      )}
                      {final.score === 0 && <p className="text-muted">No points this time. One more go?</p>}
                    </div>
                    <button onClick={play} className="btn-arcade mt-6"><RotateCcw className="h-4 w-4" /> Play again</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <aside className={`grid gap-6 ${wide ? 'md:grid-cols-3' : ''} content-start`}>
          <section className="rounded-3xl border border-line bg-ink-2 p-6">
            <h2 className="font-display text-base font-bold">How to play</h2>
            <dl className="mt-4 space-y-3 text-sm">
              {meta.controls.map((c) => (
                <div key={c.action} className="flex items-center justify-between gap-3">
                  <dt className="text-muted">{c.action}</dt>
                  <dd className="flex flex-wrap justify-end gap-1">{c.keys.split(' / ').map((k) => <span key={k} className="kbd">{k}</span>)}</dd>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-line">
                <dt className="text-muted">On a phone</dt>
                <dd className="text-right">{meta.touch}</dd>
              </div>
            </dl>
          </section>
          <section className="rounded-3xl border border-line bg-ink-2 p-6">
            <h2 className="font-display text-base font-bold mb-2">Top players</h2>
            <ScoreList game={meta.id} limit={5} refreshKey={boardKey} highlight={user?.username} />
          </section>
          <section className="rounded-3xl border border-line bg-ink-2 p-6">
            <h2 className="font-display text-base font-bold">Play next</h2>
            <ul className="mt-4 space-y-3">
              {others.map((g) => (
                <li key={g.id}>
                  <Link href={`/games/${g.id}`} className="flex items-center gap-3 group">
                    <span className="h-12 w-16 shrink-0 rounded-lg bg-cover bg-center border border-line" style={{ backgroundImage: `url(/covers/${g.id}.jpg)`, backgroundColor: g.colorSoft }} />
                    <span>
                      <span className="block font-semibold group-hover:underline">{g.title}</span>
                      <span className="block text-xs text-muted">{g.genre}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
