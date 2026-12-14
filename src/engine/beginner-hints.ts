import { evaluateWinningHand } from './scoring';
import { calculateShanten, calculateShantenFromCounts, getWaits } from './shanten';
import {
  countKinds,
  doraFromIndicator,
  isDragon,
  isRedFive,
  isSimple,
  tileIdToKind,
  TOTAL_TILE_KINDS,
  windToKind,
} from './tiles';
import type { PlayerAction, SeatObservation } from './match-types';
import type {
  TileId,
  TileKind,
  WinContext,
} from './types';

export type DangerLevel = 'safe' | 'suji' | 'danger' | 'neutral';

export interface WaitGuideItem {
  readonly kind: TileKind;
  readonly remaining: number;
  readonly hasYaku: boolean;
  readonly ronHasYaku: boolean;
  readonly sampleYakuNames: readonly string[];
}

export interface UkeireItem {
  readonly kind: TileKind;
  readonly remaining: number;
}

export interface DiscardGuide {
  readonly tileId: TileId;
  readonly kind: TileKind;
  readonly nextShanten: number;
  readonly waitDetails: readonly WaitGuideItem[];
  readonly ukeireKinds: readonly UkeireItem[];
  readonly totalRemaining: number;
  readonly isRecommended: boolean;
  readonly dangerLevel: DangerLevel;
  readonly dangerReason: string | null;
}

export interface HandGuidance {
  readonly currentShanten: number;
  readonly doraCount: number;
  readonly hasRiichiOpponent: boolean;
  readonly discardGuides: ReadonlyMap<TileId, DiscardGuide>;
  readonly recommendedTileIds: readonly TileId[];
}

export interface CallActionGuidance {
  readonly tone: 'positive' | 'caution' | 'neutral';
  readonly badge: string | null;
  readonly hint: string;
}

export function countVisibleKinds(obs: SeatObservation): number[] {
  const counts = new Array<number>(TOTAL_TILE_KINDS).fill(0);
  for (const id of obs.myHand) {
    const k = tileIdToKind(id);
    counts[k] = (counts[k] ?? 0) + 1;
  }
  for (const d of obs.doraIndicators) {
    counts[d] = (counts[d] ?? 0) + 1;
  }
  for (const seat of obs.seats) {
    for (const m of seat.melds) {
      for (const id of m.tiles) {
        const k = tileIdToKind(id);
        counts[k] = (counts[k] ?? 0) + 1;
      }
    }
    for (const disc of seat.discards) {
      if (disc.calledBySeat === null) {
        const k = tileIdToKind(disc.tileId);
        counts[k] = (counts[k] ?? 0) + 1;
      }
    }
  }
  return counts;
}

function isSujiOfDiscards(kind: TileKind, discardKinds: ReadonlySet<TileKind>): boolean {
  if (kind >= 27) return false;
  const base = Math.floor(kind / 9) * 9;
  const num = (kind % 9) + 1;
  if (num <= 3) return discardKinds.has(base + num + 2);
  if (num >= 7) return discardKinds.has(base + num - 4);
  if (num === 4) return discardKinds.has(base + 0) && discardKinds.has(base + 6);
  if (num === 5) return discardKinds.has(base + 1) && discardKinds.has(base + 7);
  if (num === 6) return discardKinds.has(base + 2) && discardKinds.has(base + 8);
  return false;
}

export function getRiichiDangerForKind(
  kind: TileKind,
  obs: SeatObservation,
  doraKinds: readonly TileKind[]
): { level: DangerLevel; reason: string | null } {
  const riichiSeats = obs.seats.filter(
    (seat) => seat.seat !== obs.mySeat && seat.isRiichi
  );
  if (riichiSeats.length === 0) {
    return { level: 'neutral', reason: null };
  }

  const discardSets = riichiSeats.map(
    (s) => new Set(s.discards.map((d) => tileIdToKind(d.tileId)))
  );

  if (discardSets.every((set) => set.has(kind))) {
    return {
      level: 'safe',
      reason: '현물 (리치자가 이미 버린 패 · 안전)',
    };
  }

  if (kind < 27 && discardSets.every((set) => isSujiOfDiscards(kind, set))) {
    return {
      level: 'suji',
      reason: '스지 (리치자 버림패 기준 비교적 안전)',
    };
  }

  const isDora = doraKinds.includes(kind);
  return {
    level: 'danger',
    reason: isDora
      ? '도라 · 리치자 무스지 (고위험)'
      : '리치자 무스지 (방총 주의)',
  };
}

function buildPreviewWinContext(
  obs: SeatObservation,
  isTsumo: boolean,
  assumeRiichi: boolean
): WinContext {
  const mySeat = obs.seats[obs.mySeat];
  return {
    isTsumo,
    isRiichi: mySeat.isRiichi || assumeRiichi,
    isDoubleRiichi: mySeat.isDoubleRiichi,
    isIppatsu: false,
    isRinshan: false,
    isChankan: false,
    isHaitei: false,
    isHoutei: false,
    isTenhou: false,
    isChiihou: false,
    roundWind: obs.roundWind,
    seatWind: mySeat.wind,
    isDealer: mySeat.isDealer,
    doraIndicators: obs.doraIndicators,
    uraDoraIndicators: [],
    honba: obs.honba,
    kyoutaku: obs.kyoutaku,
  };
}

