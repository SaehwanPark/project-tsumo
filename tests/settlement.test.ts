import { describe, expect, it } from 'vitest';
import {
  createMatch, evaluateWinningHand, observeMatch, parseTilesNotation, sortTileIds,
  type Meld, type WinContext, type WinningHand,
} from '../src/engine';
import { highlightFor, scoredGroups } from '../src/win/groups';
import { guide, opennessHint } from '../src/win/guide';
import { paymentLines, pointWords, readingForHand, readingOrder, scoreItems, scoreWords } from '../src/win/summary';
import explanations from '../src/data/explanations.json';
import narration from '../src/data/narration.json';
import { winScene } from './win-scene';

const obs = observeMatch(createMatch({ seed: 87, mode: 'east' }), 0);

function scored(notation: string, options: Partial<WinContext> = {}, melds: Meld[] = []): WinningHand {
  const concealed = parseTilesNotation(notation);
  const winningTileId = concealed.pop();
  if (winningTileId === undefined) throw new Error('화료패 누락');
  const context: WinContext = {
    seatWind: 'south', roundWind: 'east', isTsumo: false, isDealer: false,
    isRiichi: false, isDoubleRiichi: false, isIppatsu: false, isRinshan: false,
    isChankan: false, isHaitei: false, isHoutei: false, isTenhou: false,
    isChiihou: false, doraIndicators: [], uraDoraIndicators: [], honba: 0, kyoutaku: 0,
    ...options,
  };
  const score = evaluateWinningHand(concealed, melds, winningTileId, context);
  if (!score) throw new Error('화료할 수 없는 예시 ' + notation);
  return {
    seat: 1, method: context.isTsumo ? 'tsumo' : 'ron', concealed, winningTileId, melds,
    score, uraDoraIndicators: context.uraDoraIndicators, paoSeat: null, delta: score.payments.totalWithExtras,
  };
}

describe('채점 분해와 패 강조', () => {
  it('일곱 쌍으로도 나지만 채택한 량페코의 네 순자와 머리를 구분한다', () => {
    const hand = scored('112233m445566p77s');
    const groups = scoredGroups(hand);
    expect(hand.score.decomposition.form).toBe('standard');
    expect(highlightFor('ryanpeikou', groups, hand, obs).groups).toEqual(groups.slice(0, 4));
    expect(groups.at(-1)?.ids).toContain(hand.winningTileId);
  });

  it('삼색동순에 중복 순자를 한 번만 넣고 적5 화료패와 뒷도라를 식별한다', () => {
    const hand = scored('345345m345p34s22z0s', { isRiichi: true, uraDoraIndicators: [21] });
    const groups = scoredGroups(hand);
    expect(highlightFor('sanshoku_doujun', groups, hand, obs).groups.map(g => g.kind)).toEqual([2, 11, 20]);
    for (const id of ['redDora', 'uraDora'] as const) {
      expect(highlightFor(id, groups, hand, obs).groups.flatMap(g => g.ids)).toEqual([88]);
    }
    expect(highlightFor('riichi', groups, hand, obs).condition).toContain('리치');
  });

  it('부로 삼색동순의 실제 판수와 세 수종을 표시한다', () => {
    const hand = scored('345p345s789s22z', {}, [
      { kind: 'chi', tiles: [17, 8, 12], calledTileId: 17, fromRelative: 3 },
    ]);
    const groups = scoredGroups(hand);
    expect(scoreItems(hand.score).find(item => item.id === 'sanshoku_doujun')?.value).toBe('1판');
    expect(highlightFor('sanshoku_doujun', groups, hand, obs).groups.map(g => g.ids))
      .toEqual([[8, 12, 17], [44, 48, 53], [80, 84, 89]]);
    expect(opennessHint('sanshoku_doujun', false)).toContain('한 판');
    expect(opennessHint('tanyao', false)).toBeNull();
  });

  it('동일한 5만 두 장 가운데 적5로 완성한 묶음을 채점 결과와 맞춘다', () => {
    const hand = scored('34546m234p678s22z0m', { isRiichi: true });
    const d = hand.score.decomposition;
    if (d.form !== 'standard' || d.winningMeldIndex === null) throw new Error('몸통 대기 누락');
    const groups = scoredGroups(hand);
    expect(groups[d.winningMeldIndex]?.ids).toContain(16);
    expect(sortTileIds(groups.flatMap(g => g.ids))).toEqual(sortTileIds([...hand.concealed, 16]));
  });

  it('부로와 안깡 네 장, 론으로 완성한 각자를 중복 없이 구분한다', () => {
    const hand = scored('22233m88p8p', {}, [
      { kind: 'ankan', tiles: [124, 125, 126, 127] },
      { kind: 'pon', tiles: [128, 129, 130], calledTileId: 130, fromRelative: 1 },
    ]);
    const groups = scoredGroups(hand);
    expect(groups.find(g => g.ids.includes(hand.winningTileId))).toMatchObject({ open: true, type: 'koutsu' });
    expect(groups.filter(g => g.meld)).toHaveLength(2);
    expect(highlightFor('yakuhai_haku', groups, hand, obs).groups[0]?.ids).toEqual([124, 125, 126, 127]);
    expect(highlightFor('toitoi', groups, hand, obs).groups.flatMap(g => g.ids)).toHaveLength(13);
  });

  it('치또이츠는 일곱 쌍, 국사무쌍은 열세 종류, 탕야오는 손 전체를 강조한다', () => {
    const pairs = scored('223355m4466p2288s');
    const groups = scoredGroups(pairs);
    expect(groups.map(g => g.ids.length)).toEqual(Array(7).fill(2));
    expect(highlightFor('tanyao', groups, pairs, obs).groups.flatMap(g => g.ids)).toHaveLength(14);
    const orphans = scored('19m19p19s12345677z');
    expect(scoredGroups(orphans)).toHaveLength(13);
    expect(scoredGroups(orphans).filter(g => g.ids.length === 2)).toHaveLength(1);
  });
});

