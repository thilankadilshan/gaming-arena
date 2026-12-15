'use client';

import React, { useEffect, useState } from 'react';
import { X, AlertCircle, Loader2 } from 'lucide-react';
import { announceUser } from '@/lib/useUser';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultMode?: 'login' | 'register';
  onSuccess?: (user: { id: string; username: string }) => void;
}

export default function AuthModal({ isOpen, onClose, defaultMode = 'login', onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(defaultMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(mode === 'login' ? '/api/auth/login' : '/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || (mode === 'login' ? 'Wrong username or password.' : 'Could not create the account.'));
      announceUser(data.user || null);
      if (data.user) onSuccess?.(data.user);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const input = 'w-full rounded-xl border border-line bg-ink px-4 py-3 text-base sm:text-sm text-cream placeholder:text-muted/50 focus:border-sun focus:outline-none';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="auth-title" className="relative w-full max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl border border-line bg-ink-2 p-5 min-[420px]:p-7 shadow-2xl rise" onMouseDown={(e) => e.stopPropagation()}>
        <button onClick={onClose} className="absolute right-3 top-3 sm:right-5 sm:top-5 grid h-11 w-11 place-items-center -mr-1 text-muted hover:text-cream" aria-label="Close">
          <X className="h-5 w-5" />
        </button>
        <h2 id="auth-title" className="font-display text-xl min-[420px]:text-2xl font-bold pr-10">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
        <p className="mt-1.5 text-sm text-muted">{mode === 'login' ? 'Log in to save scores to the leaderboard.' : 'Pick a username. No email needed.'}</p>

        {error && (
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-coral/40 bg-coral/10 p-3 text-sm text-cream">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-coral" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block">
            <span className="block text-sm font-medium mb-1.5">Username</span>
            <input className={input} required minLength={3} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. pixelqueen" autoComplete="username" autoFocus />
          </label>
          <label className="block">
            <span className="block text-sm font-medium mb-1.5">Password</span>
            <input className={input} type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </label>
          <button type="submit" disabled={loading} className="btn-arcade w-full !mt-6 disabled:opacity-60">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'login' ? 'Log in' : 'Create account'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-muted">
          {mode === 'login' ? 'New here? ' : 'Already have an account? '}
          <button className="font-semibold text-sun hover:underline" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}>
            {mode === 'login' ? 'Create an account' : 'Log in'}
          </button>
        </p>
      </div>
    </div>
  );
}
