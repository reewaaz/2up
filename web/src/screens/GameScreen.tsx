import type { PublicRoom } from '@shared/index';
import { GoFlash } from '../components/Overlays';
import { QuizClash } from '../games/QuizClash';
import { DoodleDash } from '../games/DoodleDash';
import { TapBattle } from '../games/TapBattle';
import { QuickDraw } from '../games/QuickDraw';
import { MindMatch } from '../games/MindMatch';
import { ColorEcho } from '../games/ColorEcho';
import { GridGrab } from '../games/GridGrab';
import { Showdown } from '../games/Showdown';
import { TankTussle } from '../games/TankTussle';
import { FowlPlay } from '../games/FowlPlay';
import { BubbleBreaker } from '../games/BubbleBreaker';
import { MergeUp } from '../games/MergeUp';
import { MemoryMatch } from '../games/MemoryMatch';
import { DropFour } from '../games/DropFour';

const SHOW_GO_FLASH = new Set(['quiz', 'doodle', 'tap', 'mind', 'rps']);

export function GameScreen({ room }: { room: PublicRoom }) {
  const game = room.game;
  if (!game) return null;
  return (
    <>
      {SHOW_GO_FLASH.has(game.gameId) && <GoFlash key={`${room.code}-${game.gameId}`} />}
      {game.gameId === 'quiz' && <QuizClash room={room} game={game} />}
      {game.gameId === 'doodle' && <DoodleDash room={room} game={game} />}
      {game.gameId === 'tap' && <TapBattle room={room} game={game} />}
      {game.gameId === 'quickdraw' && <QuickDraw room={room} game={game} />}
      {game.gameId === 'mind' && <MindMatch room={room} game={game} />}
      {game.gameId === 'echo' && <ColorEcho room={room} game={game} />}
      {game.gameId === 'grid' && <GridGrab room={room} game={game} />}
      {game.gameId === 'rps' && <Showdown room={room} game={game} />}
      {game.gameId === 'tank' && <TankTussle room={room} game={game} />}
      {game.gameId === 'sling' && <FowlPlay room={room} game={game} />}
      {game.gameId === 'bubble' && <BubbleBreaker room={room} game={game} />}
      {game.gameId === 'merge' && <MergeUp room={room} game={game} />}
      {game.gameId === 'memory' && <MemoryMatch room={room} game={game} />}
      {game.gameId === 'drop4' && <DropFour room={room} game={game} />}
    </>
  );
}
