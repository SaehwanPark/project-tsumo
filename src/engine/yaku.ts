import {
  isDragon,
  isGreenTile,
  isHonor,
  isSimple,
  isTerminal,
  isTerminalOrHonor,
  kindToNumber,
  kindToSuit,
  windToKind,
  windToLabelKo,
} from './tiles';
import type {
  DecomposedMeld,
  HandDecomposition,
  StandardDecomposition,
  TileKind,
  WinContext,
  YakuEntry,
} from './types';

function allKindsFromStandard(d: StandardDecomposition): TileKind[] {
  const kinds: TileKind[] = [d.pairKind, d.pairKind];
  for (const m of d.melds) {
    if (m.type === 'shuntsu') {
      kinds.push(m.firstKind, m.firstKind + 1, m.firstKind + 2);
    } else if (m.type === 'koutsu') {
      kinds.push(m.tileKind, m.tileKind, m.tileKind);
    } else {
      kinds.push(m.tileKind, m.tileKind, m.tileKind, m.tileKind);
    }
  }
  return kinds;
}

function isTripletOrQuad(m: DecomposedMeld): m is Exclude<DecomposedMeld, { type: 'shuntsu' }> {
  return m.type === 'koutsu' || m.type === 'kantsu';
}

function checkChuuren(kinds: readonly TileKind[]): boolean {
  const suits = new Set(kinds.map(kindToSuit));
  if (suits.size !== 1) return false;
  const suit = kinds[0] !== undefined ? kindToSuit(kinds[0]) : 'z';
  if (suit === 'z') return false;
  const numCounts = new Array<number>(10).fill(0);
  for (const k of kinds) {
    const n = kindToNumber(k);
    numCounts[n] = (numCounts[n] ?? 0) + 1;
  }
  if ((numCounts[1] ?? 0) < 3 || (numCounts[9] ?? 0) < 3) return false;
  for (let n = 2; n <= 8; n += 1) {
    if ((numCounts[n] ?? 0) < 1) return false;
  }
  return true;
}

function evaluateYakuman(
  decomp: HandDecomposition,
  ctx: WinContext,
  isMenzen: boolean
): YakuEntry[] {
  const yaku: YakuEntry[] = [];

  if (ctx.isTenhou) {
    yaku.push({ id: 'tenhou', name: '천화', han: 0, yakuman: 1 });
  }
  if (ctx.isChiihou) {
    yaku.push({ id: 'chiihou', name: '지화', han: 0, yakuman: 1 });
  }
  if (decomp.form === 'kokushi') {
    yaku.push({ id: 'kokushi', name: '국사무쌍', han: 0, yakuman: 1 });
    return yaku;
  }
  if (decomp.form === 'chiitoitsu') {
    const allHonors = decomp.pairs.every(isHonor);
    if (allHonors) {
      yaku.push({ id: 'tsuuiisou', name: '자일색', han: 0, yakuman: 1 });
    }
    return yaku;
  }

  const kinds = allKindsFromStandard(decomp);
  const triplets = decomp.melds.filter(isTripletOrQuad);
  const closedTriplets = triplets.filter((m) => !m.isOpen);
  const quads = decomp.melds.filter((m) => m.type === 'kantsu');

  if (isMenzen && closedTriplets.length === 4) {
    yaku.push({ id: 'suuankou', name: '사암각', han: 0, yakuman: 1 });
  }

  const dragonTriplets = triplets.filter((m) => isDragon(m.tileKind));
  if (dragonTriplets.length === 3) {
    yaku.push({ id: 'daisangen', name: '대삼원', han: 0, yakuman: 1 });
  }

  const windTriplets = triplets.filter((m) => m.tileKind >= 27 && m.tileKind <= 30);
  if (windTriplets.length === 4) {
    yaku.push({ id: 'daisuushii', name: '대사희', han: 0, yakuman: 1 });
  } else if (windTriplets.length === 3 && decomp.pairKind >= 27 && decomp.pairKind <= 30) {
    yaku.push({ id: 'shousuushii', name: '소사희', han: 0, yakuman: 1 });
  }

  if (kinds.every(isHonor)) {
    yaku.push({ id: 'tsuuiisou', name: '자일색', han: 0, yakuman: 1 });
  }
  if (kinds.every(isGreenTile)) {
    yaku.push({ id: 'ryuuiisou', name: '녹일색', han: 0, yakuman: 1 });
  }
  if (kinds.every(isTerminal)) {
    yaku.push({ id: 'chinroutou', name: '청노두', han: 0, yakuman: 1 });
  }
  if (isMenzen && checkChuuren(kinds)) {
    yaku.push({ id: 'chuuren', name: '구련보등', han: 0, yakuman: 1 });
  }
  if (quads.length === 4) {
    yaku.push({ id: 'suukantsu', name: '사깡즈', han: 0, yakuman: 1 });
  }

  return yaku;
}

