export type GameId =
  | 'snake'
  | 'stackfall'
  | 'brickstorm'
  | 'starfall'
  | 'merge-2048'
  | 'neon-runner'
  | 'hyper-pong';

export interface GameMeta {
  id: GameId;
  title: string;
  genre: 'Arcade' | 'Puzzle' | 'Shooter' | 'Action' | 'Sports';
  tagline: string;
  description: string;
  color: string; // signature hue
  colorSoft: string;
  controls: { keys: string; action: string }[];
  touch: string;
  maxScore: number; // anti-cheat ceiling for a single run
  aspect: number; // width / height of the play field
  scoreLabel?: string;
}

export const GAMES: GameMeta[] = [
  {
    id: 'snake',
    title: 'Serpent',
    genre: 'Arcade',
    tagline: 'Eat, grow, don’t bite yourself.',
    description:
      'The classic snake, done properly. Smooth movement, golden fruit that vanishes if you are slow, and a speed curve that keeps climbing.',
    color: '#39E6A1',
    colorSoft: '#123B33',
    controls: [
      { keys: 'Arrows / WASD', action: 'Steer' },
      { keys: 'P / Esc', action: 'Pause' },
    ],
    touch: 'Swipe to steer',
    maxScore: 100000,
    aspect: 1,
  },
  {
    id: 'stackfall',
    title: 'Stackfall',
    genre: 'Puzzle',
    tagline: 'Clear lines before the well fills up.',
    description:
      'Falling-block puzzle with hold, ghost piece, a five-piece preview and levels that speed up every ten lines.',
    color: '#5AB8FF',
    colorSoft: '#13304D',
    controls: [
      { keys: '← →', action: 'Move' },
      { keys: '↑ / X', action: 'Rotate' },
      { keys: '↓', action: 'Soft drop' },
      { keys: 'Space', action: 'Hard drop' },
      { keys: 'C / Shift', action: 'Hold' },
    ],
    touch: 'Swipe to move, tap to rotate, swipe up to drop',
    maxScore: 2000000,
    aspect: 0.8,
  },
  {
    id: 'brickstorm',
    title: 'Brickstorm',
    genre: 'Action',
    tagline: 'Break every brick. Catch the power-ups.',
    description:
      'Paddle-and-ball brick breaker with hand-built levels, multiball, wide paddle, laser power-ups and armoured bricks.',
    color: '#FF8A3D',
    colorSoft: '#45240F',
    controls: [
      { keys: 'Mouse / ← →', action: 'Move paddle' },
      { keys: 'Space / Click', action: 'Launch / fire' },
    ],
    touch: 'Drag to move, tap to launch',
    maxScore: 500000,
    aspect: 0.75,
  },
  {
    id: 'starfall',
    title: 'Starfall Raid',
    genre: 'Shooter',
    tagline: 'Hold the line against the swarm.',
    description:
      'Vertical space shooter with weapon upgrades, shield pickups, formation waves and a boss every fifth wave.',
    color: '#C77DFF',
    colorSoft: '#33184D',
    controls: [
      { keys: 'Arrows / WASD', action: 'Fly' },
      { keys: 'Auto', action: 'Fire' },
      { keys: 'Space', action: 'Bomb' },
    ],
    touch: 'Drag anywhere to fly',
    maxScore: 2000000,
    aspect: 0.66,
  },
  {
    id: 'merge-2048',
    title: '2048',
    genre: 'Puzzle',
    tagline: 'Slide, merge, reach 2048.',
    description:
      'The sliding number puzzle with smooth tile animations and an undo for when your thumb slips.',
    color: '#FFC845',
    colorSoft: '#4A3A10',
    controls: [
      { keys: 'Arrows / WASD', action: 'Slide' },
      { keys: 'U / Z', action: 'Undo' },
    ],
    touch: 'Swipe to slide',
    maxScore: 4000000,
    aspect: 1,
  },
  {
    id: 'neon-runner',
    title: 'Neon Runner',
    genre: 'Action',
    tagline: 'Run the rooftops. Jump everything.',
    description:
      'An endless rooftop runner through a city at night. Double jump, slide under drones and grab coins as the pace builds.',
    color: '#FF4F8B',
    colorSoft: '#4A1530',
    controls: [
      { keys: 'Space / ↑', action: 'Jump (twice for double)' },
      { keys: '↓', action: 'Slide' },
    ],
    touch: 'Tap to jump, swipe down to slide',
    maxScore: 1000000,
    aspect: 16 / 9,
  },
  {
    id: 'hyper-pong',
    title: 'Hyper Pong',
    genre: 'Sports',
    tagline: 'First to seven against a sharp AI.',
    description:
      'Fast table tennis with spin off the paddle edges and a rally counter that speeds the ball up. Beat the AI to seven.',
    color: '#4DE8F0',
    colorSoft: '#0F3C40',
    controls: [
      { keys: 'Mouse / W S / ↑ ↓', action: 'Move paddle' },
    ],
    touch: 'Drag to move your paddle',
    maxScore: 100000,
    aspect: 16 / 10,
  },
];

export const getGame = (id: string) => GAMES.find((g) => g.id === id);
