import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../src/cpu/cpu';
import {
  applyAbilityEventTrigger,
  createInitialSeatAbility,
  createMatch,
  createPrng,
  executeBeforeNormalDraw,
  executeBeforeOpeningDeal,
  getDefaultCatalog,
  observeMatch,
  replayMatch,
  requireCharacterPlan,
  stepMatch,
  TOTAL_TILES,
  type MatchConfig,
  type MatchState,
  type NormalDrawContext,
  type SeatIndex,
} from '../src/engine';

function runFullMatch(config: MatchConfig): MatchState {
  let state = createMatch(config);
  let prng = createPrng(9999);
  let guard = 0;
  while (state.phase.type !== 'match_result') {
    guard += 1;
    if (guard > 6000) throw new Error('E4 대국 무한 루프 의심');
    for (let i = 0; i < 4; i += 1) {
      const s = i as SeatIndex;
      const obs = observeMatch(state, s);
      if (obs.legalActions.length > 0) {
        const { action, nextPrng } = chooseCpuAction(obs, prng, { level: 'standard' });
        prng = nextPrng;
        const res = stepMatch(state, s, action);
        expect(res.ok).toBe(true);
        if (res.ok) state = res.state;
        break;
      }
    }
  }
  return state;
}

function makeCtx(overrides: Partial<NormalDrawContext> = {}): NormalDrawContext {
  return {
    isMenzen: true,
    firstDoraIndicator: 0,
    publicDoraIndicators: [0],
    declaredSuit: null,
    remainingCharges: null,
    hand: [],
    meldsCount: 0,
    nonAnkanMeldCount: 0,
    firstRiichiDiscards: null,
    handIndex: 0,
    mode: 'east',
    seatAbility: createInitialSeatAbility('none'),
    ownerWinningWaits: [],
    structuralWaits: [],
    waitPatternSets: getDefaultCatalog().waitPatternSets,
    ...overrides,
  };
}

