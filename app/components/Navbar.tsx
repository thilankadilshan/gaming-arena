'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Menu, X, LogOut } from 'lucide-react';
import AuthModal from './AuthModal';
import { announceUser, useUser } from '@/lib/useUser';

function Logo() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
      <rect x="1" y="1" width="32" height="32" rx="10" fill="#ffc845" />
      <rect x="7" y="13" width="20" height="11" rx="5.5" fill="#241a05" />
      <circle cx="12.5" cy="18.5" r="2" fill="#ffc845" />
      <circle cx="21.5" cy="17" r="1.4" fill="#ff4f8b" />
      <circle cx="24" cy="19.6" r="1.4" fill="#4de8f0" />
      <rect x="15" y="8" width="4" height="6" rx="2" fill="#241a05" />
    </svg>
  );
}

export default function Navbar() {
  const { user } = useUser();
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const on = (e: Event) => { setAuthMode((e as CustomEvent).detail || 'login'); setAuthOpen(true); };
    window.addEventListener('ga-open-auth', on);
    return () => window.removeEventListener('ga-open-auth', on);
  }, []);

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    announceUser(null);
    setMenu(false);
  };
  const open = (m: 'login' | 'register') => { setAuthMode(m); setAuthOpen(true); setMenu(false); };

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-line bg-ink/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 sm:px-8 h-16">
          <Link href="/" className="flex items-center gap-3" aria-label="Gaming Arena home">
            <Logo />
            <span className="font-display text-[1.05rem] font-bold tracking-tight">Gaming Arena</span>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-muted">
            <Link href="/#games" className="hover:text-cream transition-colors">Games</Link>
            <Link href="/#leaderboard" className="hover:text-cream transition-colors">Leaderboard</Link>
          </nav>

          <div className="hidden md:flex items-center gap-3">
            {user ? (
              <>
                <span className="flex items-center gap-2 text-sm">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-coral font-display text-xs font-bold text-ink uppercase">{user.username.slice(0, 2)}</span>
                  <span className="font-semibold">{user.username}</span>
                </span>
                <button onClick={logout} className="btn-ghost" aria-label="Log out"><LogOut className="h-4 w-4" /> Log out</button>
              </>
            ) : (
              <>
                <button onClick={() => open('login')} className="text-sm font-semibold text-muted hover:text-cream px-2">Log in</button>
                <button onClick={() => open('register')} className="btn-arcade sm">Create account</button>
              </>
            )}
          </div>

          <button onClick={() => setMenu(!menu)} className="md:hidden grid h-11 w-11 -mr-2 place-items-center text-cream" aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu}>
            {menu ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {menu && (
          <div className="md:hidden border-t border-line bg-ink-2 px-5 py-5 space-y-4">
            <Link href="/#games" onClick={() => setMenu(false)} className="block py-2 font-display text-lg">Games</Link>
            <Link href="/#leaderboard" onClick={() => setMenu(false)} className="block py-2 font-display text-lg">Leaderboard</Link>
            <div className="pt-4 border-t border-line">
              {user ? (
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold min-w-0 truncate">{user.username}</span>
                  <button onClick={logout} className="btn-ghost min-h-[44px] shrink-0">Log out</button>
                </div>
              ) : (
                <div className="flex gap-3">
                  <button onClick={() => open('login')} className="btn-ghost min-h-[44px] flex-1 justify-center">Log in</button>
                  <button onClick={() => open('register')} className="btn-arcade sm min-h-[44px] flex-1">Create account</button>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} defaultMode={authMode} key={authMode + String(authOpen)} />
    </>
  );
}
