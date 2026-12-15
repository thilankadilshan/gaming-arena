import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { GAMES, getGame } from '@/lib/games/catalog';
import GameShell from '@/app/components/GameShell';

export function generateStaticParams() {
  return GAMES.map((g) => ({ id: g.id }));
}

export function generateMetadata({ params }: { params: { id: string } }): Metadata {
  const g = getGame(params.id);
  if (!g) return {};
  return {
    title: `${g.title} — play free in your browser | Gaming Arena`,
    description: g.description,
    openGraph: { images: [`/covers/${g.id}.jpg`] },
  };
}

export default function GamePage({ params }: { params: { id: string } }) {
  const meta = getGame(params.id);
  if (!meta) notFound();
  return <GameShell meta={meta} />;
}