function isYakuhaiKind(kind: TileKind, obs: SeatObservation): boolean {
  if (isDragon(kind)) return true;
  if (kind === windToKind(obs.roundWind)) return true;
  if (kind === windToKind(obs.seats[obs.mySeat].wind)) return true;
  return false;
}

export function analyzeHandGuidance(
  obs: SeatObservation,
  assumeRiichi = false
): HandGuidance {
  const mySeat = obs.seats[obs.mySeat];
  const meldCount = mySeat.melds.length;
  const doraKinds = obs.doraIndicators.map(doraFromIndicator);
  const visibleCounts = countVisibleKinds(obs);
  const hasRiichiOpponent = obs.seats.some(
    (seat) => seat.seat !== obs.mySeat && seat.isRiichi
  );

  let doraCount = 0;
  for (const id of obs.myHand) {
    const k = tileIdToKind(id);
    for (const d of doraKinds) {
      if (k === d) doraCount += 1;
    }
    if (isRedFive(id)) doraCount += 1;
  }
  for (const m of mySeat.melds) {
    for (const id of m.tiles) {
      const k = tileIdToKind(id);
      for (const d of doraKinds) {
        if (k === d) doraCount += 1;
      }
      if (isRedFive(id)) doraCount += 1;
    }
  }

  const currentShanten = calculateShanten(obs.myHand.map(tileIdToKind), meldCount);
  const discardGuides = new Map<TileId, DiscardGuide>();

  const legalDiscardIds = new Set<TileId>();
  for (const act of obs.legalActions) {
    if (act.type === 'discard' && act.riichi === assumeRiichi) {
      legalDiscardIds.add(act.tileId);
    }
  }

  if (obs.phaseType !== 'discard' || obs.turnSeat !== obs.mySeat || legalDiscardIds.size === 0) {
    return {
      currentShanten,
      doraCount,
      hasRiichiOpponent,
      discardGuides,
      recommendedTileIds: [],
    };
  }

  const rawEntries: Array<{ guide: DiscardGuide; tieScore: number }> = [];

  for (const tileId of obs.myHand) {
    if (!legalDiscardIds.has(tileId)) continue;
    const kind = tileIdToKind(tileId);
    const remaining13Ids = obs.myHand.filter((id) => id !== tileId);
    const remaining13Kinds = remaining13Ids.map(tileIdToKind);
    const remainingCounts = countKinds(remaining13Kinds);
    const nextShanten = calculateShantenFromCounts(remainingCounts, meldCount);

    let waitDetails: WaitGuideItem[] = [];
    let ukeireKinds: UkeireItem[] = [];
    let totalRemaining = 0;

    if (nextShanten === 0) {
      const waits = getWaits(remaining13Kinds, meldCount);
      waitDetails = waits.map((w) => {
        const rem = Math.max(0, 4 - (visibleCounts[w] ?? 0));
        totalRemaining += rem;
        // Use copy index 1 (non-red-five) so red-five bonus doesn't alter yaku existence
        const sampleWinId = w * 4 + 1;
        const ronRes = evaluateWinningHand(
          remaining13Ids,
          mySeat.melds,
          sampleWinId,
          buildPreviewWinContext(obs, false, assumeRiichi)
        );
        const tsumoRes = evaluateWinningHand(
          remaining13Ids,
          mySeat.melds,
          sampleWinId,
          buildPreviewWinContext(obs, true, assumeRiichi)
        );
        const bestRes = ronRes ?? tsumoRes;
        return {
          kind: w,
          remaining: rem,
          hasYaku: bestRes !== null,
          ronHasYaku: ronRes !== null,
          sampleYakuNames: bestRes ? bestRes.yaku.map((y) => y.name) : [],
        };
      });
    } else {
      const items: UkeireItem[] = [];
      for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
        const rem = Math.max(0, 4 - (visibleCounts[k] ?? 0));
        if (rem === 0) continue;
        remainingCounts[k] = (remainingCounts[k] ?? 0) + 1;
        const afterDrawShanten = calculateShantenFromCounts(remainingCounts, meldCount);
        remainingCounts[k] = (remainingCounts[k] ?? 0) - 1;
        if (afterDrawShanten < nextShanten) {
          items.push({ kind: k, remaining: rem });
          totalRemaining += rem;
        }
      }
      items.sort((a, b) => b.remaining - a.remaining || a.kind - b.kind);
      ukeireKinds = items;
    }

    const { level: dangerLevel, reason: dangerReason } = getRiichiDangerForKind(
      kind,
      obs,
      doraKinds
    );

    let tieScore = 0;
    if (doraKinds.includes(kind) || isRedFive(tileId)) tieScore -= 4;
    if (isYakuhaiKind(kind, obs)) tieScore -= 1;
    if (dangerLevel === 'safe') tieScore += 3;
    else if (dangerLevel === 'suji') tieScore += 1;

    rawEntries.push({
      guide: {
        tileId,
        kind,
        nextShanten,
        waitDetails,
        ukeireKinds,
        totalRemaining,
        isRecommended: false,
        dangerLevel,
        dangerReason,
      },
      tieScore,
    });
  }

  let bestShanten = Infinity;
  let bestRemaining = -1;
  let bestTie = -Infinity;

  for (const entry of rawEntries) {
    const { nextShanten, totalRemaining } = entry.guide;
    if (
      nextShanten < bestShanten ||
      (nextShanten === bestShanten &&
        (totalRemaining > bestRemaining ||
          (totalRemaining === bestRemaining && entry.tieScore > bestTie)))
    ) {
      bestShanten = nextShanten;
      bestRemaining = totalRemaining;
      bestTie = entry.tieScore;
    }
  }

  const recommendedTileIds: TileId[] = [];
  for (const entry of rawEntries) {
    const isBest =
      entry.guide.nextShanten === bestShanten &&
      entry.guide.totalRemaining === bestRemaining &&
      entry.tieScore === bestTie;
    const finalized: DiscardGuide = {
      ...entry.guide,
      isRecommended: isBest,
    };
    discardGuides.set(finalized.tileId, finalized);
    if (isBest) {
      recommendedTileIds.push(finalized.tileId);
    }
  }

  return {
    currentShanten,
    doraCount,
    hasRiichiOpponent,
    discardGuides,
    recommendedTileIds,
  };
}

