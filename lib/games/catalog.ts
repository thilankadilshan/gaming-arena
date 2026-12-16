export type GameId =
  | 'snake'
  | 'stackfall'
  | 'brickstorm'
  | 'starfall'
  | 'merge-2048'
  | 'neon-runner'
  | 'hyper-pong'
  | 'highway-rush'
  | 'night-circuit'
  | 'egg-to-heaven'
  | 'mission-mars';

export interface GameMeta {
  id: GameId;
  title: string;
  genre: 'Arcade' | 'Puzzle' | 'Shooter' | 'Action' | 'Sports' | 'Racing';
  tagline: string;
  description: string;
  color: string; // signature hue
  colorSoft: string;
  controls: { keys: string; action: string }[];
  touch: string;
  maxScore: number; // anti-cheat ceiling for a single run
  aspect: number; // width / height of the play field
  scoreLabel?: string;
  isNew?: boolean;
}

export const GAMES: GameMeta[] = [
  {
    id: 'mission-mars',
    title: 'Mission Mars',
    genre: 'Shooter',
    tagline: 'Hold the outpost against the alien swarm.',
    description:
      'A 3D first-person shooter on Mars. Defend the Ares outpost with your pulse rifle as waves of crawlers, acid-spitting stalkers and armoured brutes pour out of the alien hives.',
    color: '#FF6B2C',
    colorSoft: '#3A160A',
    controls: [
      { keys: 'W A S D', action: 'Move' },
      { keys: 'Mouse', action: 'Look' },
      { keys: 'Left click', action: 'Shoot' },
      { keys: 'Right click', action: 'Aim' },
      { keys: 'R', action: 'Reload' },
      { keys: 'Space', action: 'Jump' },
      { keys: 'Shift', action: 'Sprint' },
    ],
    touch: 'Left thumb to move, drag on the right to look, buttons to shoot and reload',
    maxScore: 10000000,
    isNew: true,
    aspect: 16 / 9,
  },
  {
    id: 'night-circuit',
    title: 'Night Circuit',
    genre: 'Racing',
    tagline: 'Race the clock through a city at night.',
    description:
      'A 3D road racer through hills, curves and traffic. Reach each checkpoint before the timer runs out, and overtake cars for bonus points.',
    color: '#FF2E63',
    colorSoft: '#3A0C1C',
    controls: [
      { keys: '← → / A D', action: 'Steer' },
      { keys: '↓ / S', action: 'Brake' },
    ],
    touch: 'Hold the left or right side of the screen to steer',
    maxScore: 2000000,
    isNew: true,
    aspect: 16 / 9,
  },
  {
    id: 'egg-to-heaven',
    title: 'Egg to Heaven',
    genre: 'Arcade',
    tagline: 'Jump nest to nest, all the way up.',
    description:
      'One-tap egg jumping. Time each hop into the moving nest above and climb from the farm, through the clouds and the stars, all the way to the gates of heaven.',
    color: '#FFE27A',
    colorSoft: '#3F3714',
    controls: [
      { keys: 'Space / ↑ / Click', action: 'Jump' },
    ],
    touch: 'Tap anywhere to jump',
    maxScore: 1000000,
    isNew: true,
    aspect: 420 / 720,
    scoreLabel: 'Score',
  },
  {
    id: 'highway-rush',
    title: 'Highway Rush',
    genre: 'Racing',
    tagline: 'Weave through traffic at full speed.',
    description:
      'Top-down highway racing. Dodge cars, vans and trucks, grab coins, scrape past traffic for near-miss bonuses and burn nitro when the road opens up.',
    color: '#FFB020',
    colorSoft: '#3D2A08',
    controls: [
      { keys: '← → / A D', action: 'Steer' },
      { keys: '↑ / Space', action: 'Nitro' },
      { keys: '↓ / S', action: 'Brake' },
    ],
    touch: 'Drag to steer, hold the top of the screen for nitro',
    maxScore: 2000000,
    isNew: true,
    aspect: 0.6,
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