describe('표시와 읽기 순서', () => {
  it('쯔모의 친·자 분담과 추가 점수를 분리한다', () => {
    const child = scored('234m234p234s66677s', { isTsumo: true, honba: 1, kyoutaku: 2 });
    const parent = scored('234m234p234s66677s', { isTsumo: true, isDealer: true });
    const result = { kind: 'tsumo', winnerSeat: child.seat, scoreResult: child.score, winningTileId: child.winningTileId,
      dealerContinues: false, matchEnds: false, paoSeat: null, scoreDeltas: [-4000, 10200, -2100, -2100] } as const;
    expect(paymentLines(child, { ...obs, honba: 1, winningHands: [child], roundResult: result }).map(l => l.words))
      .toEqual([['친', '3900점'], ['자 한 명당', '2000점'], ['본장', '300점'], ['공탁', '2000점'],
        ['최종 증감', '플러스', '10000', '200점']]);
    expect(paymentLines(parent, obs)[0]?.words).toEqual(['세 명이 각각', '3900점']);
  });

  it('책임지불과 지급 보호에 따른 감소를 쯔모 분담 또는 공탁으로 읽지 않는다', () => {
    const hand = scored('55566677711122z', { isTsumo: true });
    expect(paymentLines({ ...hand, paoSeat: 2 }, obs).map(line => line.label))
      .toEqual(['책임지불', '최종 증감']);
    const ron = scored('112233m445566p77s');
    const lines = paymentLines({ ...ron, delta: 100 }, obs);
    expect(lines.map(line => line.label)).toEqual(['론 금액', '지급 조정', '최종 증감']);
    expect(lines[1]?.words).toContain('마이너스');
    expect(lines[2]?.words).toEqual(['최종 증감', '플러스', '100점']);
  });

  it('복수 역만은 판·부나 도라를 더하지 않고 배수를 읽는다', () => {
    const hand = scored('55566677711122z', { isTsumo: true });
    expect(scoreWords(hand.score)).toEqual(['3배 역만']);
    expect(scoreItems(hand.score).map(i => i.value)).toEqual(['역만', '역만', '역만']);
    expect(readingForHand(obs, hand).slice(0, 3).map(c => c.words))
      .toEqual(hand.score.yaku.map(y => [y.name, '역만']));
    expect(pointWords(96000)).toEqual(['90000', '6000점']);
  });

  it('자동 읽기는 첫 역부터 시작하고 모든 역과 보너스를 판수와 함께 한 번씩 읽는다', () => {
    const characters = ['c02_nodoka', 'c20_kuro', 'c01_saki', 'c37_awai'] as const;
    const scenes = [
      winScene(101), winScene(103, 1), winScene(105), winScene(160, 2), winScene(184),
      winScene(19, 0, { seed: 19, mode: 'east', abilityEnabled: true, characters }),
    ];
    for (const { after } of scenes) {
      const view = observeMatch(after, 0);
      for (const hand of view.winningHands) {
        const cues = readingForHand(view, hand);
        const { yaku, dora, redDora, uraDora } = hand.score;
        const expected = [
          ...yaku.map(y => [y.name, `${y.han}판`]),
          ...(dora ? [['도라', `${dora}판`]] : []),
          ...(redDora ? [['적도라', `${redDora}판`]] : []),
          ...(uraDora ? [['우라도라', `${uraDora}판`]] : []),
        ];
        expect(cues.slice(0, cues.findIndex(c => c.target === 'total')).map(c => c.words)).toEqual(expected);
        expect(cues.every(c => c.seat === hand.seat)).toBe(true);
        for (const word of cues.flatMap(c => c.words)) expect(narration).toHaveProperty(word);
        expect(readingOrder(view, [hand]).slice(1)).toEqual(cues);
      }
    }
  });

  it('더블론은 한 명씩 읽고 최종 증감과 공탁을 중복하지 않는다', () => {
    const view = observeMatch(winScene(184).after, 0);
    const cues = readingOrder(view);
    expect(cues.filter(c => c.target === 'seat').map(c => c.words)).toEqual([['나 론'], ['하가 론']]);
    expect(cues.filter(c => c.words[0] === '공탁')).toHaveLength(1);
    expect(cues.map(c => c.seat)).toEqual([...cues].map(c => c.seat).sort());
    for (const hand of view.winningHands) {
      expect(cues.filter(c => c.seat === hand.seat).at(-1)?.words)
        .toEqual(['최종 증감', '플러스', ...pointWords(hand.delta)]);
    }
  });

  it('역 42종과 보너스 3종의 설명·음성 및 일반전 읽기 구간이 빠지지 않는다', () => {
    expect(Object.keys(guide)).toHaveLength(45);
    expect(Object.keys(explanations).sort()).toEqual(Object.keys(guide).sort());
    for (const [key, text] of Object.entries(guide)) {
      expect(text.length, key).toBeGreaterThan(10);
    }
    for (const seed of [100, 101, 105, 135, 184, 212]) {
      const view = observeMatch(winScene(seed).after, 0);
      const words = readingOrder(view).flatMap(c => c.words);
      for (const word of words) expect(narration).toHaveProperty(word);
      if (seed === 100) expect(words).toEqual([]);
    }
  });
});
