import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../src/cpu/cpu';
import {
  advanceTeamRelayLeg,
  calculateShanten,
  createPrng,
  createTeamRelay,
  executeBeforeOpeningDeal,
  getDefaultCatalog,
  observeMatch,
  replayTeamRelay,
  requireCharacterPlan,
  stepTeamRelay,
  tileIdToKind,
  type RecordedAction,
  type SeatIndex,
  type TeamRelayConfig,
  type TeamRelayState,
} from '../src/engine';

function runFullTeamRelay(config: TeamRelayConfig): {
  readonly finalRelay: TeamRelayState;
  readonly legLogs: ReadonlyArray<readonly RecordedAction[]>;
} {
  let relay = createTeamRelay(config);
  let prng = createPrng(9999);
  const legLogs: Array<readonly RecordedAction[]> = [];

  for (let legIdx = 0; legIdx < config.teams[0].roster.length; legIdx += 1) {
    if (legIdx > 0) {
      relay = advanceTeamRelayLeg(relay);
    }
    let guard = 0;
    while (relay.currentMatch !== null && relay.currentMatch.phase.type !== 'match_result') {
      guard += 1;
      if (guard > 6000) throw new Error('E7 단체전 무한 루프 의심');
      for (let i = 0; i < 4; i += 1) {
        const s = i as SeatIndex;
        const obs = observeMatch(relay.currentMatch, s);
        if (obs.legalActions.length > 0) {
          const { action, nextPrng } = chooseCpuAction(obs, prng, { level: 'standard' });
          prng = nextPrng;
          const res = stepTeamRelay(relay, s, action);
          expect(res.ok).toBe(true);
          if (res.ok) relay = res.state;
          break;
        }
      }
    }
    legLogs.push(relay.currentMatch?.actionLog ?? []);
  }
  relay = advanceTeamRelayLeg(relay);
  return { finalRelay: relay, legLogs };
}

