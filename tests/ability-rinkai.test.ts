import { describe, expect, it } from 'vitest';
import {
  applyAbilityEventTrigger,
  createInitialSeatAbility,
  createMatch,
  createPrng,
  executeBeforeNormalDraw,
  getDefaultCatalog,
  getGrantedObservationKinds,
  listEligibleCopyTargets,
  listPlayableCharacters,
  observeMatch,
  requireCharacterPlan,
  resetSeatAbilityForNewRound,
  type NormalDrawContext,
} from '../src/engine';
import { schools } from '../src/components/rosters';
import { tableCount } from '../src/league/league';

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

describe('전국편 확장 4/4: 린카이 여고 5명 및 58명 완성 검증', () => {
  it('전체 명단이 12개 그룹 58명이며 장기 랭크가 CPU 13탁(휴식 2명)으로 동작한다', () => {
    expect(schools).toHaveLength(12);
    expect(listPlayableCharacters()).toHaveLength(58);
    expect(tableCount).toBe(14); // 내 탁 1 + CPU 전용 13탁 = 14탁 (56명 출전, 휴식 2명)
  });

  it('사토하·훼이위는 무능력 비간섭이며, 명화·메건·네리는 마호 복사 풀에 포함된다', () => {
    const catalog = getDefaultCatalog();
    for (const id of ['c54_satoha', 'c55_huiyu'] as const) {
      const plan = requireCharacterPlan(id, catalog);
      expect(plan.beforeOpeningDealRules).toHaveLength(0);
      expect(plan.beforeNormalDrawRules).toHaveLength(0);
      expect(plan.observationRules).toHaveLength(0);
    }

    const mahoPool = listEligibleCopyTargets({
      catalog,
      ownerPlan: requireCharacterPlan('c17_maho', catalog),
      isTeamRelay: false,
    });
    expect(mahoPool).toEqual(
      expect.arrayContaining(['c56_myeonghwa', 'c57_megan', 'c58_nelly'])
    );
    expect(mahoPool).not.toContain('c54_satoha');
    expect(mahoPool).not.toContain('c55_huiyu');
  });

  it('최명화는 동장/남장 풍패 집합을 동적으로 판정하고 마호 복사 시 좌석 자풍을 따른다', () => {
    const plan = requireCharacterPlan('c56_myeonghwa');
    const ab = createInitialSeatAbility('c56_myeonghwa');
    const wall = [0, 112, 116]; // 112=남(28), 116=서(29)

    // 동장 서가: 남(112)은 대상 아님, 서(116)는 대상
    const eastRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      context: ctx({ seatAbility: ab, seatWind: 'west', roundWind: 'east' }),
      wall,
      prng: createPrng(9),
    });
    expect(eastRes.targeted).toBe(true);
    expect(eastRes.nextWall[0]).toBe(116);

    // 남장 서가: 남(112)도 장풍으로 대상 포함
    const southRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      context: ctx({ seatAbility: ab, seatWind: 'west', roundWind: 'south' }),
      wall: [0, 112, 4],
      prng: createPrng(9),
    });
    expect(southRes.targeted).toBe(true);
    expect(southRes.nextWall[0]).toBe(112);
  });

  it('메건 다빈 듀얼은 국당 1회·텐파이 조건·3회 만료·국 초기화를 준수한다', () => {
    const plan = requireCharacterPlan('c57_megan');
    let ab = createInitialSeatAbility('c57_megan');

    ab = applyAbilityEventTrigger({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      event: 'onOpponentChasingRiichiConfirmed',
      actorSeat: 2,
    });
    expect(ab.duelTargetSeat).toBe(2);
    expect(ab.duelRemainingDraws).toBe(3);

    // 텐파이가 아니면 발동·소모되지 않음
    const nonTenpai = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      context: ctx({ seatAbility: ab, ownerWinningWaits: [] }),
      wall: [4, 0, 8],
      prng: createPrng(1),
      subjectFilter: 'duelTarget',
    });
    expect(nonTenpai.targeted).toBe(false);
    expect(nonTenpai.nextAbilityState.duelRemainingDraws).toBe(3);

    // 텐파이 상태에서 3회 소비 후 만료
    let cur = ab;
    for (let i = 0; i < 3; i += 1) {
      const r = executeBeforeNormalDraw({
        plan,
        abilityEnabled: true,
        seatAbility: cur,
        context: ctx({ seatAbility: cur, ownerWinningWaits: [0] }),
        wall: [4, 0, 8, 12],
        prng: createPrng(10 + i),
        subjectFilter: 'duelTarget',
      });
      expect(r.targeted).toBe(true);
      cur = r.nextAbilityState;
    }
    expect(cur.duelRemainingDraws).toBe(0);
    expect(cur.duelTargetSeat).toBeNull();

    // 새 국 초기화
    expect(resetSeatAbilityForNewRound(ab).duelUsedThisRound).toBe(false);
  });

  it('네리 비르살라제는 공개 파도 상태를 부여하고 저조 시에만 위험패 관측을 제공한다', () => {
    const match = createMatch({
      seed: 5801,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c58_nelly', 'c54_satoha', 'c55_huiyu', 'c56_myeonghwa'],
    });
    const obs = observeMatch(match, 0);
    expect(['high', 'normal', 'low']).toContain(obs.seats[0].roundWaveState);
    expect('wall' in obs).toBe(false);

    const plan = requireCharacterPlan('c58_nelly');
    const highAb = { ...createInitialSeatAbility('c58_nelly'), roundWaveState: 'high' as const };
    const lowAb = { ...createInitialSeatAbility('c58_nelly'), roundWaveState: 'low' as const };

    expect(
      getGrantedObservationKinds({ plan, abilityEnabled: true, context: ctx({ seatAbility: highAb }) }).has('dangerTileKinds')
    ).toBe(false);
    expect(
      getGrantedObservationKinds({ plan, abilityEnabled: true, context: ctx({ seatAbility: lowAb }) }).has('dangerTileKinds')
    ).toBe(true);
  });
});
