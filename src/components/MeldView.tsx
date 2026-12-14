import type { ReactElement } from 'react';
import {
  doraFromIndicator,
  type Meld,
  type TileId,
  type TileKind,
} from '../engine';
import { TileView } from './TileView';

interface MeldViewProps {
  readonly meld: Meld;
  readonly size?: 'xs' | 'sm' | 'md';
  readonly doraIndicators?: readonly TileKind[];
  readonly onHover?: (kind: TileKind | null) => void;
}

interface PositionedTile {
  readonly tileId: TileId;
  readonly sideways: boolean;
  readonly faceDown: boolean;
  readonly kakanPair?: TileId;
}

export function buildMeldLayout(meld: Meld): readonly PositionedTile[] {
  if (meld.kind === 'ankan') {
    return meld.tiles.map((tileId, idx) => ({
      tileId,
      sideways: false,
      faceDown: idx === 0 || idx === 3,
    }));
  }

  if (meld.kind === 'kakan') {
    const others = meld.tiles.filter(
      (id) => id !== meld.calledTileId && id !== meld.addedTileId
    );
    const sidewaysEntry: PositionedTile = {
      tileId: meld.calledTileId,
      sideways: true,
      faceDown: false,
      kakanPair: meld.addedTileId,
    };
    if (meld.fromRelative === 3) {
      return [sidewaysEntry, ...others.map((tileId) => ({ tileId, sideways: false, faceDown: false }))];
    }
    if (meld.fromRelative === 2) {
      const first = others[0];
      const second = others[1];
      return [
        ...(first !== undefined ? [{ tileId: first, sideways: false, faceDown: false }] : []),
        sidewaysEntry,
        ...(second !== undefined ? [{ tileId: second, sideways: false, faceDown: false }] : []),
      ];
    }
    return [...others.map((tileId) => ({ tileId, sideways: false, faceDown: false })), sidewaysEntry];
  }

  const others = meld.tiles.filter((id) => id !== meld.calledTileId);
  const sidewaysEntry: PositionedTile = {
    tileId: meld.calledTileId,
    sideways: true,
    faceDown: false,
  };

  if (meld.fromRelative === 3) {
    return [sidewaysEntry, ...others.map((tileId) => ({ tileId, sideways: false, faceDown: false }))];
  }
  if (meld.fromRelative === 2) {
    const first = others[0];
    const rest = others.slice(1);
    return [
      ...(first !== undefined ? [{ tileId: first, sideways: false, faceDown: false }] : []),
      sidewaysEntry,
      ...rest.map((tileId) => ({ tileId, sideways: false, faceDown: false })),
    ];
  }
  return [...others.map((tileId) => ({ tileId, sideways: false, faceDown: false })), sidewaysEntry];
}

export function MeldView({
  meld,
  size = 'sm',
  doraIndicators = [],
  onHover,
}: MeldViewProps): ReactElement {
  const layout = buildMeldLayout(meld);
  const doraKinds = doraIndicators.map(doraFromIndicator);

  const hoverProp = onHover ? { onHover } : {};

  return (
    <div className="meld-group">
      {layout.map((item, idx) => {
        if (item.kakanPair !== undefined) {
          return (
            <div key={idx} className="meld-kakan-stack">
              <div className="meld-sideways-slot">
                <TileView
                  tileId={item.kakanPair}
                  size={size}
                  isDora={doraKinds.some((d) => Math.floor(item.kakanPair! / 4) === d)}
                  {...hoverProp}
                />
              </div>
              <div className="meld-sideways-slot">
                <TileView
                  tileId={item.tileId}
                  size={size}
                  isDora={doraKinds.some((d) => Math.floor(item.tileId / 4) === d)}
                  {...hoverProp}
                />
              </div>
            </div>
          );
        }

        if (item.sideways) {
          return (
            <div key={idx} className="meld-sideways-slot">
              <TileView
                tileId={item.tileId}
                size={size}
                isDora={doraKinds.some((d) => Math.floor(item.tileId / 4) === d)}
                {...hoverProp}
              />
            </div>
          );
        }

        return (
          <TileView
            key={idx}
            tileId={item.tileId}
            size={size}
            faceDown={item.faceDown}
            isDora={!item.faceDown && doraKinds.some((d) => Math.floor(item.tileId / 4) === d)}
            {...(item.faceDown ? {} : hoverProp)}
          />
        );
      })}
    </div>
  );
}