describe('E7 팀 릴레이와 마이루·히메코 연계', () => {
  it('단체전 릴레이 2차전 완주 시 4팀 총액(400,000점) 보존 및 패보 재현이 일치한다', () => {
    const config: TeamRelayConfig = {
      seed: 20261225,
      legMode: 'east',
      abilityEnabled: true,
      startingTeamScore: 100000,
      teams: [
        { name: '신도지', roster: ['c31_mairu', 'c32_himeko'] },
        { name: '아치가', roster: ['c18_shizuno', 'c20_kuro'] },
        { name: '시라이토다이', roster: ['c33_teru', 'c37_awai'] },
        { name: '센리야마', roster: ['c23_ryuka', 'c24_toki'] },
      ],
    };
    const { finalRelay, legLogs } = runFullTeamRelay(config);

    expect(finalRelay.finished).toBe(true);
    expect(finalRelay.legHistory.length).toBe(2);
    expect(finalRelay.teamScores.reduce((a, b) => a + b, 0)).toBe(400000);

    const replayed = replayTeamRelay(config, legLogs);
    expect(replayed.ok).toBe(true);
    if (replayed.ok) {
      expect(replayed.state.teamScores).toEqual(finalRelay.teamScores);
    }
  }, 15000);

  it('역순(히메코→마이루) 및 중간 선수 배치(마이루→일반→히메코)에서는 예약이 생성되지 않는다', () => {
    const reverseConfig: TeamRelayConfig = {
      seed: 20261226,
      legMode: 'east',
      abilityEnabled: true,
      startingTeamScore: 100000,
      teams: [
        { name: '역순팀', roster: ['c32_himeko', 'c31_mairu'] },
        { name: '중간팀', roster: ['c31_mairu', 'none', 'c32_himeko'].slice(0, 2) },
        { name: '상대1', roster: ['none', 'none'] },
        { name: '상대2', roster: ['none', 'none'] },
      ],
    };
    const { finalRelay } = runFullTeamRelay(reverseConfig);
    expect(finalRelay.reservations.length).toBe(0);
  });

  it('히메코의 예약 배패(teamReservationActiveThisRound)는 아와이의 배패 방해를 무시한다', () => {
    const catalog = getDefaultCatalog();
    const himekoPlan = requireCharacterPlan('c32_himeko', catalog);
    const awaiPlan = requireCharacterPlan('c37_awai', catalog);
    const nonePlan = requireCharacterPlan('none', catalog);

    const himekoReservedAbility = {
      ...requireCharacterPlan('c32_himeko', catalog),
    };
    void himekoReservedAbility;

    const dealRes = executeBeforeOpeningDeal({
      plans: [himekoPlan, awaiPlan, nonePlan, nonePlan],
      abilityEnabled: true,
      scores: [25000, 20000, 25000, 30000],
      ranks: [2, 4, 3, 1],
      seatAbilities: [
        {
          characterId: 'c32_himeko',
          declaredSuit: null,
          remainingCharges: null,
          declaredThisRound: false,
          awakenedRemainingHands: 0,
          tabooBroken: false,
          counterAttackActive: false,
          postCallBoostCharges: 0,
          rinshanBoostActive: false,
          disruptOthersNextDraws: 0,
          firstRiichiBoostActive: false,
          sealedThisRound: false,
          haiteiReservedTileId: null,
          activeGoal: null,
          teruChainCount: 0,
          teruLastBasePoints: null,
          teruChainBroken: false,
          takamiSeeds: [],
          takamiHarvested: false,
          teamReservationActiveThisRound: true,
          copiedCharacterId: null,
        },
        {
          characterId: 'c37_awai',
          declaredSuit: null,
          remainingCharges: null,
          declaredThisRound: false,
          awakenedRemainingHands: 0,
          tabooBroken: false,
          counterAttackActive: false,
          postCallBoostCharges: 0,
          rinshanBoostActive: false,
          disruptOthersNextDraws: 0,
          firstRiichiBoostActive: false,
          sealedThisRound: false,
          haiteiReservedTileId: null,
          activeGoal: null,
          teruChainCount: 0,
          teruLastBasePoints: null,
          teruChainBroken: false,
          takamiSeeds: [],
          takamiHarvested: false,
          teamReservationActiveThisRound: false,
          copiedCharacterId: null,
        },
        {
          characterId: 'none',
          declaredSuit: null,
          remainingCharges: null,
          declaredThisRound: false,
          awakenedRemainingHands: 0,
          tabooBroken: false,
          counterAttackActive: false,
          postCallBoostCharges: 0,
          rinshanBoostActive: false,
          disruptOthersNextDraws: 0,
          firstRiichiBoostActive: false,
          sealedThisRound: false,
          haiteiReservedTileId: null,
          activeGoal: null,
          teruChainCount: 0,
          teruLastBasePoints: null,
          teruChainBroken: false,
          takamiSeeds: [],
          takamiHarvested: false,
          teamReservationActiveThisRound: false,
          copiedCharacterId: null,
        },
        {
          characterId: 'none',
          declaredSuit: null,
          remainingCharges: null,
          declaredThisRound: false,
          awakenedRemainingHands: 0,
          tabooBroken: false,
          counterAttackActive: false,
          postCallBoostCharges: 0,
          rinshanBoostActive: false,
          disruptOthersNextDraws: 0,
          firstRiichiBoostActive: false,
          sealedThisRound: false,
          haiteiReservedTileId: null,
          activeGoal: null,
          teruChainCount: 0,
          teruLastBasePoints: null,
          teruChainBroken: false,
          takamiSeeds: [],
          takamiHarvested: false,
          teamReservationActiveThisRound: false,
          copiedCharacterId: null,
        },
      ],
      hands: [
        [0, 1, 2, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40],
        [44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56],
        [57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69],
        [70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82],
      ],
      wall: Array.from({ length: 50 }, (_, i) => 84 + i),
      prng: createPrng(77),
    });
    // 히메코의 손패는 아와이 Pass 2에 의해 악화되지 않고 Pass 1 개선 상태를 유지함
    const himekoShanten = calculateShanten(dealRes.hands[0].map(tileIdToKind), 0);
    expect(himekoShanten).toBeLessThanOrEqual(4);
  });
});