function addSituationalYaku(yaku: YakuEntry[], ctx: WinContext, isMenzen: boolean): void {
  if (ctx.isDoubleRiichi) {
    yaku.push({ id: 'double_riichi', name: '더블 리치', han: 2, yakuman: 0 });
  } else if (ctx.isRiichi) {
    yaku.push({ id: 'riichi', name: '리치', han: 1, yakuman: 0 });
  }
  if (ctx.isIppatsu) {
    yaku.push({ id: 'ippatsu', name: '일발', han: 1, yakuman: 0 });
  }
  if (isMenzen && ctx.isTsumo) {
    yaku.push({ id: 'menzen_tsumo', name: '멘젠쯔모', han: 1, yakuman: 0 });
  }
  if (ctx.isRinshan) {
    yaku.push({ id: 'rinshan', name: '영상개화', han: 1, yakuman: 0 });
  }
  if (ctx.isChankan) {
    yaku.push({ id: 'chankan', name: '창깡', han: 1, yakuman: 0 });
  }
  if (ctx.isHaitei) {
    yaku.push({ id: 'haitei', name: '해저로월', han: 1, yakuman: 0 });
  }
  if (ctx.isHoutei) {
    yaku.push({ id: 'houtei', name: '하저로어', han: 1, yakuman: 0 });
  }
}

function checkSanshokuDoujun(melds: readonly DecomposedMeld[]): boolean {
  const shuntsu = melds.filter((m): m is Extract<DecomposedMeld, { type: 'shuntsu' }> => m.type === 'shuntsu');
  const byNum = new Map<number, Set<string>>();
  for (const s of shuntsu) {
    const num = kindToNumber(s.firstKind);
    const suit = kindToSuit(s.firstKind);
    const set = byNum.get(num) ?? new Set<string>();
    set.add(suit);
    byNum.set(num, set);
  }
  for (const set of byNum.values()) {
    if (set.has('m') && set.has('p') && set.has('s')) return true;
  }
  return false;
}

function checkSanshokuDoukou(melds: readonly DecomposedMeld[]): boolean {
  const triplets = melds.filter(isTripletOrQuad);
  const byNum = new Map<number, Set<string>>();
  for (const t of triplets) {
    if (isHonor(t.tileKind)) continue;
    const num = kindToNumber(t.tileKind);
    const suit = kindToSuit(t.tileKind);
    const set = byNum.get(num) ?? new Set<string>();
    set.add(suit);
    byNum.set(num, set);
  }
  for (const set of byNum.values()) {
    if (set.has('m') && set.has('p') && set.has('s')) return true;
  }
  return false;
}

function checkIttsu(melds: readonly DecomposedMeld[]): boolean {
  const shuntsu = melds.filter((m): m is Extract<DecomposedMeld, { type: 'shuntsu' }> => m.type === 'shuntsu');
  for (const base of [0, 9, 18]) {
    const has123 = shuntsu.some((s) => s.firstKind === base);
    const has456 = shuntsu.some((s) => s.firstKind === base + 3);
    const has789 = shuntsu.some((s) => s.firstKind === base + 6);
    if (has123 && has456 && has789) return true;
  }
  return false;
}

