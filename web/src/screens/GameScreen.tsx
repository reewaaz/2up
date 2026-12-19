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

export function GameScreen({ room }: { room: PublicRoom }) {
  const game = room.game;
  if (!game) return null;
  return (
    <>
      {game.gameId !== 'quickdraw' && game.gameId !== 'echo' && game.gameId !== 'grid' && (
        <GoFlash key={`${room.code}-${game.gameId}`} />
      )}
      {game.gameId === 'quiz' && <QuizClash room={room} game={game} />}
      {game.gameId === 'doodle' && <DoodleDash room={room} game={game} />}
      {game.gameId === 'tap' && <TapBattle room={room} game={game} />}
      {game.gameId === 'quickdraw' && <QuickDraw room={room} game={game} />}
      {game.gameId === 'mind' && <MindMatch room={room} game={game} />}
      {game.gameId === 'echo' && <ColorEcho room={room} game={game} />}
      {game.gameId === 'grid' && <GridGrab room={room} game={game} />}
      {game.gameId === 'rps' && <Showdown room={room} game={game} />}
    </>
  );
}
