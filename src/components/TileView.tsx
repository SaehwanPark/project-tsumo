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
  readonly size?: 'sm' | 'md' | 'lg';
  readonly interactive?: boolean;
  readonly disabled?: boolean;
  readonly onClick?: () => void;
  readonly onHover?: (kind: TileKind | null) => void;
  readonly onHoverTileId?: (tileId: TileId | null) => void;
}

const HONOR_GLYPHS: readonly string[] = ['東', '南', '西', '北', '白', '發', '中'];
const KANJI_NUMS: readonly string[] = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

function renderPinDots(num: number, isRed: boolean): ReactElement {
  const positions: Record<number, Array<[number, number, string]>> = {
    1: [[50, 50, '#c0392b']],
    2: [[50, 26, '#1f4e78'], [50, 74, '#1f4e78']],
    3: [[26, 24, '#1f4e78'], [50, 50, '#c0392b'], [74, 76, '#1f4e78']],
    4: [[30, 28, '#1f4e78'], [70, 28, '#1f4e78'], [30, 72, '#1f4e78'], [70, 72, '#1f4e78']],
    5: [[26, 26, '#1f4e78'], [74, 26, '#1f4e78'], [50, 50, '#c0392b'], [26, 74, '#1f4e78'], [74, 74, '#1f4e78']],
    6: [[30, 22, '#1b7a43'], [70, 22, '#1b7a43'], [30, 52, '#c0392b'], [70, 52, '#c0392b'], [30, 78, '#c0392b'], [70, 78, '#c0392b']],
    7: [[24, 20, '#1b7a43'], [50, 26, '#1b7a43'], [76, 32, '#1b7a43'], [30, 56, '#c0392b'], [70, 56, '#c0392b'], [30, 80, '#c0392b'], [70, 80, '#c0392b']],
    8: [[30, 18, '#1f4e78'], [70, 18, '#1f4e78'], [30, 40, '#1f4e78'], [70, 40, '#1f4e78'], [30, 62, '#1f4e78'], [70, 62, '#1f4e78'], [30, 84, '#1f4e78'], [70, 84, '#1f4e78']],
    9: [[22, 20, '#1f4e78'], [50, 20, '#1f4e78'], [78, 20, '#1f4e78'], [22, 50, '#c0392b'], [50, 50, '#c0392b'], [78, 50, '#c0392b'], [22, 80, '#1b7a43'], [50, 80, '#1b7a43'], [78, 80, '#1b7a43']],
  };
  const dots = positions[num] ?? [];
  const r = num === 1 ? 24 : num >= 6 ? 9 : 11;
  return (
    <svg viewBox="0 0 100 100" className="tile-svg" aria-hidden="true">
      {dots.map(([cx, cy, color], idx) => (
        <circle
          key={idx}
          cx={cx}
          cy={cy}
          r={r}
          fill={isRed ? '#c0392b' : color}
          stroke="#ffffff"
          strokeWidth="2"
        />
      ))}
    </svg>
  );
}

function renderTileFace(kind: TileKind, isRed: boolean): ReactElement {
  const suit = kindToSuit(kind);
  const num = kindToNumber(kind);

  if (suit === 'm') {
    return (
      <div className={`tile-face tile-man ${isRed ? 'tile-red' : ''}`}>
        <span className="tile-top">{KANJI_NUMS[num]}</span>
        <span className="tile-bottom">萬</span>
      </div>
    );
  }
  if (suit === 'p') {
    return <div className="tile-face tile-pin">{renderPinDots(num, isRed)}</div>;
  }
  if (suit === 's') {
    const color = isRed ? '#c0392b' : '#1b7a43';
    return (
      <div className="tile-face tile-sou" style={{ color }}>
        <span className="tile-sou-num">{num === 1 ? '鳥' : num}</span>
        <span className="tile-sou-sub">{num === 1 ? '1삭' : '索'}</span>
      </div>
    );
  }
  const glyph = HONOR_GLYPHS[kind - 27] ?? '?';
  const honorClass =
    kind === 31
      ? 'honor-haku'
      : kind === 32
        ? 'honor-hatsu'
        : kind === 33
          ? 'honor-chun'
          : 'honor-wind';
  return (
    <div className={`tile-face tile-honor ${honorClass}`}>
      {kind === 31 ? <span className="haku-frame" aria-hidden="true" /> : <span>{glyph}</span>}
    </div>
  );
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
    return <span className={`tile tile-${size} tile-back`} aria-hidden="true" />;
  }

  const resolvedKind = tileId !== undefined ? tileIdToKind(tileId) : (kindProp ?? 0);
  const red = tileId !== undefined ? isRedFive(tileId) : false;
  const label = tileId !== undefined ? tileIdToLabel(tileId) : tileKindToLabel(resolvedKind);
  const shortAssist = tileKindToLabel(resolvedKind);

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

  const overlays = (
    <>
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
        {renderTileFace(resolvedKind, red)}
        {overlays}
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
      {renderTileFace(resolvedKind, red)}
      {overlays}
    </span>
  );
}
