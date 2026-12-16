import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/unbounded';
import '@fontsource-variable/onest';
import './globals.css';
import Navbar from './components/Navbar';
import Link from 'next/link';
import { GAMES } from '@/lib/games/catalog';

export const metadata: Metadata = {
  title: 'Gaming Arena — free arcade games in your browser',
  description: 'Eleven free games that run in your browser, including the 3D shooter Mission Mars, Night Circuit, Highway Rush, Egg to Heaven, Serpent, Stackfall and Starfall Raid. Play fullscreen on phone or PC, with global leaderboards.',
  openGraph: { images: ['/covers/starfall.jpg'] },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#120d24' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <div className="relative flex min-h-screen flex-col">
          <Navbar />
          <main className="flex-1">{children}</main>
          <footer className="border-t border-line mt-16 sm:mt-24">
            <div className="mx-auto max-w-7xl px-5 sm:px-8 py-12 grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
              <div>
                <Link href="/" className="font-display text-xl font-bold">Gaming Arena</Link>
                <p className="mt-3 max-w-sm text-sm text-muted">Free arcade games that run in your browser. Play as a guest, or sign in to keep your best scores on the leaderboard.</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-cream">Games</p>
                <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm text-muted">
                  {GAMES.map((g) => (
                    <li key={g.id}><Link className="hover:text-cream" href={`/games/${g.id}`}>{g.title}</Link></li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-sm font-semibold text-cream">Site</p>
                <ul className="mt-3 space-y-2 text-sm text-muted">
                  <li><Link className="hover:text-cream" href="/#games">All games</Link></li>
                  <li><Link className="hover:text-cream" href="/#leaderboard">Leaderboard</Link></li>
                </ul>
              </div>
            </div>
            <div className="mx-auto max-w-7xl px-5 sm:px-8 pb-10 text-xs text-muted/70 flex flex-wrap justify-between gap-2">
              <span>© {new Date().getFullYear()} Gaming Arena</span>
              <span>Made by Thilanka Dilshan</span>
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
