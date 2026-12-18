export type Suit = 'm' | 'p' | 's' | 'z';

/** 0..33 representing 1m..9m, 1p..9p, 1s..9s, E, S, W, N, Haku, Hatsu, Chun */
export type TileKind = number;

/** 0..135 representing each physical tile (4 copies per kind) */
export type TileId = number;

export type Wind = 'east' | 'south' | 'west' | 'north';

export type SeatIndex = 0 | 1 | 2 | 3;

export type Meld =
  | {
      readonly kind: 'chi';
      readonly tiles: readonly [TileId, TileId, TileId];
      readonly calledTileId: TileId;
      readonly fromRelative: 3; // 상가
    }
  | {
      readonly kind: 'pon';
      readonly tiles: readonly [TileId, TileId, TileId];
      readonly calledTileId: TileId;
      readonly fromRelative: 1 | 2 | 3;
    }
  | {
      readonly kind: 'minkan';
      readonly tiles: readonly [TileId, TileId, TileId, TileId];
      readonly calledTileId: TileId;
      readonly fromRelative: 1 | 2 | 3;
    }
  | {
      readonly kind: 'kakan';
      readonly tiles: readonly [TileId, TileId, TileId, TileId];
      readonly calledTileId: TileId;
      readonly addedTileId: TileId;
      readonly fromRelative: 1 | 2 | 3;
    }
  | {
      readonly kind: 'ankan';
      readonly tiles: readonly [TileId, TileId, TileId, TileId];
    };

export type WaitType = 'ryanmen' | 'shanpon' | 'kanchan' | 'penchan' | 'tanki';

export type DecomposedMeld =
  | {
      readonly type: 'shuntsu';
      readonly firstKind: TileKind;
      readonly isOpen: boolean;
    }
  | {
      readonly type: 'koutsu';
      readonly tileKind: TileKind;
      readonly isOpen: boolean;
    }
  | {
      readonly type: 'kantsu';
      readonly tileKind: TileKind;
      readonly isOpen: boolean;
    };

export interface StandardDecomposition {
  readonly form: 'standard';
  readonly pairKind: TileKind;
  readonly melds: readonly DecomposedMeld[];
  readonly waitType: WaitType;
  readonly winningMeldIndex: number | null; // null if tanki wait
}

export interface ChiitoitsuDecomposition {
  readonly form: 'chiitoitsu';
  readonly pairs: readonly TileKind[];
}

export interface KokushiDecomposition {
  readonly form: 'kokushi';
  readonly pairKind: TileKind;
}

export type HandDecomposition =
  | StandardDecomposition
  | ChiitoitsuDecomposition
  | KokushiDecomposition;

export interface WinContext {
  readonly seatWind: Wind;
  readonly roundWind: Wind;
  readonly isTsumo: boolean;
  readonly isRiichi: boolean;
  readonly isDoubleRiichi: boolean;
  readonly isIppatsu: boolean;
  readonly isRinshan: boolean;
  readonly isChankan: boolean;
  readonly isHaitei: boolean;
  readonly isHoutei: boolean;
  readonly isTenhou: boolean;
  readonly isChiihou: boolean;
  readonly doraIndicators: readonly TileKind[];
  readonly uraDoraIndicators: readonly TileKind[];
  readonly honba: number;
  readonly kyoutaku: number;
  readonly isDealer: boolean;
}

export type YakuId =
  | 'tenhou' | 'chiihou' | 'kokushi' | 'tsuuiisou'
  | 'suuankou' | 'daisangen' | 'daisuushii' | 'shousuushii'
  | 'ryuuiisou' | 'chinroutou' | 'chuuren' | 'suukantsu'
  | 'double_riichi' | 'riichi' | 'ippatsu' | 'menzen_tsumo'
  | 'rinshan' | 'chankan' | 'haitei' | 'houtei'
  | 'chiitoitsu' | 'tanyao' | 'honroutou' | 'honitsu'
  | 'chinitsu' | 'pinfu' | 'ryanpeikou' | 'iipeikou'
  | 'yakuhai_haku' | 'yakuhai_hatsu' | 'yakuhai_chun' | 'yakuhai_seat'
  | 'yakuhai_round' | 'sanshoku_doujun' | 'ittsu' | 'toitoi'
  | 'sanankou' | 'sanshoku_doukou' | 'sankantsu' | 'shousangen'
  | 'junchan' | 'chanta';

export interface YakuEntry {
  readonly id: YakuId;
  readonly name: string;
  readonly han: number;
  readonly yakuman: number;
}

export interface ScorePayments {
  readonly ron: number | null;
  readonly tsumoDealer: number | null;
  readonly tsumoNonDealer: number | null;
  readonly totalFromLosers: number;
  readonly totalWithExtras: number;
}

export interface HandScoreResult {
  readonly yaku: readonly YakuEntry[];
  readonly han: number;
  readonly fu: number;
  readonly dora: number;
  readonly redDora: number;
  readonly uraDora: number;
  readonly yakumanCount: number;
  readonly basePoints: number;
  readonly limitLabel: string | null;
  readonly payments: ScorePayments;
  readonly decomposition: HandDecomposition;
}