export function isValuePair(
  pairKind: TileKind,
  seatWind: WinContext['seatWind'],
  roundWind: WinContext['roundWind']
): boolean {
  if (isDragon(pairKind)) return true;
  if (pairKind === windToKind(seatWind)) return true;
  if (pairKind === windToKind(roundWind)) return true;
  return false;
}

export function isPinfuDecomposition(
  decomp: StandardDecomposition,
  ctx: WinContext,
  isMenzen: boolean
): boolean {
  if (!isMenzen) return false;
  if (decomp.waitType !== 'ryanmen') return false;
  if (isValuePair(decomp.pairKind, ctx.seatWind, ctx.roundWind)) return false;
  return decomp.melds.every((m) => m.type === 'shuntsu');
}

export function evaluateYaku(
  decomp: HandDecomposition,
  ctx: WinContext,
  isMenzen: boolean
): YakuEntry[] {
  const yakuman = evaluateYakuman(decomp, ctx, isMenzen);
  if (yakuman.length > 0) {
    return yakuman;
  }

  const yaku: YakuEntry[] = [];
  addSituationalYaku(yaku, ctx, isMenzen);

  if (decomp.form === 'kokushi') {
    return yaku;
  }

  if (decomp.form === 'chiitoitsu') {
    yaku.push({ id: 'chiitoitsu', name: '치또이츠', han: 2, yakuman: 0 });
    const allKinds = decomp.pairs;
    if (allKinds.every(isSimple)) {
      yaku.push({ id: 'tanyao', name: '탕야오', han: 1, yakuman: 0 });
    }
    if (allKinds.every(isTerminalOrHonor)) {
      yaku.push({ id: 'honroutou', name: '혼노두', han: 2, yakuman: 0 });
    }
    const suits = new Set(allKinds.map(kindToSuit));
    const hasHonor = suits.delete('z');
    if (suits.size === 1) {
      if (hasHonor) {
        yaku.push({ id: 'honitsu', name: '혼일색', han: 3, yakuman: 0 });
      } else {
        yaku.push({ id: 'chinitsu', name: '청일색', han: 6, yakuman: 0 });
      }
    }
    return yaku;
  }

  // Standard decomposition
  const kinds = allKindsFromStandard(decomp);
  const melds = decomp.melds;
  const triplets = melds.filter(isTripletOrQuad);
  const shuntsu = melds.filter((m): m is Extract<DecomposedMeld, { type: 'shuntsu' }> => m.type === 'shuntsu');
  const closedTriplets = triplets.filter((m) => !m.isOpen);
  const quads = melds.filter((m) => m.type === 'kantsu');

  // Tanyao
  if (kinds.every(isSimple)) {
    yaku.push({ id: 'tanyao', name: '탕야오', han: 1, yakuman: 0 });
  }

  // Pinfu
  if (isPinfuDecomposition(decomp, ctx, isMenzen)) {
    yaku.push({ id: 'pinfu', name: '핑후', han: 1, yakuman: 0 });
  }

  // Iipeikou / Ryanpeikou
  if (isMenzen) {
    const seqCounts = new Map<TileKind, number>();
    for (const s of shuntsu) {
      seqCounts.set(s.firstKind, (seqCounts.get(s.firstKind) ?? 0) + 1);
    }
    let pairCount = 0;
    for (const c of seqCounts.values()) {
      pairCount += Math.floor(c / 2);
    }
    if (pairCount === 2) {
      yaku.push({ id: 'ryanpeikou', name: '량페코', han: 3, yakuman: 0 });
    } else if (pairCount === 1) {
      yaku.push({ id: 'iipeikou', name: '이페코', han: 1, yakuman: 0 });
    }
  }

  // Yakuhai
  const seatWindKind = windToKind(ctx.seatWind);
  const roundWindKind = windToKind(ctx.roundWind);
  for (const t of triplets) {
    if (t.tileKind === 31) yaku.push({ id: 'yakuhai_haku', name: '역패(백)', han: 1, yakuman: 0 });
    if (t.tileKind === 32) yaku.push({ id: 'yakuhai_hatsu', name: '역패(발)', han: 1, yakuman: 0 });
    if (t.tileKind === 33) yaku.push({ id: 'yakuhai_chun', name: '역패(중)', han: 1, yakuman: 0 });
    if (t.tileKind === seatWindKind) {
      yaku.push({
        id: 'yakuhai_seat',
        name: `자풍(${windToLabelKo(ctx.seatWind)})`,
        han: 1,
        yakuman: 0,
      });
    }
    if (t.tileKind === roundWindKind) {
      yaku.push({
        id: 'yakuhai_round',
        name: `장풍(${windToLabelKo(ctx.roundWind)})`,
        han: 1,
        yakuman: 0,
      });
    }
  }

  // Sanshoku Doujun
  if (checkSanshokuDoujun(melds)) {
    yaku.push({
      id: 'sanshoku_doujun',
      name: '삼색동순',
      han: isMenzen ? 2 : 1,
      yakuman: 0,
    });
  }

  // Ittsu
  if (checkIttsu(melds)) {
    yaku.push({
      id: 'ittsu',
      name: '일기통관',
      han: isMenzen ? 2 : 1,
      yakuman: 0,
    });
  }

  // Toitoi
  if (triplets.length === 4) {
    yaku.push({ id: 'toitoi', name: '또이또이', han: 2, yakuman: 0 });
  }

  // Sanankou
  if (closedTriplets.length === 3) {
    yaku.push({ id: 'sanankou', name: '산암각', han: 2, yakuman: 0 });
  }

  // Sanshoku Doukou
  if (checkSanshokuDoukou(melds)) {
    yaku.push({ id: 'sanshoku_doukou', name: '삼색동각', han: 2, yakuman: 0 });
  }

  // Sankantsu
  if (quads.length === 3) {
    yaku.push({ id: 'sankantsu', name: '산깡즈', han: 2, yakuman: 0 });
  }

  // Shousangen
  const dragonTriplets = triplets.filter((m) => isDragon(m.tileKind));
  if (dragonTriplets.length === 2 && isDragon(decomp.pairKind)) {
    yaku.push({ id: 'shousangen', name: '소삼원', han: 2, yakuman: 0 });
  }

  // Honroutou vs Chanta vs Junchan
  if (kinds.every(isTerminalOrHonor)) {
    yaku.push({ id: 'honroutou', name: '혼노두', han: 2, yakuman: 0 });
  } else {
    const groupHasTermOrHonor = (m: DecomposedMeld): boolean => {
      if (m.type === 'shuntsu') {
        const n = kindToNumber(m.firstKind);
        return n === 1 || n === 7;
      }
      return isTerminalOrHonor(m.tileKind);
    };
    const groupHasTerm = (m: DecomposedMeld): boolean => {
      if (m.type === 'shuntsu') {
        const n = kindToNumber(m.firstKind);
        return n === 1 || n === 7;
      }
      return isTerminal(m.tileKind);
    };

    if (shuntsu.length > 0) {
      if (isTerminal(decomp.pairKind) && melds.every(groupHasTerm)) {
        yaku.push({
          id: 'junchan',
          name: '준찬타',
          han: isMenzen ? 3 : 2,
          yakuman: 0,
        });
      } else if (isTerminalOrHonor(decomp.pairKind) && melds.every(groupHasTermOrHonor)) {
        yaku.push({
          id: 'chanta',
          name: '찬타',
          han: isMenzen ? 2 : 1,
          yakuman: 0,
        });
      }
    }
  }

  // Honitsu / Chinitsu
  const suits = new Set(kinds.map(kindToSuit));
  const hasHonor = suits.delete('z');
  if (suits.size === 1) {
    if (hasHonor) {
      yaku.push({
        id: 'honitsu',
        name: '혼일색',
        han: isMenzen ? 3 : 2,
        yakuman: 0,
      });
    } else {
      yaku.push({
        id: 'chinitsu',
        name: '청일색',
        han: isMenzen ? 6 : 5,
        yakuman: 0,
      });
    }
  }

  return yaku;
}
