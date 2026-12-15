import HeroSection from './components/HeroSection';
import GameLibrary from './components/GameLibrary';
import LeaderboardSection from './components/Leaderboard';

export default function HomePage() {
  return (
    <>
      <HeroSection />
      <GameLibrary />
      <LeaderboardSection />
    </>
  );
}
