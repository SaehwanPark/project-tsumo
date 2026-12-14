import { decomposeWinningHand } from './hand-decompose';
import {
  doraFromIndicator,
  isDragon,
  isRedFive,
  isTerminalOrHonor,
  tileIdToKind,
  windToKind,
} from './tiles';
import type {
  HandDecomposition,
  HandScoreResult,
  Meld,
  ScorePayments,
  TileId,
  TileKind,
  WinContext,
} from './types';
import { evaluateYaku, isPinfuDecomposition } from './yaku';

function ceilTo100(value: number): number {
  return Math.ceil(value / 100) * 100;
}

export function calculateFu(
  decomp: HandDecomposition,
  ctx: WinContext,
  isMenzen: boolean
): number {
  if (decomp.form === 'chiitoitsu') return 25;
  if (decomp.form === 'kokushi') return 30;

  const isPinfu = isPinfuDecomposition(decomp, ctx, isMenzen);
  if (isPinfu && ctx.isTsumo) return 20;

  let fu = 20;
  if (isMenzen && !ctx.isTsumo) {
    fu += 10;
  }
  if (ctx.isTsumo && !isPinfu) {
    fu += 2;
  }
  if (
    decomp.waitType === 'kanchan' ||
    decomp.waitType === 'penchan' ||
    decomp.waitType === 'tanki'
  ) {
    fu += 2;
  }

  // Pair fu
  if (isDragon(decomp.pairKind)) fu += 2;
  if (decomp.pairKind === windToKind(ctx.seatWind)) fu += 2;
  if (decomp.pairKind === windToKind(ctx.roundWind)) fu += 2;

  // Meld fu
  for (const m of decomp.melds) {
    if (m.type === 'shuntsu') continue;
    const base = m.type === 'kantsu' ? 8 : 2;
    const closedMult = m.isOpen ? 1 : 2;
    const termMult = isTerminalOrHonor(m.tileKind) ? 2 : 1;
    fu += base * closedMult * termMult;
  }

  // Open pinfu-shape ron (20 fu) bumps to 30 fu
  if (fu === 20 && !isMenzen && !ctx.isTsumo) {
    return 30;
  }

  return Math.ceil(fu / 10) * 10;
}

function calculateBasePoints(
  han: number,
  fu: number,
  yakumanCount: number
): { basePoints: number; limitLabel: string | null } {
  if (yakumanCount > 0) {
    const label = yakumanCount > 1 ? `${yakumanCount}배 역만` : '역만';
    return { basePoints: 8000 * yakumanCount, limitLabel: label };
  }
  if (han >= 13) return { basePoints: 8000, limitLabel: '헤아림 역만' };
  if (han >= 11) return { basePoints: 6000, limitLabel: '삼배만' };
  if (han >= 8) return { basePoints: 4000, limitLabel: '배만' };
  if (han >= 6) return { basePoints: 3000, limitLabel: '하네만' };
  if (han === 5) return { basePoints: 2000, limitLabel: '만관' };

  const raw = fu * Math.pow(2, 2 + han);
  if (raw >= 2000) {
    return { basePoints: 2000, limitLabel: '만관' };
  }
  return { basePoints: raw, limitLabel: null };
}

export function calculatePayments(
  basePoints: number,
  ctx: WinContext
): ScorePayments {
  const honbaTotal = ctx.honba * 300;
  const kyoutakuTotal = ctx.kyoutaku * 1000;

  if (!ctx.isTsumo) {
    const ron = ceilTo100(basePoints * (ctx.isDealer ? 6 : 4));
    return {
      ron,
      tsumoDealer: null,
      tsumoNonDealer: null,
      totalFromLosers: ron,
      totalWithExtras: ron + honbaTotal + kyoutakuTotal,
    };
  }

  if (ctx.isDealer) {
    const each = ceilTo100(basePoints * 2);
    const totalFromLosers = each * 3;
    return {
      ron: null,
      tsumoDealer: null,
      tsumoNonDealer: each,
      totalFromLosers,
      totalWithExtras: totalFromLosers + honbaTotal + kyoutakuTotal,
    };
  }

  const dealerPay = ceilTo100(basePoints * 2);
  const nonDealerPay = ceilTo100(basePoints);
  const totalFromLosers = dealerPay + nonDealerPay * 2;
  return {
    ron: null,
    tsumoDealer: dealerPay,
    tsumoNonDealer: nonDealerPay,
    totalFromLosers,
    totalWithExtras: totalFromLosers + honbaTotal + kyoutakuTotal,
  };
}

function countDora(
  allTileIds: readonly TileId[],
  indicators: readonly TileKind[]
): number {
  const doraKinds = indicators.map(doraFromIndicator);
  let total = 0;
  for (const id of allTileIds) {
    const kind = tileIdToKind(id);
    for (const d of doraKinds) {
      if (kind === d) total += 1;
    }
  }
  return total;
}

export function evaluateWinningHand(
  closedTilesWithoutWin: readonly TileId[],
  openMelds: readonly Meld[],
  winTileId: TileId,
  ctx: WinContext
): HandScoreResult | null {
  const closedWithWin = [...closedTilesWithoutWin, winTileId];
  const closedKindsWithWin = closedWithWin.map(tileIdToKind);
  const winKind = tileIdToKind(winTileId);
  const isMenzen = openMelds.every((m) => m.kind === 'ankan');

  const decompositions = decomposeWinningHand(
    closedKindsWithWin,
    openMelds,
    winKind,
    ctx.isTsumo
  );
  if (decompositions.length === 0) return null;

  const allTileIds: TileId[] = [
    ...closedWithWin,
    ...openMelds.flatMap((m) => m.tiles),
  ];

  const dora = countDora(allTileIds, ctx.doraIndicators);
  const redDora = allTileIds.filter(isRedFive).length;
  const uraDora = ctx.isRiichi || ctx.isDoubleRiichi
    ? countDora(allTileIds, ctx.uraDoraIndicators)
    : 0;

  let best: HandScoreResult | null = null;

  for (const decomp of decompositions) {
    const yaku = evaluateYaku(decomp, ctx, isMenzen);
    if (yaku.length === 0) continue; // 1판 이상 역 필수 (도라만으로는 화료 불가)

    const yakumanCount = yaku.reduce((sum, y) => sum + y.yakuman, 0);
    const yakuHan = yaku.reduce((sum, y) => sum + y.han, 0);
    const han = yakumanCount > 0 ? 0 : yakuHan + dora + redDora + uraDora;
    const fu = calculateFu(decomp, ctx, isMenzen);
    const { basePoints, limitLabel } = calculateBasePoints(han, fu, yakumanCount);
    const payments = calculatePayments(basePoints, ctx);

    const candidate: HandScoreResult = {
      yaku,
      han,
      fu,
      dora: yakumanCount > 0 ? 0 : dora,
      redDora: yakumanCount > 0 ? 0 : redDora,
      uraDora: yakumanCount > 0 ? 0 : uraDora,
      yakumanCount,
      basePoints,
      limitLabel,
      payments,
      decomposition: decomp,
    };

    if (
      best === null ||
      candidate.payments.totalFromLosers > best.payments.totalFromLosers ||
      (candidate.payments.totalFromLosers === best.payments.totalFromLosers &&
        (candidate.han > best.han ||
          (candidate.han === best.han && candidate.fu > best.fu)))
    ) {
      best = candidate;
    }
  }

  return best;
}