export function analyzeCallActionGuidance(
  obs: SeatObservation,
  action: PlayerAction
): CallActionGuidance {
  const mySeat = obs.seats[obs.mySeat];
  const isMenzen = mySeat.melds.every((m) => m.kind === 'ankan');

  if (action.type === 'tsumo' || action.type === 'ron') {
    return {
      tone: 'positive',
      badge: '화료 가능',
      hint: '지금 바로 화료하여 점수를 얻을 수 있어요!',
    };
  }

  if (action.type === 'pass') {
    const hasRon = obs.legalActions.some((a) => a.type === 'ron');
    if (hasRon) {
      return {
        tone: 'caution',
        badge: '후리텐 주의',
        hint: '론을 넘기면 일시 후리텐이 걸려 이번 순에 론을 할 수 없어요.',
      };
    }
    return {
      tone: 'neutral',
      badge: null,
      hint: '울지 않고 내 차례까지 기다립니다.',
    };
  }

  if (action.type === 'chi' || action.type === 'pon' || action.type === 'minkan') {
    const calledKind =
      obs.discardedTileId !== null ? tileIdToKind(obs.discardedTileId) : null;

    if (
      (action.type === 'pon' || action.type === 'minkan') &&
      calledKind !== null &&
      isYakuhaiKind(calledKind, obs)
    ) {
      return {
        tone: 'positive',
        badge: '역패 확정',
        hint: '역패가 완성되어 울어도 화료(1판 이상)할 수 있어요.',
      };
    }

    const remainingAfterCall = (() => {
      if (action.type === 'chi' || action.type === 'pon') {
        const used = new Set(action.tiles);
        return obs.myHand.filter((id) => !used.has(id)).map(tileIdToKind);
      }
      if (calledKind !== null) {
        return obs.myHand
          .filter((id) => tileIdToKind(id) !== calledKind)
          .map(tileIdToKind);
      }
      return obs.myHand.map(tileIdToKind);
    })();

    const allSimples =
      calledKind !== null &&
      isSimple(calledKind) &&
      remainingAfterCall.every(isSimple) &&
      mySeat.melds.every((m) => m.tiles.every((id) => isSimple(tileIdToKind(id))));

    if (allSimples) {
      return {
        tone: 'positive',
        badge: '탕야오 가능',
        hint: '모두 2~8 숫자패라 울어도 탕야오(1판)로 날 수 있어요.',
      };
    }

    if (isMenzen) {
      return {
        tone: 'caution',
        badge: '멘젠 깨짐',
        hint: '울면 리치를 못 걸어요. 탕야오·역패 같은 역이 없으면 날 수 없으니 주의하세요.',
      };
    }

    return {
      tone: 'neutral',
      badge: null,
      hint: '몸통을 완성해 텐파이에 한 걸음 가까워집니다.',
    };
  }

  if (action.type === 'ankan' || action.type === 'kakan') {
    return {
      tone: 'neutral',
      badge: '도라 증가',
      hint: '깡을 하면 새 도라가 열리고 왕패에서 1장을 보충합니다.',
    };
  }

  if (action.type === 'kyuushu') {
    return {
      tone: 'neutral',
      badge: '유국 선택',
      hint: '1·9·자패가 9종 이상일 때 이 국을 무승부로 다시 시작할 수 있어요.',
    };
  }

  return {
    tone: 'neutral',
    badge: null,
    hint: '',
  };
}
