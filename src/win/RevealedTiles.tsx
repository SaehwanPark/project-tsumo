import { TileView } from '../components/TileView';
import type { Reveal } from './reveal';

export function RevealedTiles({ reveal }: { reveal: Reveal }) {
  const { hand, timing, pattern } = reveal;
  return (
    <div className="revealed-tiles" data-pattern={pattern}>
      {[...hand.concealed, hand.winningTileId].map((id, i) => (
        <span key={id} className={id === hand.winningTileId ? 'win-tile' : ''}
          style={{ animationDuration: `${timing.duration}ms`, animationDelay: `${timing.delays[i]}ms` }}>
          <TileView tileId={id} size="xs" />
        </span>
      ))}
    </div>
  );
}