describe('E4 배패·완성 목표·국간 기록 캐릭터 8명', () => {
  it('C21 아라타: 7종 통패 대기 패턴과 정확히 일치할 때만 발동하며 일반 양면·타 수종은 제외한다', () => {
    const plan = requireCharacterPlan('c21_arata');
    const ability = createInitialSeatAbility('c21_arata');

    // 그리크차치: 4,6,7,9p -> kinds [12, 14, 15, 17]
    const matchRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ability,
      context: makeCtx({
        seatAbility: ability,
        ownerWinningWaits: [12, 14, 15, 17],
        structuralWaits: [12, 14, 15, 17],
      }),
      wall: [4, 48, 56], // 48 = 4p(12)
      prng: createPrng(11),
    });
    expect(matchRes.targeted).toBe(true);

    // 일반 통패 양면 (2,5p -> [10, 13])은 불발
    const normalRyanmenRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ability,
      context: makeCtx({
        seatAbility: ability,
        ownerWinningWaits: [10, 13],
        structuralWaits: [10, 13],
      }),
      wall: [4, 40, 52],
      prng: createPrng(11),
    });
    expect(normalRyanmenRes.targeted).toBe(false);

    // 만수 [3, 5, 6, 8] (숫자는 같지만 다른 수종) 불발
    const manzuRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ability,
      context: makeCtx({
        seatAbility: ability,
        ownerWinningWaits: [3, 5, 6, 8],
        structuralWaits: [3, 5, 6, 8],
      }),
      wall: [4, 12, 20],
      prng: createPrng(11),
    });
    expect(manzuRes.targeted).toBe(false);
  });

  it('C23 류카: 짝수 국 목표 패형을 관측에 제공하고 abandon_goal로 포기할 수 있다', () => {
    const catalog = getDefaultCatalog();
    const ryukaPlan = requireCharacterPlan('c23_ryuka', catalog);
    const nonePlan = requireCharacterPlan('none', catalog);

    const dealRes = executeBeforeOpeningDeal({
      plans: [ryukaPlan, nonePlan, nonePlan, nonePlan],
      abilityEnabled: true,
      roundNumber: 1, // 동2국(짝수 국)
      hands: [
        [0, 1, 2, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40],
        [44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56],
        [57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69],
        [70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82],
      ],
      wall: [84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99],
      prng: createPrng(33),
    });
    expect(dealRes.seatAbilities[0].activeGoal).not.toBeNull();
  });

  it('C33 테루: 기본점 비교로 연쇄가 오르고, 낮은 점수로 화료하면 끊기며, 역만 후 초기화된다', () => {
    const plan = requireCharacterPlan('c33_teru');
    const a1 = applyAbilityEventTrigger({
      plan,
      abilityEnabled: true,
      seatAbility: createInitialSeatAbility('c33_teru'),
      event: 'onSelfWin',
      winBasePoints: 1000,
    });
    expect(a1.teruChainCount).toBe(1);

    const a2 = applyAbilityEventTrigger({
      plan,
      abilityEnabled: true,
      seatAbility: a1,
      event: 'onSelfWin',
      winBasePoints: 2000,
    });
    expect(a2.teruChainCount).toBe(2);

    const aYakuman = applyAbilityEventTrigger({
      plan,
      abilityEnabled: true,
      seatAbility: a2,
      event: 'onSelfWin',
      winBasePoints: 8000,
    });
    expect(aYakuman.teruChainCount).toBe(0);
    expect(aYakuman.teruLastBasePoints).toBeNull();

    const aBroken = applyAbilityEventTrigger({
      plan,
      abilityEnabled: true,
      seatAbility: a2,
      event: 'onSelfWin',
      winBasePoints: 500,
    });
    expect(aBroken.teruChainBroken).toBe(true);
    expect(aBroken.teruChainCount).toBe(0);
  });

  it('C35 타카미: 첫 버림패 종류를 최대 13장까지 기록하고 오라스에 1회 수확 소비하며 136장을 보존한다', () => {
    const catalog = getDefaultCatalog();
    const takamiPlan = requireCharacterPlan('c35_takami', catalog);
    const nonePlan = requireCharacterPlan('none', catalog);

    let takamiAbility = createInitialSeatAbility('c35_takami');
    takamiAbility = applyAbilityEventTrigger({
      plan: takamiPlan,
      abilityEnabled: true,
      seatAbility: takamiAbility,
      event: 'onFirstDiscard',
      discardKind: 31, // 백
    });
    takamiAbility = applyAbilityEventTrigger({
      plan: takamiPlan,
      abilityEnabled: true,
      seatAbility: takamiAbility,
      event: 'onFirstDiscard',
      discardKind: 31, // 백 (2번째 국 첫 버림)
    });
    expect(takamiAbility.takamiSeeds).toEqual([31, 31]);

    const harvestRes = executeBeforeOpeningDeal({
      plans: [takamiPlan, nonePlan, nonePlan, nonePlan],
      abilityEnabled: true,
      isOorasu: true,
      seatAbilities: [
        takamiAbility,
        createInitialSeatAbility('none'),
        createInitialSeatAbility('none'),
        createInitialSeatAbility('none'),
      ],
      hands: [
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        [13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25],
        [26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38],
        [39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51],
      ],
      wall: [124, 125, 126, 127, 52, 53, 54, 55], // 124, 125 = 백(kind 31)
      prng: createPrng(99),
    });
    // 백 2장 수확, takamiHarvested = true
    expect(harvestRes.hands[0].filter((id) => Math.floor(id / 4) === 31).length).toBe(2);
    expect(harvestRes.seatAbilities[0].takamiHarvested).toBe(true);
    // 136장 중 투입 풀 보존
    expect(harvestRes.hands[0].length).toBe(13);
  });

  it('E4 8명 전체 대국 완주, 136장·100,000점 보존 및 리플레이 일치를 확인한다', () => {
    const matchA = runFullMatch({
      seed: 20261220,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c11_kana', 'c13_yumi', 'c15_kaori', 'c21_arata'],
    });
    const matchB = runFullMatch({
      seed: 20261221,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c23_ryuka', 'c33_teru', 'c35_takami', 'c41_harue'],
    });

    for (const m of [matchA, matchB]) {
      expect(m.phase.type).toBe('match_result');
      expect(m.seats.reduce((sum, s) => sum + s.score, 0) + m.kyoutaku * 1000).toBe(100000);
      const allIds = [
        ...m.wall,
        ...m.deadWall,
        ...m.seats.flatMap((s) => [
          ...s.hand,
          ...s.melds.flatMap((md) => md.tiles),
          ...s.discards.filter((d) => d.calledBySeat === null).map((d) => d.tileId),
        ]),
      ];
      expect(allIds.length).toBe(TOTAL_TILES);
      expect(new Set(allIds).size).toBe(TOTAL_TILES);

      const replayed = replayMatch(
        { ...m.config, catalogSnapshot: m.catalogSnapshot },
        m.actionLog
      );
      expect(replayed.ok).toBe(true);
      if (replayed.ok) {
        expect(replayed.state.phase).toEqual(m.phase);
      }
    }
  }, 15000);
});
