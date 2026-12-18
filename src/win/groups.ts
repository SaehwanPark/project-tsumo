import {
  doraFromIndicator, isDragon, isRedFive, sortTileIds, tileIdToKind, windToKind,
  type Meld, type SeatObservation, type TileId, type TileKind, type WinningHand,
} from '../engine';
import type { ItemId } from './guide';

export interface TileGroup {
  readonly type: 'shuntsu' | 'koutsu' | 'kantsu' | 'pair' | 'single';
  readonly kind: TileKind;
  readonly ids: readonly TileId[];
  readonly open: boolean;
  readonly meld?: Meld['kind'];
}

// 채점기가 선택한 분해만 따른다. 론으로 완성한 각자도 부수 계산상 열릴 수
// 있으므로 isOpen으로 부로를 판별하지 않고 분해 끝의 고정 묶음을 사용한다.
export function scoredGroups(hand: WinningHand): TileGroup[] {
  const { winningTileId, concealed, melds, score } = hand;
  const d = score.decomposition;
  const winKind = tileIdToKind(winningTileId);
  const pool = [...concealed];
  function take(kinds: readonly TileKind[], winning: boolean) {
    const needs = [...kinds];
    const ids: TileId[] = [];
    if (winning) {
      const index = needs.indexOf(winKind);
      if (index < 0) throw new Error('채점 묶음에 화료패가 없습니다.');
      needs.splice(index, 1);
      ids.push(winningTileId);
    }
    for (const kind of needs) {
      const index = pool.findIndex(id => tileIdToKind(id) === kind);
      if (index < 0) throw new Error('채점 묶음과 실제 손패가 다릅니다.');
      ids.push(...pool.splice(index, 1));
    }
    return sortTileIds(ids);
  }

  if (d.form !== 'standard') {
    const kinds = d.form === 'chiitoitsu' ? d.pairs :
      [...new Set([...concealed, winningTileId].map(tileIdToKind))].sort((a, b) => a - b);
    return kinds.map(kind => {
      const pair = d.form === 'chiitoitsu' || d.pairKind === kind;
      return { type: pair ? 'pair' : 'single', kind, open: false,
        ids: take(pair ? [kind, kind] : [kind], kind === winKind) };
    });
  }

  const groups: TileGroup[] = d.melds.map((m, i) => {
    const kind = m.type === 'shuntsu' ? m.firstKind : m.tileKind;
    const fixed = melds[i - (d.melds.length - melds.length)];
    const base = { type: m.type, kind, open: m.isOpen };
    if (fixed) return { ...base, ids: sortTileIds(fixed.tiles), meld: fixed.kind };
    const kinds = m.type === 'shuntsu' ? [kind, kind + 1, kind + 2] : [kind, kind, kind];
    return { ...base, ids: take(kinds, i === d.winningMeldIndex) };
  });
  groups.push({ type: 'pair', kind: d.pairKind, open: false,
    ids: take([d.pairKind, d.pairKind], d.winningMeldIndex === null) });
  return groups;
}

function threeGroups(groups: readonly TileGroup[], bases: readonly number[], step: number) {
  for (const base of bases) {
    const found = [base, base + step, base + step * 2].flatMap(kind =>
      groups.filter(group => group.kind === kind).slice(0, 1));
    if (found.length === 3) return found;
  }
  return [];
}

function matchingGroups(id: ItemId, groups: readonly TileGroup[], seatWind: number, roundWind: number) {
  const runs = groups.filter(g => g.type === 'shuntsu');
  const sets = groups.filter(g => g.type === 'koutsu' || g.type === 'kantsu');
  const numbers = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  switch (id) {
    case 'sanshoku_doujun': return threeGroups(runs, numbers, 9);
    case 'sanshoku_doukou': return threeGroups(sets, numbers, 9);
    case 'ittsu': return threeGroups(runs, [0, 9, 18], 3);
    case 'iipeikou': return runs.filter(g => runs.some(h => h !== g && g.kind === h.kind)).slice(0, 2);
    case 'ryanpeikou': return runs;
    case 'sanankou':
    case 'suuankou': return sets.filter(g => !g.open);
    case 'toitoi': return sets;
    case 'sankantsu':
    case 'suukantsu': return sets.filter(g => g.type === 'kantsu');
    case 'daisangen':
    case 'shousangen': return groups.filter(g => isDragon(g.kind));
    case 'daisuushii':
    case 'shousuushii': return groups.filter(g => g.kind >= 27 && g.kind <= 30);
    case 'yakuhai_haku': return sets.filter(g => g.kind === 31);
    case 'yakuhai_hatsu': return sets.filter(g => g.kind === 32);
    case 'yakuhai_chun': return sets.filter(g => g.kind === 33);
    case 'yakuhai_seat': return sets.filter(g => g.kind === seatWind);
    case 'yakuhai_round': return sets.filter(g => g.kind === roundWind);
    default: return groups;
  }
}

const situations: Partial<Record<ItemId, string>> = {
  riichi: '멘젠으로 텐파이 → 1,000점 공탁 → 리치',
  double_riichi: '울기·깡 없이 첫 타패에 리치',
  ippatsu: '리치 → 울기·깡 없이 한 순 안에 화료',
  menzen_tsumo: '멘젠 유지 → 직접 뽑아 화료',
  rinshan: '깡 → 영상패로 쯔모',
  chankan: '상대가 깡을 선언한 패로 론',
  haitei: '마지막 쯔모로 화료',
  houtei: '마지막 버림패로 론',
  tenhou: '친의 첫 배패로 화료',
  chiihou: '울기·깡 없이 자의 첫 쯔모로 화료',
};

export function highlightFor(id: ItemId, groups: readonly TileGroup[], hand: WinningHand, obs: SeatObservation) {
  const condition = situations[id];
  if (condition) return { condition, groups: [] };
  if (id === 'dora' || id === 'redDora' || id === 'uraDora') {
    const kinds = (id === 'uraDora' ? hand.uraDoraIndicators : obs.doraIndicators).map(doraFromIndicator);
    const matches = groups.map(g => ({ ...g, ids: g.ids.filter(tile =>
      id === 'redDora' ? isRedFive(tile) : kinds.includes(tileIdToKind(tile))) }));
    return { condition: null, groups: matches.filter(g => g.ids.length > 0) };
  }
  return { condition: null, groups: matchingGroups(id, groups,
    windToKind(obs.seats[hand.seat].wind), windToKind(obs.roundWind)) };
}
