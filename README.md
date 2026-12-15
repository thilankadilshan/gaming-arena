# Gaming Arena

Free arcade games that run in the browser, with accounts and a global leaderboard.
Next.js 14 (App Router) · Tailwind · Prisma + PostgreSQL · Docker.

## Games

| Game | Genre | Controls |
| --- | --- | --- |
| Night Circuit | Racing | ← → steer, ↓ brake (auto-accelerates); hold left/right side on touch |
| Highway Rush | Racing | ← → steer, ↑ / Space nitro, ↓ brake; drag on touch |
| Egg to Heaven | Arcade | Space / ↑ / tap to jump |
| Serpent | Arcade | Arrows / WASD, swipe on mobile |
| Stackfall | Puzzle | ← → move, ↑ rotate, Space hard drop, C hold |
| Brickstorm | Action | Mouse or ← →, Space / click to launch and fire lasers |
| Starfall Raid | Shooter | Arrows / WASD or drag, Space for a bomb |
| 2048 | Puzzle | Arrows / WASD, U to undo |
| Neon Runner | Action | Space / ↑ jump (twice for double), ↓ slide |
| Hyper Pong | Sports | Mouse or W/S / ↑ ↓ |

Every game has a fullscreen mode (button, or press F). On phones and tablets, starting a game goes fullscreen automatically.

All games are drawn on `<canvas>` with no image or sound files: graphics and sound effects are generated in code.
Every game also has a self-playing demo mode (`<Game demo />`), used by the live reel in the homepage hero.

## Project layout

```
app/
  page.tsx                  homepage (hero reel, game library, leaderboard)
  games/[id]/page.tsx       one route per game, rendered inside GameShell
  components/GameShell.tsx  score/best HUD, start/pause/game-over overlays, score saving
  components/games/*.tsx    the games
  api/scores/route.ts       GET best score per player, POST a finished run
lib/games/
  catalog.ts                game list: titles, colours, controls, score ceilings
  engine.ts                 canvas setup, fixed-step loop, particles, input helpers
  sfx.ts                    Web Audio sound effects
public/covers/              cover images (screenshots of each game)
```

### Adding a game
1. Add an entry to `lib/games/catalog.ts`.
2. Create `app/components/games/YourGame.tsx` implementing `GameProps` (`status`, `runId`, `onScore`, `onGameOver`, `demo`).
3. Register it in `app/components/games/index.ts` and add `public/covers/<id>.jpg`.

## Run with Docker

```bash
docker compose up -d --build
```
Open http://localhost:3000. The database schema is pushed on container start.

## Run locally without Docker

```bash
npm install
# DATABASE_URL and JWT_SECRET in .env
npx prisma db push
npm run dev
```
