import type { CSSProperties, ReactElement } from 'react';
import {
  isRedFive,
  kindToNumber,
  kindToSuit,
  tileIdToKind,
  tileIdToLabel,
  tileKindToLabel,
  type DangerLevel,
  type TileId,
  type TileKind,
} from '../engine';

interface TileViewProps {
  readonly tileId?: TileId;
  readonly kind?: TileKind;
  readonly faceDown?: boolean;
  readonly selected?: boolean;
  readonly highlighted?: boolean;
  readonly isDrawn?: boolean;
  readonly isTsumogiri?: boolean;
  readonly isRiichi?: boolean;
  readonly isDora?: boolean;
  readonly recommended?: boolean;
  readonly dangerLevel?: DangerLevel;
  readonly showAssistLabel?: boolean;
  readonly size?: 'xs' | 'sm' | 'md' | 'lg';
  readonly interactive?: boolean;
  readonly disabled?: boolean;
  readonly onClick?: () => void;
  readonly onHover?: (kind: TileKind | null) => void;
  readonly onHoverTileId?: (tileId: TileId | null) => void;
}

const HONOR_FILENAMES: readonly string[] = [
  'Ton',
  'Nan',
  'Shaa',
  'Pei',
  'Haku',
  'Hatsu',
  'Chun',
];

function getTileSvgPath(kind: TileKind, isRed: boolean): string {
  const suit = kindToSuit(kind);
  const num = kindToNumber(kind);
  if (suit === 'm') {
    return `/tiles/Man${num}${isRed && num === 5 ? '-Dora' : ''}.svg`;
  }
  if (suit === 'p') {
    return `/tiles/Pin${num}${isRed && num === 5 ? '-Dora' : ''}.svg`;
  }
  if (suit === 's') {
    return `/tiles/Sou${num}${isRed && num === 5 ? '-Dora' : ''}.svg`;
  }
  const honor = HONOR_FILENAMES[kind - 27] ?? 'Haku';
  return `/tiles/${honor}.svg`;
}

export function TileView({
  tileId,
  kind: kindProp,
  faceDown = false,
  selected = false,
  highlighted = false,
  isDrawn = false,
  isTsumogiri = false,
  isRiichi = false,
  isDora = false,
  recommended = false,
  dangerLevel = 'neutral',
  showAssistLabel = false,
  size = 'md',
  interactive = false,
  disabled = false,
  onClick,
  onHover,
  onHoverTileId,
}: TileViewProps): ReactElement {
  if (faceDown) {
    return (
      <span className={`tile tile-${size} tile-back`} aria-hidden="true">
        <span className="tile-back-inner" />
      </span>
    );
  }

  const resolvedKind = tileId !== undefined ? tileIdToKind(tileId) : (kindProp ?? 0);
  const red = tileId !== undefined ? isRedFive(tileId) : false;
  const label = tileId !== undefined ? tileIdToLabel(tileId) : tileKindToLabel(resolvedKind);
  const shortAssist = tileKindToLabel(resolvedKind);
  const svgSrc = getTileSvgPath(resolvedKind, red);

  const classes = [
    'tile',
    `tile-${size}`,
    selected ? 'tile-selected' : '',
    highlighted ? 'tile-highlighted' : '',
    isDrawn ? 'tile-drawn' : '',
    isTsumogiri ? 'tile-tsumogiri' : '',
    isRiichi ? 'tile-riichi' : '',
    isDora ? 'tile-dora' : '',
    recommended ? 'tile-recommended' : '',
    dangerLevel !== 'neutral' ? `tile-danger-${dangerLevel}` : '',
    interactive ? 'tile-interactive' : '',
    disabled ? 'tile-disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const style: CSSProperties | undefined = isRiichi ? { transform: 'rotate(90deg)' } : undefined;

  const faceContent = (
    <>
      <img
        src={svgSrc}
        alt=""
        className="tile-artwork"
        draggable={false}
        aria-hidden="true"
      />
      {recommended && (
        <span className="tile-tag tile-tag-rec" aria-hidden="true" title="효율 추천">
          ▲
        </span>
      )}
      {isDora && size === 'lg' && (
        <span className="tile-tag tile-tag-dora" aria-hidden="true">
          도
        </span>
      )}
      {dangerLevel === 'safe' && (
        <span className="tile-tag tile-tag-safe" aria-hidden="true">
          안
        </span>
      )}
      {dangerLevel === 'danger' && (
        <span className="tile-tag tile-tag-danger" aria-hidden="true">
          위
        </span>
      )}
      {showAssistLabel && size === 'lg' && (
        <span className="tile-assist-label" aria-hidden="true">
          {shortAssist}
        </span>
      )}
    </>
  );

  if (interactive) {
    return (
      <button
        type="button"
        className={classes}
        style={style}
        aria-label={label}
        aria-pressed={selected}
        title={label}
        disabled={disabled}
        onClick={onClick}
        onMouseEnter={() => {
          onHover?.(resolvedKind);
          if (tileId !== undefined) onHoverTileId?.(tileId);
        }}
        onMouseLeave={() => {
          onHover?.(null);
          onHoverTileId?.(null);
        }}
        onFocus={() => {
          onHover?.(resolvedKind);
          if (tileId !== undefined) onHoverTileId?.(tileId);
        }}
        onBlur={() => {
          onHover?.(null);
          onHoverTileId?.(null);
        }}
      >
        {faceContent}
      </button>
    );
  }

  return (
    <span
      className={classes}
      style={style}
      aria-label={label}
      title={label}
      onMouseEnter={() => onHover?.(resolvedKind)}
      onMouseLeave={() => onHover?.(null)}
    >
      {faceContent}
    </span>
  );
}
