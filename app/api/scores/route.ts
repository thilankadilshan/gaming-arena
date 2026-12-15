import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';
import { getGame } from '@/lib/games/catalog';

export const dynamic = 'force-dynamic';

// GET /api/scores?game=snake&limit=10 — each player's best run, highest first
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '10', 10) || 10, 1), 50);
    const game = searchParams.get('game') || 'snake';

    type Best = { userId: string; _max: { score: number | null; createdAt: Date | null } };
    const grouped = await prisma.score.groupBy({
      by: ['userId'],
      where: { gameName: game },
      _max: { score: true, createdAt: true },
      orderBy: { _max: { score: 'desc' } },
      take: limit,
    });
    const bests = grouped as unknown as Best[];
    const users = await prisma.user.findMany({
      where: { id: { in: bests.map((b: Best) => b.userId) } },
      select: { id: true, username: true },
    });
    const names = new Map<string, string>(users.map((u: { id: string; username: string }) => [u.id, u.username]));

    const scores = bests.map((b: Best, i: number) => ({
      rank: i + 1,
      id: b.userId,
      username: names.get(b.userId) || 'player',
      score: b._max.score ?? 0,
      playedAt: b._max.createdAt,
    }));
    return NextResponse.json({ scores }, { status: 200 });
  } catch (error) {
    console.error('Fetch scores error:', error);
    return NextResponse.json({ error: 'The leaderboard is unavailable right now.', scores: [] }, { status: 500 });
  }
}

// POST /api/scores { gameName, score, stats }
export async function POST(request: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Log in to save your score.' }, { status: 401 });
    }

    const body = await request.json();
    const gameName = String(body.gameName || '');
    const score = Number(body.score);
    const stats = (body.stats || {}) as Record<string, number>;
    const meta = getGame(gameName);

    if (!meta) return NextResponse.json({ error: 'Unknown game.' }, { status: 400 });
    if (!Number.isInteger(score) || score < 0 || score > meta.maxScore) {
      return NextResponse.json({ error: 'That score could not be verified.' }, { status: 400 });
    }

    let applesEaten = 0, starsCollected = 0;
    if (gameName === 'snake') {
      applesEaten = Math.max(0, Math.floor(Number(stats.applesEaten) || 0));
      starsCollected = Math.max(0, Math.floor(Number(stats.starsCollected) || 0));
      if (applesEaten * 10 + starsCollected * 50 !== score) {
        return NextResponse.json({ error: 'That score could not be verified.' }, { status: 400 });
      }
    }

    const previousBest = await prisma.score.findFirst({
      where: { userId: session.userId, gameName },
      orderBy: { score: 'desc' },
    });
    const saved = await prisma.score.create({
      data: { userId: session.userId, gameName, score, applesEaten, starsCollected },
    });
    const rank = (await prisma.score.groupBy({
      by: ['userId'],
      where: { gameName },
      _max: { score: true },
      having: { score: { _max: { gt: Math.max(score, previousBest?.score ?? 0) } } },
    })).length + 1;

    return NextResponse.json(
      {
        message: 'Score saved.',
        score: { id: saved.id, score: saved.score, isNewPersonalBest: !previousBest || score > previousBest.score, rank },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error('Submit score error:', error);
    return NextResponse.json({ error: 'Could not save the score. Try again.' }, { status: 500 });
  }
}
