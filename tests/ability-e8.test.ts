import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../src/cpu/cpu';
import {
  createInitialSeatAbility,
  createMatch,
  createPrng,
  getDefaultCatalog,
  getEffectiveSeatPlan,
  listEligibleCopyTargets,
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
    if (guard > 6000) throw new Error('E8 대국 무한 루프 의심');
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

describe('E8 마호의 능력 복사와 상태 결합', () => {
  it('복사 풀 정책은 자기 자신·순환 복사·무능력·개인전 팀전용을 제외하고 적격 캐릭터를 모두 포함한다', () => {
    const catalog = getDefaultCatalog();
    const mahoPlan = requireCharacterPlan('c17_maho', catalog);
    const soloPool = listEligibleCopyTargets({
      catalog,
      ownerPlan: mahoPlan,
      isTeamRelay: false,
    });

    expect(soloPool).not.toContain('c17_maho');
    expect(soloPool).not.toContain('none');
    expect(soloPool).not.toContain('c08_hajime');
    expect(soloPool).not.toContain('c32_himeko');
    for (const id of ['collector', 'painter', 'twins', 'sentinel']) {
      expect(soloPool).not.toContain(id);
    }
    expect(soloPool).toContain('c01_saki');
    expect(soloPool).toContain('c37_awai');
    expect(soloPool.length).toBeGreaterThanOrEqual(30);

    for (const cid of soloPool) {
      const plan = getEffectiveSeatPlan(
        { ...createInitialSeatAbility('c17_maho'), copiedCharacterId: cid },
        catalog
      );
      expect(plan.characterId).toBe(cid);
    }
  });

  it('마호는 정체성(c17_maho)을 유지하며 국 시작 시 능력을 복사하고, 새 국 전이 시 이전 복사 상태를 정리한다', () => {
    const match = createMatch({
      seed: 20261227,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c17_maho', 'c17_maho', 'painter', 'c20_kuro'],
    });
    const obs0 = observeMatch(match, 0);
    const obs1 = observeMatch(match, 1);

    expect(obs0.seats[0].characterId).toBe('c17_maho');
    expect(obs0.seats[0].copiedCharacterId).not.toBeNull();
    expect(obs1.seats[1].copiedCharacterId).not.toBeNull();

    // 새 국 전이 시 copiedCharacterId 및 복사 중 누적 상태 초기화
    const dirtyCopyState = {
      ...match.seats[0].ability,
      tabooBroken: true,
      awakenedRemainingHands: 2,
      teruChainCount: 3,
      takamiSeeds: [0, 4],
    };
    const reset = resetSeatAbilityForNewRound(dirtyCopyState);
    expect(reset.copiedCharacterId).toBeNull();
    expect(reset.tabooBroken).toBe(false);
    expect(reset.awakenedRemainingHands).toBe(0);
    expect(reset.teruChainCount).toBe(0);
    expect(reset.takamiSeeds).toEqual([]);
  });

  it('마호 포함 대국이 완주되고 136장·100,000점 보존과 리플레이 일치를 지킨다', () => {
    const match = runFullMatch({
      seed: 20261228,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c17_maho', 'c17_maho', 'c18_shizuno', 'c28_kirame'],
    });

    expect(match.phase.type).toBe('match_result');
    expect(match.seats.reduce((sum, s) => sum + s.score, 0) + match.kyoutaku * 1000).toBe(100000);
    const allIds = [
      ...match.wall,
      ...match.deadWall,
      ...match.seats.flatMap((s) => [
        ...s.hand,
        ...s.melds.flatMap((md) => md.tiles),
        ...s.discards.filter((d) => d.calledBySeat === null).map((d) => d.tileId),
      ]),
    ];
    expect(allIds.length).toBe(TOTAL_TILES);
    expect(new Set(allIds).size).toBe(TOTAL_TILES);

    const replayed = replayMatch(
      { ...match.config, catalogSnapshot: match.catalogSnapshot },
      match.actionLog
    );
    expect(replayed.ok).toBe(true);
    if (replayed.ok) {
      expect(replayed.state.phase).toEqual(match.phase);
    }
  });
});
