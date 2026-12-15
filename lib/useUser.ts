'use client';
import { useEffect, useState } from 'react';

export type SessionUser = { id: string; username: string } | null;

export function announceUser(user: SessionUser) {
  window.dispatchEvent(new CustomEvent('ga-auth', { detail: user }));
}

export function openAuth(mode: 'login' | 'register' = 'login') {
  window.dispatchEvent(new CustomEvent('ga-open-auth', { detail: mode }));
}

export function useUser() {
  const [user, setUser] = useState<SessionUser>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((d) => { if (alive) setUser(d.user || null); })
      .catch(() => {})
      .finally(() => alive && setLoaded(true));
    const on = (e: Event) => setUser((e as CustomEvent).detail);
    window.addEventListener('ga-auth', on);
    return () => { alive = false; window.removeEventListener('ga-auth', on); };
  }, []);
  return { user, loaded };
}
