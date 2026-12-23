import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../src/cpu/cpu';
import {
  applyAbilityEventTrigger,
  createInitialSeatAbility,
  createMatch,
  createPrng,
  executeBeforeNormalDraw,
  executeBeforeRinshanDraw,
  observeMatch,
  replayMatch,
  requireCharacterPlan,
  resetSeatAbilityForNewRound,
  stepMatch,
  TOTAL_TILES,
  type MatchConfig,
  type MatchState,
  type SeatIndex,
} from '../src/engine';

function runFullMatch(config: MatchConfig): MatchState {
  let state = createMatch(config);
  let prng = createPrng(9999);
  let guard = 0;
  while (state.phase.type !== 'match_result') {
    guard += 1;
    if (guard > 6000) throw new Error('E2 대국 무한 루프 의심');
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

describe('E2 사건·지속 상태·타가 쯔모 캐릭터 9명', () => {
  it('C02 노도카: 자기 화료로 2국 각성하고, 새 국에서 감소하며, 직격 방총 시 해제된다', () => {
    const plan = requireCharacterPlan('c02_nodoka');
    const init = createInitialSeatAbility('c02_nodoka');
    const awakened = applyAbilityEventTrigger({
      plan,
      abilityEnabled: true,
      seatAbility: init,
      event: 'onSelfWin',
    });
    expect(awakened.awakenedRemainingHands).toBe(2);

    const nextHand = resetSeatAbilityForNewRound(awakened);
    expect(nextHand.awakenedRemainingHands).toBe(1);

    const dealtIn = applyAbilityEventTrigger({
      plan,
      abilityEnabled: true,
      seatAbility: nextHand,
      event: 'onDirectDealIn',
    });
    expect(dealtIn.awakenedRemainingHands).toBe(0);
  });

  it('C03 유키: 실제 진행 국(handIndex < 3)에만 발동하며 본장·연짱과 혼용하지 않는다', () => {
    const plan = requireCharacterPlan('c03_yuki');
    const seatAbility = createInitialSeatAbility('c03_yuki');

    const earlyRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility,
      context: {
        isMenzen: true,
        firstDoraIndicator: 0,
        publicDoraIndicators: [0],
        declaredSuit: null,
        remainingCharges: null,
        hand: [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48],
        meldsCount: 0,
        nonAnkanMeldCount: 0,
        firstRiichiDiscards: null,
        handIndex: 2,
        seatAbility,
        ownerWinningWaits: [],
      },
      wall: [52, 56, 60, 64],
      prng: createPrng(1),
    });
    expect(earlyRes.targeted).toBe(true);

    const lateRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility,
      context: {
        isMenzen: true,
        firstDoraIndicator: 0,
        publicDoraIndicators: [0],
        declaredSuit: null,
        remainingCharges: null,
        hand: [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48],
        meldsCount: 0,
        nonAnkanMeldCount: 0,
        firstRiichiDiscards: null,
        handIndex: 3,
        seatAbility,
        ownerWinningWaits: [],
      },
      wall: [52, 56, 60, 64],
      prng: createPrng(1),
    });
    expect(lateRes.targeted).toBe(false);
  });

  it('C22 아코: 부로 후 일반 쯔모와 가깡 후 영상패 재발동을 모두 지원한다', () => {
    const plan = requireCharacterPlan('c22_ako');
    const afterPon = applyAbilityEventTrigger({
      plan,
      abilityEnabled: true,
      seatAbility: createInitialSeatAbility('c22_ako'),
      event: 'onMeldConfirmed',
      meldKind: 'pon',
    });
    expect(afterPon.postCallBoostCharges).toBe(1);
    expect(afterPon.rinshanBoostActive).toBe(false);

    const afterKakan = applyAbilityEventTrigger({
      plan,
      abilityEnabled: true,
      seatAbility: afterPon,
      event: 'onMeldConfirmed',
      meldKind: 'kakan',
    });
    expect(afterKakan.rinshanBoostActive).toBe(true);

    const rinshanRes = executeBeforeRinshanDraw({
      plan,
      abilityEnabled: true,
      seatAbility: afterKakan,
      context: {
        isMenzen: false,
        firstDoraIndicator: 0,
        publicDoraIndicators: [0],
        declaredSuit: null,
        remainingCharges: null,
        hand: [0, 4, 8, 12, 16, 20, 24, 28, 32, 36],
        meldsCount: 1,
        nonAnkanMeldCount: 1,
        firstRiichiDiscards: null,
        handIndex: 0,
        seatAbility: afterKakan,
        ownerWinningWaits: [],
      },
      rinshanPool: [108, 112, 116, 120],
      prng: createPrng(77),
    });
    expect(rinshanRes.targeted).toBe(true);
    expect(rinshanRes.nextAbilityState.rinshanBoostActive).toBe(false);
  });

  it('C09 쥰·C36 세이코·C43 케이: 타가 교란, 부로 수 파생 조건, 타가 화료 반격이 계약대로 동작한다', () => {
    // Jun: call -> self 1 + disrupt others 3
    const junPlan = requireCharacterPlan('c09_jun');
    const junAfterCall = applyAbilityEventTrigger({
      plan: junPlan,
      abilityEnabled: true,
      seatAbility: createInitialSeatAbility('c09_jun'),
      event: 'onMeldConfirmed',
      meldKind: 'chi',
    });
    expect(junAfterCall.postCallBoostCharges).toBe(1);
    expect(junAfterCall.disruptOthersNextDraws).toBe(3);

    const disruptRes = executeBeforeNormalDraw({
      plan: junPlan,
      abilityEnabled: true,
      seatAbility: junAfterCall,
      context: {
        isMenzen: true,
        firstDoraIndicator: 0,
        publicDoraIndicators: [0],
        declaredSuit: null,
        remainingCharges: null,
        hand: [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48],
        meldsCount: 0,
        nonAnkanMeldCount: 0,
        firstRiichiDiscards: null,
        handIndex: 0,
        seatAbility: junAfterCall,
        ownerWinningWaits: [],
      },
      wall: [108, 112, 116],
      prng: createPrng(5),
      subjectFilter: 'others',
    });
    expect(disruptRes.targeted).toBe(true);
    expect(disruptRes.nextAbilityState.disruptOthersNextDraws).toBe(2);

    // Seiko: nonAnkanMeldCount === 3 vs meldsCount === 3 with ankan
    const seikoPlan = requireCharacterPlan('c36_seiko');
    const seikoAbility = createInitialSeatAbility('c36_seiko');
    const seikoAnkanOnly = executeBeforeNormalDraw({
      plan: seikoPlan,
      abilityEnabled: true,
      seatAbility: seikoAbility,
      context: {
        isMenzen: true,
        firstDoraIndicator: 0,
        publicDoraIndicators: [0],
        declaredSuit: null,
        remainingCharges: null,
        hand: [0, 4, 8, 12],
        meldsCount: 3,
        nonAnkanMeldCount: 2,
        firstRiichiDiscards: null,
        handIndex: 0,
        seatAbility: seikoAbility,
        ownerWinningWaits: [],
      },
      wall: [16, 20, 24],
      prng: createPrng(5),
    });
    expect(seikoAnkanOnly.targeted).toBe(false);

    // Kei: onOtherWin -> counterAttackActive -> onSelfWin clears
    const keiPlan = requireCharacterPlan('c43_kei');
    const keiActive = applyAbilityEventTrigger({
      plan: keiPlan,
      abilityEnabled: true,
      seatAbility: createInitialSeatAbility('c43_kei'),
      event: 'onOtherWin',
    });
    expect(keiActive.counterAttackActive).toBe(true);
    const keiCleared = applyAbilityEventTrigger({
      plan: keiPlan,
      abilityEnabled: true,
      seatAbility: keiActive,
      event: 'onSelfWin',
    });
    expect(keiCleared.counterAttackActive).toBe(false);
  });

  it('C20 쿠로·C34 스미레·C40 야에·C02·C03·C09·C22·C36·C43 전체 대국 완주 및 불변식·재현 확인', () => {
    const matchA = runFullMatch({
      seed: 20261215,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c02_nodoka', 'c09_jun', 'c20_kuro', 'c22_ako'],
    });
    const matchB = runFullMatch({
      seed: 20261216,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c03_yuki', 'c34_sumire', 'c36_seiko', 'c40_yae'],
    });
    const matchC = runFullMatch({
      seed: 20261217,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c43_kei', 'c20_kuro', 'c22_ako', 'c34_sumire'],
    });

    for (const m of [matchA, matchB, matchC]) {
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
