import { TileView } from '../components/TileView';
import type { Reveal } from './reveal';

export function RevealedTiles({ reveal }: { reveal: Reveal }) {
  const { tiles, winningTileId, timing, pattern } = reveal;
  return (
    <div className="revealed-tiles" data-pattern={pattern} data-still={timing.duration === 0}>
      {tiles.map((id, i) => (
        <span key={id} className={id === winningTileId ? 'win-tile' : ''}
          style={{ animationDuration: `${timing.duration}ms`, animationDelay: `${timing.delays[i]}ms` }}>
          <TileView tileId={id} size="xs" />
        </span>
      ))}
    </div>
  );
}
