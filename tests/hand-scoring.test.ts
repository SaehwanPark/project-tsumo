import { describe, expect, it } from 'vitest';
import {
  analyzeDiscardOptions,
  calculateShanten,
  evaluateWinningHand,
  getWaits,
  parseTilesNotation,
  suitAndNumberToKind,
  tileIdToKind,
  type Meld,
  type WinContext,
} from '../src/engine';

function baseContext(overrides: Partial<WinContext> = {}): WinContext {
  return {
    seatWind: 'south',
    roundWind: 'east',
    isTsumo: false,
    isRiichi: false,
    isDoubleRiichi: false,
    isIppatsu: false,
    isRinshan: false,
    isChankan: false,
    isHaitei: false,
    isHoutei: false,
    isTenhou: false,
    isChiihou: false,
    doraIndicators: [],
    uraDoraIndicators: [],
    honba: 0,
    kyoutaku: 0,
    isDealer: false,
    ...overrides,
  };
}

describe('P1 손패 분석과 점수 계산', () => {
  it('abilities.md 예시: 백 퐁 후 양면 대기(2·5통)와 샤보 대기(9만·서)를 정확히 판정한다', () => {
    const ponHakuIds = parseTilesNotation('555z');
    const ponHaku: Meld = {
      kind: 'pon',
      tiles: [ponHakuIds[0]!, ponHakuIds[1]!, ponHakuIds[2]!],
      calledTileId: ponHakuIds[0]!,
      fromRelative: 1,
    };
    const dora4p = suitAndNumberToKind('p', 4); // 도라는 5통

    // 1) 서를 버리고 34통 양면 대기 (23456799m 34p)
    const handA = parseTilesNotation('23456799m34p');
    const waitsA = getWaits(handA.map(tileIdToKind), 1);
    expect(waitsA).toEqual([
      suitAndNumberToKind('p', 2),
      suitAndNumberToKind('p', 5),
    ]);

    const win2p = parseTilesNotation('2p')[0]!;
    const res2p = evaluateWinningHand(
      handA,
      [ponHaku],
      win2p,
      baseContext({ doraIndicators: [dora4p] })
    );
    expect(res2p).not.toBeNull();
    expect(res2p?.han).toBe(1);
    expect(res2p?.fu).toBe(30);
    expect(res2p?.payments.ron).toBe(1000);
    expect(res2p?.yaku.map((y) => y.name)).toEqual(['역패(백)']);

    const win5p = parseTilesNotation('5p')[0]!; // 일반 5통
    const res5p = evaluateWinningHand(
      handA,
      [ponHaku],
      win5p,
      baseContext({ doraIndicators: [dora4p] })
    );
    expect(res5p).not.toBeNull();
    expect(res5p?.han).toBe(2);
    expect(res5p?.dora).toBe(1);
    expect(res5p?.fu).toBe(30);
    expect(res5p?.payments.ron).toBe(2000);

    // 2) 34통을 버리고 9만·서 샤보 대기 (23456799m 33z)
    const handB = parseTilesNotation('23456799m33z');
    const waitsB = getWaits(handB.map(tileIdToKind), 1);
    expect(waitsB).toEqual([
      suitAndNumberToKind('m', 9),
      suitAndNumberToKind('z', 3),
    ]);

    const winWest = parseTilesNotation('3z')[0]!;
    const resWest = evaluateWinningHand(
      handB,
      [ponHaku],
      winWest,
      baseContext({ seatWind: 'south', roundWind: 'east', doraIndicators: [dora4p] })
    );
    expect(resWest).not.toBeNull();
    expect(resWest?.han).toBe(3); // 백 1 + 부로 혼일색 2 (서는 객풍)
    expect(resWest?.fu).toBe(30);
    expect(resWest?.payments.ron).toBe(3900);
    expect(resWest?.yaku.map((y) => y.name)).toContain('혼일색');
    expect(resWest?.yaku.map((y) => y.name)).not.toContain('자풍(서)');
  });

  it('도라만 있고 역이 없는 손은 화료할 수 없다', () => {
    const chiIds = parseTilesNotation('123m');
    const chi: Meld = {
      kind: 'chi',
      tiles: [chiIds[0]!, chiIds[1]!, chiIds[2]!],
      calledTileId: chiIds[0]!,
      fromRelative: 3,
    };
    const closed = parseTilesNotation('456p789s23p99m');
    const winTile = parseTilesNotation('1p')[0]!;
    const doraIndicator = suitAndNumberToKind('p', 3); // 4통 도라
    const res = evaluateWinningHand(
      closed,
      [chi],
      winTile,
      baseContext({ doraIndicators: [doraIndicator] })
    );
    expect(res).toBeNull();
  });

  it('핑후 쯔모는 20부, 부로 핑후형 론은 30부로 계산한다', () => {
    const pinfuClosed = parseTilesNotation('234m456p678s22z34p');
    const win2p = parseTilesNotation('2p')[0]!;
    const tsumoRes = evaluateWinningHand(
      pinfuClosed,
      [],
      win2p,
      baseContext({ isTsumo: true, seatWind: 'south', roundWind: 'east' }) // 2z=남이므로 자풍 제외하려면 4z(북) 사용
    );
    expect(tsumoRes?.fu).toBe(30); // 남가에서 2z(남) 머리는 +2부라 핑후 아님 -> 30부

    const pinfuPure = parseTilesNotation('234m456p678s44z34p'); // 북 머리 (객풍)
    const pinfuTsumo = evaluateWinningHand(
      pinfuPure,
      [],
      win2p,
      baseContext({ isTsumo: true, seatWind: 'south', roundWind: 'east' })
    );
    expect(pinfuTsumo?.han).toBe(2); // 멘젠쯔모 + 핑후
    expect(pinfuTsumo?.fu).toBe(20);
    expect(pinfuTsumo?.payments.tsumoNonDealer).toBe(400);
    expect(pinfuTsumo?.payments.tsumoDealer).toBe(700);

    // 부로 핑후형 론 (쿠이탕 1판 + 30부)
    const chiIds = parseTilesNotation('234m');
    const chi: Meld = {
      kind: 'chi',
      tiles: [chiIds[0]!, chiIds[1]!, chiIds[2]!],
      calledTileId: chiIds[0]!,
      fromRelative: 3,
    };
    const openHand = parseTilesNotation('456p678s55m34p');
    const openRon = evaluateWinningHand(
      openHand,
      [chi],
      win2p,
      baseContext({ isTsumo: false })
    );
    expect(openRon?.han).toBe(1);
    expect(openRon?.fu).toBe(30);
    expect(openRon?.payments.ron).toBe(1000);
  });

  it('치또이츠, 국사무쌍, 적도라·우라도라 및 복합 역만을 판정한다', () => {
    const chiitoi = parseTilesNotation('1199m2288p3377s0m'); // 0m(적5만)
    const win5m = parseTilesNotation('5m')[0]!;
    const chiitoiRes = evaluateWinningHand(
      chiitoi,
      [],
      win5m,
      baseContext({ isRiichi: true, uraDoraIndicators: [suitAndNumberToKind('s', 2)] }) // 3삭 우라 2장
    );
    expect(chiitoiRes?.fu).toBe(25);
    expect(chiitoiRes?.han).toBe(6); // 리치1 + 치또이츠2 + 적1 + 우라2 = 6판(하네만)
    expect(chiitoiRes?.payments.ron).toBe(12000);

    // 국사무쌍
    const kokushi = parseTilesNotation('19m19p19s1234567z');
    const win1m = suitAndNumberToKind('m', 1) * 4 + 1;
    const kokushiRes = evaluateWinningHand(kokushi, [], win1m, baseContext());
    expect(kokushiRes?.yakumanCount).toBe(1);
    expect(kokushiRes?.payments.ron).toBe(32000);

    // 대삼원 + 자일색 (더블 역만)
    const ponHaku = parseTilesNotation('555z');
    const ponHatsu = parseTilesNotation('666z');
    const melds: Meld[] = [
      { kind: 'pon', tiles: [ponHaku[0]!, ponHaku[1]!, ponHaku[2]!], calledTileId: ponHaku[0]!, fromRelative: 1 },
      { kind: 'pon', tiles: [ponHatsu[0]!, ponHatsu[1]!, ponHatsu[2]!], calledTileId: ponHatsu[0]!, fromRelative: 2 },
    ];
    const closedDoubleYakuman = parseTilesNotation('777z1112z');
    const win2z = parseTilesNotation('2z')[0]!;
    const doubleRes = evaluateWinningHand(closedDoubleYakuman, melds, win2z, baseContext());
    expect(doubleRes?.yakumanCount).toBe(2);
    expect(doubleRes?.limitLabel).toBe('2배 역만');
    expect(doubleRes?.payments.ron).toBe(64000);
  });

  it('복수 분해 시 가장 높은 점수의 분해를 선택한다', () => {
    // 111222333m 55p 678s -> 쯔모 시 산암각(2) + 멘젠쯔모(1) vs 이페코(1) + 핑후 불가
    const closed = parseTilesNotation('111222333m55p67s');
    const win8s = parseTilesNotation('8s')[0]!;
    const res = evaluateWinningHand(
      closed,
      [],
      win8s,
      baseContext({ isTsumo: true })
    );
    expect(res?.yaku.map((y) => y.name)).toContain('산암각');
    expect(res?.han).toBe(3); // 멘젠쯔모 + 산암각
  });

  it('샨텐 수와 타패별 대기 미리보기를 계산한다', () => {
    const hand13 = parseTilesNotation('234567m34p555s11z');
    expect(calculateShanten(hand13.map(tileIdToKind), 0)).toBe(0);
    expect(getWaits(hand13.map(tileIdToKind), 0)).toEqual([
      suitAndNumberToKind('p', 2),
      suitAndNumberToKind('p', 5),
    ]);

    const valid14 = parseTilesNotation('234567m34p555s115z');
    const options = analyzeDiscardOptions(valid14.map(tileIdToKind), 0);
    const discardHaku = options.find((o) => o.discardKind === suitAndNumberToKind('z', 5));
    expect(discardHaku?.shanten).toBe(0);
    expect(discardHaku?.waits).toEqual([
      suitAndNumberToKind('p', 2),
      suitAndNumberToKind('p', 5),
    ]);
  });
});
