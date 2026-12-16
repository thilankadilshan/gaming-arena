import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';
import type { GameProps } from '@/lib/games/engine';
import type { GameId } from '@/lib/games/catalog';

export const GAME_COMPONENTS: Record<GameId, ComponentType<GameProps>> = {
  snake: dynamic(() => import('./Snake'), { ssr: false }),
  stackfall: dynamic(() => import('./Stackfall'), { ssr: false }),
  brickstorm: dynamic(() => import('./Brickstorm'), { ssr: false }),
  starfall: dynamic(() => import('./Starfall'), { ssr: false }),
  'merge-2048': dynamic(() => import('./Merge2048'), { ssr: false }),
  'neon-runner': dynamic(() => import('./NeonRunner'), { ssr: false }),
  'hyper-pong': dynamic(() => import('./HyperPong'), { ssr: false }),
  'highway-rush': dynamic(() => import('./HighwayRush'), { ssr: false }),
  'night-circuit': dynamic(() => import('./NightCircuit'), { ssr: false }),
  'egg-to-heaven': dynamic(() => import('./EggToHeaven'), { ssr: false }),
  'mission-mars': dynamic(() => import('./MissionMars'), { ssr: false }),
};
