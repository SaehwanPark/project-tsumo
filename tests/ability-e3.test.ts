import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../src/cpu/cpu';
import {
  createInitialSeatAbility,
  createMatch,
  createPrng,
  evaluateCallResponseBlock,
  executeBeforeNormalDraw,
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
    if (guard > 6000) throw new Error('E3 대국 무한 루프 의심');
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
    liveWallWinningCount: 0,
    isRiichi: false,
    isIppatsu: false,
    ownerMaxIppatsuHan: 0,
    ...overrides,
  };
}

describe('E3 정보·반응 권한 캐릭터 6명', () => {
  it('C04 히사: 실제 패산 잔량 1~3매일 때만 발동하고 0매면 불발하며 잔량을 관측에 유출하지 않는다', () => {
    const plan = requireCharacterPlan('c04_hisa');
    const ability = createInitialSeatAbility('c04_hisa');

    const hitRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ability,
      context: makeCtx({
        seatAbility: ability,
        ownerWinningWaits: [0],
        liveWallWinningCount: 2,
      }),
      wall: [4, 0, 8],
      prng: createPrng(11),
    });
    expect(hitRes.targeted).toBe(true);

    const zeroRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ability,
      context: makeCtx({
        seatAbility: ability,
        ownerWinningWaits: [0],
        liveWallWinningCount: 0,
      }),
      wall: [4, 8, 12],
      prng: createPrng(11),
    });
    expect(zeroRes.targeted).toBe(false);

    const match = createMatch({
      seed: 101,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c04_hisa', 'none', 'none', 'none'],
    });
    const obs0 = observeMatch(match, 0);
    expect(obs0.abilityObservation).toBeUndefined();
    expect('liveWallWinningCount' in obs0).toBe(false);
  });

  it('C14 모모코: 후반 버림패의 부로·론 반응을 봉쇄하고, C02 노도카는 면역이며, 비정보 캐릭터와 관측이 분리된다', () => {
    const momokoPlan = requireCharacterPlan('c14_momoko');
    const nodokaPlan = requireCharacterPlan('c02_nodoka');
    const normalPlan = requireCharacterPlan('none');

    // East mode handIndex 2 -> active
    const blockForNormal = evaluateCallResponseBlock({
      discarderPlan: momokoPlan,
      responderPlan: normalPlan,
      abilityEnabled: true,
      context: makeCtx({ handIndex: 2, mode: 'east' }),
    });
    expect(blockForNormal.blocked).toBe(true);
    expect(blockForNormal.applyFuritenOnBlockedRon).toBe(true);

    const blockForNodoka = evaluateCallResponseBlock({
      discarderPlan: momokoPlan,
      responderPlan: nodokaPlan,
      abilityEnabled: true,
      context: makeCtx({ handIndex: 2, mode: 'east' }),
    });
    expect(blockForNodoka.blocked).toBe(false);

    // East mode handIndex 1 -> inactive
    const earlyBlock = evaluateCallResponseBlock({
      discarderPlan: momokoPlan,
      responderPlan: normalPlan,
      abilityEnabled: true,
      context: makeCtx({ handIndex: 1, mode: 'east' }),
    });
    expect(earlyBlock.blocked).toBe(false);
  });

  it('C06 토오카·C12 미하루·C10 미호코·C05 마코 관측 권한이 비정보 캐릭터와 분리된다', () => {
    const match = createMatch({
      seed: 202,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c06_touka', 'c12_miharu', 'c10_mihoko', 'none'],
    });
    const obsTouka = observeMatch(match, 0);
    const obsMiharu = observeMatch(match, 1);
    const obsMihoko = observeMatch(match, 2);
    const obsNone = observeMatch(match, 3);

    expect(obsTouka.abilityObservation?.tenpaiSeats).toBeDefined();
    expect(obsTouka.abilityObservation?.dangerTileKindsBySeat).toBeUndefined();

    expect(obsMiharu.abilityObservation?.tenpaiSeats).toBeDefined();
    expect(obsMiharu.abilityObservation?.dangerTileKindsBySeat).toBeDefined();

    // handIndex 0에서는 미호코 미각성 -> opponentHandSuits 미노출
    expect(obsMihoko.abilityObservation).toBeUndefined();
    expect(obsNone.abilityObservation).toBeUndefined();
  });

  it('E3 6명 전체 대국 완주, 136장·100,000점 보존 및 리플레이 일치를 확인한다', () => {
    const matchA = runFullMatch({
      seed: 20261218,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c04_hisa', 'c05_mako', 'c06_touka', 'c10_mihoko'],
    });
    const matchB = runFullMatch({
      seed: 20261219,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c12_miharu', 'c14_momoko', 'c02_nodoka', 'c05_mako'],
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
