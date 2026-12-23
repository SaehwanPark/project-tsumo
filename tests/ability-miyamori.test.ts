import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../src/cpu/cpu';
import {
  applyAbilityEventTrigger,
  createInitialSeatAbility,
  createMatch,
  createPrng,
  executeBeforeNormalDraw,
  getDefaultCatalog,
  getLegalActions,
  listEligibleCopyTargets,
  observeMatch,
  replayMatch,
  requireCharacterPlan,
  resetSeatAbilityForNewRound,
  stepMatch,
  type NormalDrawContext,
} from '../src/engine';

function ctx(overrides: Partial<NormalDrawContext> = {}): NormalDrawContext {
  return {
    isMenzen: true,
    firstDoraIndicator: 0,
    publicDoraIndicators: [0],
    declaredSuit: null,
    remainingCharges: null,
    hand: [0, 1, 2, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40],
    meldsCount: 0,
    nonAnkanMeldCount: 0,
    firstRiichiDiscards: null,
    handIndex: 0,
    seatAbility: createInitialSeatAbility('none'),
    ownerWinningWaits: [],
    ...overrides,
  };
}

describe('전국편 확장 3/4: 미야모리 여고 5명 계약 검증', () => {
  it('카쿠라 쿠루미는 무능력으로 비간섭하며, 나머지 4명은 마호 복사 풀에 포함된다', () => {
    const catalog = getDefaultCatalog();
    const kurumiPlan = requireCharacterPlan('c51_kurumi', catalog);
    expect(kurumiPlan.beforeOpeningDealRules).toHaveLength(0);
    expect(kurumiPlan.beforeNormalDrawRules).toHaveLength(0);
    expect(kurumiPlan.declareActionRules).toHaveLength(0);

    const mahoPool = listEligibleCopyTargets({
      catalog,
      ownerPlan: requireCharacterPlan('c17_maho', catalog),
      isTeamRelay: false,
    });
    expect(mahoPool).toEqual(
      expect.arrayContaining(['c49_shiromi', 'c50_aislinn', 'c52_sae', 'c53_toyone'])
    );
    expect(mahoPool).not.toContain('c51_kurumi');
  });

  it('코세가와 시로미는 멘젠·6타패 경계와 직전 국 화료 반동 정지·초기화를 준수한다', () => {
    const plan = requireCharacterPlan('c49_shiromi');
    const ab = createInitialSeatAbility('c49_shiromi');
    const wall = [0, 4, 8, 12, 16];

    const earlyRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      context: ctx({ seatAbility: ab, ownerDiscardCount: 5 }),
      wall,
      prng: createPrng(1),
    });
    expect(earlyRes.targeted).toBe(false);

    const activeRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      context: ctx({ seatAbility: ab, ownerDiscardCount: 6 }),
      wall,
      prng: createPrng(1),
    });
    expect(activeRes.targeted).toBe(true);

    const won = applyAbilityEventTrigger({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      event: 'onSelfWin',
    });
    const nextRound = resetSeatAbilityForNewRound(won);
    expect(nextRound.wonLastRound).toBe(true);
    const recoilRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: nextRound,
      context: ctx({ seatAbility: nextRound, ownerDiscardCount: 8 }),
      wall,
      prng: createPrng(1),
    });
    expect(recoilRes.targeted).toBe(false);

    const recovered = resetSeatAbilityForNewRound(nextRound);
    expect(recovered.wonLastRound).toBe(false);
  });

  it('에이슬린 위샤트는 멘젠·12타패 미만 경계를 준수한다', () => {
    const plan = requireCharacterPlan('c50_aislinn');
    const ab = createInitialSeatAbility('c50_aislinn');
    const wall = [0, 4, 8, 12, 16];

    expect(
      executeBeforeNormalDraw({
        plan,
        abilityEnabled: true,
        seatAbility: ab,
        context: ctx({ seatAbility: ab, ownerDiscardCount: 11 }),
        wall,
        prng: createPrng(2),
      }).targeted
    ).toBe(true);

    expect(
      executeBeforeNormalDraw({
        plan,
        abilityEnabled: true,
        seatAbility: ab,
        context: ctx({ seatAbility: ab, ownerDiscardCount: 12 }),
        wall,
        prng: createPrng(2),
      }).targeted
    ).toBe(false);
  });

  it('우스자와 사에는 대국당 2국 한도로 타가를 봉인하고 CPU는 무능력 상대를 피한다', () => {
    const match = createMatch({
      seed: 5201,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c52_sae', 'c51_kurumi', 'c01_saki', 'c45_tomoe'],
    });
    const legal = getLegalActions(match, 0);
    expect(legal.filter((a) => a.type === 'seal_target')).toHaveLength(3);

    const obs = observeMatch(match, 0);
    const { action } = chooseCpuAction(obs, createPrng(12), { level: 'standard' });
    // Should target c01_saki (seat 2), NOT no-ability c51_kurumi or c45_tomoe!
    expect(action).toEqual({ type: 'seal_target', targetSeat: 2 });

    const stepped = stepMatch(match, 0, action);
    expect(stepped.ok).toBe(true);
    if (stepped.ok) {
      expect(stepped.state.seats[0].ability.sealChargesRemaining).toBe(1);
      expect(stepped.state.seats[0].ability.sealedTargetSeat).toBe(2);
      const replayed = replayMatch(stepped.state.config, stepped.state.actionLog);
      expect(replayed.ok).toBe(true);
    }
  });

  it('아네타이 토요네는 자기 선제 리치에서 선부를 오발동하지 않고 4부로/추격 리치에서만 발동한다', () => {
    const plan = requireCharacterPlan('c53_toyone');
    const ab = createInitialSeatAbility('c53_toyone');
    const wall = [4, 0, 8, 12];

    const selfFirst = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      context: ctx({
        seatAbility: ab,
        isRiichi: true,
        ownerSeat: 0,
        firstRiichiSeat: 0,
        ownerWinningWaits: [0],
      }),
      wall,
      prng: createPrng(3),
      subjectFilter: 'firstRiichi',
    });
    expect(selfFirst.targeted).toBe(false);

    const chasing = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      context: ctx({
        seatAbility: ab,
        isRiichi: true,
        ownerSeat: 0,
        firstRiichiSeat: 2,
        ownerWinningWaits: [0],
      }),
      wall,
      prng: createPrng(3),
      subjectFilter: 'firstRiichi',
    });
    expect(chasing.targeted).toBe(true);

    const nakedTanki = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      context: ctx({
        seatAbility: ab,
        isMenzen: false,
        nonAnkanMeldCount: 4,
        ownerWinningWaits: [0],
      }),
      wall,
      prng: createPrng(3),
      subjectFilter: 'owner',
    });
    expect(nakedTanki.targeted).toBe(true);
  });
});
