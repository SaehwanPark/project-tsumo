import { describe, expect, it } from 'vitest';
import {
  createMatch, evaluateWinningHand, observeMatch, parseTilesNotation, sortTileIds,
  type Meld, type WinContext, type WinningHand,
} from '../src/engine';
import { highlightFor, scoredGroups } from '../src/win/groups';
import { guide, opennessHint } from '../src/win/guide';
import { phrasesFor } from '../src/audio/narration';
import { formatSeatName } from '../src/components/ability-labels';
import { hanToReadingKo, paymentLines, readingForHand, readingOrder, scoreItems, scoreWords } from '../src/win/summary';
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
    expect(paymentLines(child, { ...obs, honba: 1, winningHands: [child], roundResult: result }))
      .toEqual([
        { label: '친', value: '3,900점' }, { label: '자 한 명당', value: '2,000점' },
        { label: '본장', value: '300점' }, { label: '공탁', value: '2,000점' },
        { label: '최종 증감', value: '+10,200점' },
      ]);
    expect(paymentLines(parent, obs)[0]).toEqual({ label: '세 명이 각각', value: '3,900점' });
  });

  it('책임지불과 지급 보호에 따른 감소를 분담 또는 공탁과 구분한다', () => {
    const hand = scored('55566677711122z', { isTsumo: true });
    expect(paymentLines({ ...hand, paoSeat: 2 }, obs).map(line => line.label))
      .toEqual(['책임지불', '최종 증감']);
    const ron = scored('112233m445566p77s');
    const lines = paymentLines({ ...ron, delta: 100 }, obs);
    expect(lines.map(line => line.label)).toEqual(['론 금액', '지급 조정', '최종 증감']);
    expect(lines[1]?.value).toMatch(/^-/);
    expect(lines[2]?.value).toBe('+100점');
  });

  it('복수 역만은 역 이름을 모두 읽은 뒤 마지막에 배수만 한 번 읽는다', () => {
    const hand = scored('55566677711122z', { isTsumo: true });
    expect(scoreWords(hand.score)).toEqual(['3배 역만']);
    expect(scoreItems(hand.score).map(i => i.value)).toEqual(['역만', '역만', '역만']);
    const cues = readingForHand(hand);
    expect(cues.map(c => c.word)).toEqual([...hand.score.yaku.map(y => y.name), '3배 역만']);
    expect(phrasesFor(cues).flatMap(p => p.cues)).toEqual(cues);
  });

  it('다섯 역을 이어 읽은 뒤 판수와 만관을 한 호흡으로 읽는다', () => {
    const hand = scored('234678m23466p678s', { isRiichi: true, isIppatsu: true, isTsumo: true });
    const cues = readingForHand(hand);
    expect(scoreItems(hand.score).map(i => i.name)).toEqual(['리치', '일발', '멘젠쯔모', '핑후', '탕야오']);
    expect(cues.map(c => c.target)).toEqual(['riichi', 'ippatsu', 'menzen_tsumo', 'pinfu', 'tanyao', 'total', 'total']);
    expect(cues.map(c => c.word)).toEqual(['리치', '일발', '멘젠', '핑후', '탕야오', '5판', '만관']);
    expect(cues.find(c => c.word === '5판')?.spokenText).toBe('오 판');
    expect(phrasesFor(cues).map(p => [p.key, p.spokenText ?? null])).toEqual([
      ['리치, 일발, 멘젠, 핑후, 탕야오,', null],
      ['5판, 만관!', null],
    ]);
  });

  it('한자어 수사로 판수를 읽고 만관 미만은 판수로 끝맺으며 등급이 있으면 함께 읽는다', () => {
    expect([1, 2, 5, 10, 11, 13, 20, 21].map(hanToReadingKo))
      .toEqual(['일 판', '이 판', '오 판', '십 판', '십일 판', '십삼 판', '이십 판', '이십일 판']);
    const hand = scored('345345m345p34s22z0s', { isRiichi: true, uraDoraIndicators: [21] });
    expect(scoreItems(hand.score).filter(item => item.bonus).map(i => i.id)).toEqual(['redDora', 'uraDora']);
    expect(readingForHand(hand).map(c => c.word)).toEqual(['리치', '이페코', '삼색동순', '6판', '하네만']);
    const small = observeMatch(winScene(101).after, 0);
    const smallCues = readingOrder(small.winningHands);
    expect(smallCues.map(c => c.word)).toEqual(['리치', '삼색동순', '3판']);
    expect(phrasesFor(smallCues).map(p => [p.key, p.spokenText ?? null])).toEqual([
      ['리치,', null],
      ['삼색동순,', null],
      ['3판!', null],
    ]);
  });

  it('1~20판의 모든 정산 조합을 브라우저 음성 없이 한 구절로 읽는다', () => {
    const endings = [
      [1, 4, null], [3, 5, '만관'], [6, 7, '하네만'], [8, 10, '배만'],
      [11, 12, '삼배만'], [13, 20, '헤아림 역만'],
    ] as const;
    for (const [first, last, grade] of endings) {
      for (let han = first; han <= last; han++) {
        const total = { seat: 0, target: 'total' } as const;
        const cues = [{ ...total, word: `${han}판`, spokenText: hanToReadingKo(han) }];
        const words = grade ? [...cues, { ...total, word: grade }] : cues;
        expect(phrasesFor(words)).toEqual([{ key: words.map(cue => cue.word).join(', ') + '!', cues: words }]);
      }
    }
  });

  it('더블론의 앞 손에서 뒷 손으로 구절을 이어 붙이지 않는다', () => {
    const view = observeMatch(winScene(184).after, 0);
    const cues = readingOrder(view.winningHands);
    expect(cues.map(c => [c.seat, c.word])).toEqual([
      [0, '하저로어'], [0, '1판'], [1, '리치'], [1, '하저로어'], [1, '치또이츠'], [1, '7판'], [1, '하네만'],
    ]);
    expect(phrasesFor(cues)).toEqual(view.winningHands.flatMap(hand => phrasesFor(readingForHand(hand))));
    expect(phrasesFor(cues)[0]?.key).toBe('하저로어,');
    expect(readingOrder(observeMatch(winScene(100).after, 0).winningHands)).toEqual([]);
  });

  it('캐릭터 모드에서는 캐릭터 이름과 위치를 함께 표시하고 일반전·무능력은 기존 좌석명을 쓴다', () => {
    expect([0, 1, 2, 3].map(s => formatSeatName(obs, s as 0 | 1 | 2 | 3)))
      .toEqual(['나', '하가 (CPU 1)', '대면 (CPU 2)', '상가 (CPU 3)']);
    const abilityObs = observeMatch(createMatch({
      seed: 19,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c02_nodoka', 'c20_kuro', 'c01_saki', 'none'],
    }), 0);
    expect(formatSeatName(abilityObs, 0)).toBe('하라무라 노도카 (나)');
    expect(formatSeatName(abilityObs, 1)).toBe('마츠미 쿠로 (하가)');
    expect(formatSeatName(abilityObs, 2)).toBe('미야나가 사키 (대면)');
    expect(formatSeatName(abilityObs, 3)).toBe('상가 (CPU 3)');
  });

  it('모든 역과 바람의 이어 읽기, 끝맺음, 등급과 강조 시각을 갖춘다', () => {
    const entries = Object.entries(narration);
    const yakuman = ['천화', '지화', '국사무쌍', '자일색', '사암각', '대삼원', '대사희', '소사희', '녹일색', '청노두', '구련보등', '사깡즈'];
    const ordinary = [
      '더블 리치', '리치', '일발', '멘젠', '영상개화', '창깡', '해저로월', '하저로어', '치또이츠',
      '탕야오', '혼노두', '혼일색', '핑후', '량페코', '이페코', '역패(백)', '역패(발)', '역패(중)',
      '삼색동순', '일기통관', '또이또이', '산암각', '삼색동각', '산깡즈', '소삼원', '준찬타', '찬타',
      ...['동', '남', '서', '북'].flatMap(wind => ['자풍(' + wind + ')', '장풍(' + wind + ')']),
    ];
    for (const word of [...ordinary, ...yakuman, '청일색']) {
      expect(Object.hasOwn(narration, word + ','), word).toBe(true);
    }
    // 청일색과 역만은 반드시 등급이 따라온다.
    for (const word of ordinary) expect(Object.hasOwn(narration, word + '!'), word).toBe(true);
    for (const grade of ['만관', '하네만', '배만', '삼배만', '역만', '헤아림 역만', '2배 역만', '3배 역만',
      '4배 역만', '5배 역만', '6배 역만', '7배 역만', '8배 역만']) {
      expect(Object.hasOwn(narration, grade + '!'), grade).toBe(true);
    }
    for (const [key, bounds] of entries) {
      const [start = -1, duration = 0, ...marks] = bounds;
      expect(start, key).toBeGreaterThanOrEqual(0);
      expect(marks, key).toHaveLength(key.split(', ').length - 1);
      expect(duration, key).toBeGreaterThan(0);
      for (const [i, mark] of marks.entries()) {
        expect(mark, key).toBeGreaterThan(marks[i - 1] ?? 0);
        expect(mark, key).toBeLessThan(duration);
      }
    }
  });

  it('역 42종과 보너스 3종의 설명과 음성이 빠지지 않는다', () => {
    expect(Object.keys(guide)).toHaveLength(45);
    expect(Object.keys(explanations).sort()).toEqual(Object.keys(guide).sort());
    for (const [key, text] of Object.entries(guide)) {
      expect(text.length, key).toBeGreaterThan(10);
    }
  });
});
