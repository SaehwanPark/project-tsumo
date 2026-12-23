import { describe, expect, it } from 'vitest';
import {
  createInitialSeatAbility,
  createMatch,
  createPrng,
  executeBeforeNormalDraw,
  getDefaultCatalog,
  listEligibleCopyTargets,
  observeMatch,
  requireCharacterPlan,
  resetSeatAbilityForNewRound,
  stepMatch,
} from '../src/engine';

describe('전국편 확장 2/4: 에이스이 여고 5명 계약 검증', () => {
  it('카리쥬쿠 토모에는 무능력으로 비간섭하며, 나머지 4명은 마호 복사 풀에 포함된다', () => {
    const catalog = getDefaultCatalog();
    const tomoePlan = requireCharacterPlan('c45_tomoe', catalog);
    expect(tomoePlan.beforeOpeningDealRules).toHaveLength(0);
    expect(tomoePlan.beforeNormalDrawRules).toHaveLength(0);
    expect(tomoePlan.declareActionRules).toHaveLength(0);

    const mahoPool = listEligibleCopyTargets({
      catalog,
      ownerPlan: requireCharacterPlan('c17_maho', catalog),
      isTeamRelay: false,
    });
    expect(mahoPool).toEqual(
      expect.arrayContaining(['c44_komaki', 'c46_haru', 'c47_hatsumi', 'c48_kasumi'])
    );
    expect(mahoPool).not.toContain('c45_tomoe');
  });

  it('진다이 코마키는 국 시작 시 1~9단계 상태를 공개 부여하고 새 국 전이 시 초기화한다', () => {
    const match = createMatch({
      seed: 4401,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c44_komaki', 'c45_tomoe', 'c46_haru', 'c47_hatsumi'],
    });
    const obs = observeMatch(match, 0);
    expect(obs.seats[0].roundTier).toBeGreaterThanOrEqual(1);
    expect(obs.seats[0].roundTier).toBeLessThanOrEqual(9);
    expect(obs.seats[1].roundTier).toBeNull();
    expect(resetSeatAbilityForNewRound(match.seats[0].ability).roundTier).toBeNull();
  });

  it('우스즈미 하츠미는 북가일 때만 동·북 및 이귀문 남·서를 발동한다', () => {
    const plan = requireCharacterPlan('c47_hatsumi');
    const ab = createInitialSeatAbility('c47_hatsumi');
    const wall = [0, 4, 8, 108]; // 108 = east (27)

    const eastWindRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      context: {
        isMenzen: false,
        firstDoraIndicator: 0,
        publicDoraIndicators: [0],
        declaredSuit: null,
        remainingCharges: null,
        hand: [],
        meldsCount: 0,
        nonAnkanMeldCount: 0,
        firstRiichiDiscards: null,
        handIndex: 0,
        seatAbility: ab,
        ownerWinningWaits: [],
        seatWind: 'east',
      },
      wall,
      prng: createPrng(77),
    });
    expect(eastWindRes.targeted).toBe(false);

    const northWindRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      context: {
        isMenzen: false,
        firstDoraIndicator: 0,
        publicDoraIndicators: [0],
        declaredSuit: null,
        remainingCharges: null,
        hand: [],
        meldsCount: 0,
        nonAnkanMeldCount: 0,
        firstRiichiDiscards: null,
        handIndex: 0,
        seatAbility: ab,
        ownerWinningWaits: [],
        seatWind: 'north',
      },
      wall,
      prng: createPrng(77),
    });
    expect(northWindRes.targeted).toBe(true);
  });

  it('이와토 카스미는 색 선언 후 7회 차감 및 타가의 선언색 회피를 수행하며 비공개 정보를 노출하지 않는다', () => {
    const match = createMatch({
      seed: 4801,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c48_kasumi', 'none', 'none', 'none'],
    });
    const declared = stepMatch(match, 0, { type: 'declare_suit', suit: 's' });
    expect(declared.ok).toBe(true);
    if (!declared.ok) return;

    const obs = observeMatch(declared.state, 1);
    expect(obs.seats[0].declaredSuit).toBe('s');
    expect(obs.seats[0].remainingCharges).toBe(7);
    expect('wall' in obs).toBe(false);

    const plan = requireCharacterPlan('c48_kasumi');
    const ab = declared.state.seats[0].ability;
    // Opponent draw avoids declared suit ('s' = 72..107) without consuming Kasumi's charge
    const oppRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      context: {
        isMenzen: true,
        firstDoraIndicator: 0,
        publicDoraIndicators: [0],
        declaredSuit: 's',
        remainingCharges: 7,
        hand: [],
        meldsCount: 0,
        nonAnkanMeldCount: 0,
        firstRiichiDiscards: null,
        handIndex: 0,
        seatAbility: ab,
        ownerWinningWaits: [],
      },
      wall: [72, 0, 4, 8],
      prng: createPrng(5),
      subjectFilter: 'others',
    });
    expect(oppRes.targeted).toBe(true);
    expect(oppRes.nextAbilityState.remainingCharges).toBe(7);
  });
});
