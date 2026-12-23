import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../src/cpu/cpu';
import {
  advanceTeamRelayLeg,
  createMatch,
  createPrng,
  createTeamRelay,
  getDefaultCatalog,
  observeMatch,
  replayMatch,
  replayTeamRelay,
  stepMatch,
  stepTeamRelay,
  TOTAL_TILES,
  type CharacterId,
  type MatchConfig,
  type MatchState,
  type SeatIndex,
} from '../src/engine';
import {
  parseSavedMatch,
  type SavedMatchRecord,
} from '../src/storage/match-storage';

const NO_ABILITY_REF_IDS = new Set([
  'C08',
  'C26',
  'C27',
  'C29',
  'C30',
  'C38',
  'C39',
]);

function countAllTiles(state: MatchState): number {
  const seatTiles = state.seats.reduce((sum, seat) => {
    const meldTiles = seat.melds.reduce((mSum, m) => mSum + m.tiles.length, 0);
    const activeDiscards = seat.discards.filter(
      (d) => d.calledBySeat === null,
    ).length;
    return sum + seat.hand.length + activeDiscards + meldTiles;
  }, 0);
  return seatTiles + state.wall.length + state.deadWall.length;
}

function getTotalPoints(state: MatchState): number {
  const seatPoints = state.seats.reduce((sum, s) => sum + s.score, 0);
  return seatPoints + state.kyoutaku * 1000;
}

function runFullMatch(config: MatchConfig, prngSeed = 9001): MatchState {
  let state = createMatch(config);
  let prng = createPrng(prngSeed);
  let guard = 0;
  while (state.phase.type !== 'match_result') {
    guard += 1;
    if (guard > 6000) {
      throw new Error(`E9 대국 무한 루프 의심 (seed=${config.seed})`);
    }
    for (let i = 0; i < 4; i += 1) {
      const seat = i as SeatIndex;
      const obs = observeMatch(state, seat);
      if (obs.legalActions.length > 0) {
        const { action, nextPrng } = chooseCpuAction(obs, prng, {
          level: 'standard',
        });
        prng = nextPrng;
        const res = stepMatch(state, seat, action);
        expect(res.ok).toBe(true);
        if (res.ok) state = res.state;
        break;
      }
    }
  }
  return state;
}

describe('E9 43명 전체 통합 검증과 PvC 플레이 평가', () => {
  it('카탈로그에 C01~C43 43명과 기존 4명·none이 누락·중복 없이 등록되고 무능력/구현이 구별된다', () => {
    const catalog = getDefaultCatalog();
    const expectedRefIds = Array.from(
      { length: 43 },
      (_, idx) => `C${String(idx + 1).padStart(2, '0')}`,
    );

    const refMap = new Map<string, CharacterId>();
    for (const def of catalog.characterList) {
      if (def.refId) {
        expect(refMap.has(def.refId)).toBe(false);
        refMap.set(def.refId, def.id);
      }
    }

    for (const refId of expectedRefIds) {
      const charId = refMap.get(refId);
      expect(charId, `${refId} 누락`).toBeDefined();
      const plan = catalog.byCharacterId.get(charId!);
      expect(plan).toBeDefined();
      const ruleCount =
        plan!.beforeOpeningDealRules.length +
        plan!.beforeNormalDrawRules.length +
        plan!.beforeRinshanDrawRules.length +
        plan!.beforeCallResponseRules.length +
        plan!.beforeDiscardLegalRules.length +
        plan!.beforeSettlementRules.length +
        plan!.suppressDrawEffectRules.length +
        plan!.observationRules.length +
        plan!.declareActionRules.length +
        plan!.eventTriggerRules.length;
      if (NO_ABILITY_REF_IDS.has(refId)) {
        expect(ruleCount).toBe(0);
        expect(plan!.copyPoolPolicy).toBeNull();
      } else {
        expect(ruleCount > 0 || plan!.copyPoolPolicy !== null).toBe(true);
      }
    }

    for (const origId of ['none']) {
      expect(catalog.byCharacterId.has(origId)).toBe(true);
    }
    for (const removed of ['collector', 'painter', 'twins', 'sentinel']) {
      expect(catalog.byCharacterId.has(removed)).toBe(false);
    }
    expect(catalog.byCharacterId.size).toBe(59);
  });

  it('전체 플레이 가능 캐릭터가 모두 실제 대국을 완주하고 136장·100,000점·결정론적 재현을 지킨다', () => {
    const catalog = getDefaultCatalog();
    const playableIds = [...catalog.byCharacterId.keys()].filter(
      (id) => id !== 'none',
    );
    expect(playableIds.length).toBe(58);

    for (let groupIdx = 0; groupIdx < playableIds.length; groupIdx += 4) {
      const slice = playableIds.slice(groupIdx, groupIdx + 4);
      while (slice.length < 4) slice.push('none');
      const characters = slice as [
        CharacterId,
        CharacterId,
        CharacterId,
        CharacterId,
      ];
      const config: MatchConfig = {
        mode: 'east',
        seed: 7000 + groupIdx,
        abilityEnabled: true,
        characters,
        catalogSnapshot: catalog.rawCatalog,
      };
      const finalState = runFullMatch(config, 5000 + groupIdx);
      expect(finalState.phase.type).toBe('match_result');
      expect(countAllTiles(finalState)).toBe(TOTAL_TILES);
      expect(getTotalPoints(finalState)).toBe(100000);

      const replayed = replayMatch(finalState.config, finalState.actionLog);
      expect(replayed.ok).toBe(true);
      if (replayed.ok) {
        expect(replayed.state.seats.map((s) => s.score)).toEqual(
          finalState.seats.map((s) => s.score),
        );
        expect(replayed.state.phase).toEqual(finalState.phase);
      }
    }
  }, 30000);

  it('중복 출전 금지·억제/면역/예약/생존 상호작용 및 저장 스냅샷 호환을 확인한다', () => {
    const catalog = getDefaultCatalog();
    const configs: Array<
      [CharacterId, CharacterId, CharacterId, CharacterId]
    > = [
      ['c17_maho', 'c17_maho', 'c17_maho', 'c17_maho'],
      ['c37_awai', 'c37_awai', 'c37_awai', 'c37_awai'],
      ['c07_koromo', 'c07_koromo', 'c07_koromo', 'c07_koromo'],
      ['c28_kirame', 'c28_kirame', 'c28_kirame', 'c28_kirame'],
      ['c18_shizuno', 'c07_koromo', 'c14_momoko', 'c28_kirame'],
    ];

    configs.forEach((characters, idx) => {
      if (new Set(characters).size < 4) {
        const config = { mode: 'east', seed: 8100 + idx, abilityEnabled: true, characters } as const;
        expect(() => createMatch(config)).toThrow('같은 캐릭터');
        expect(replayMatch(config, []).ok).toBe(true);
        return;
      }
      const finalState = runFullMatch(
        {
          mode: 'east',
          seed: 8100 + idx,
          abilityEnabled: true,
          characters,
          catalogSnapshot: catalog.rawCatalog,
        },
        6100 + idx,
      );
      expect(finalState.phase.type).toBe('match_result');
      expect(countAllTiles(finalState)).toBe(TOTAL_TILES);
      expect(getTotalPoints(finalState)).toBe(100000);

      const saved: SavedMatchRecord = {
        schemaVersion: 2,
        config: finalState.config,
        actionLog: finalState.actionLog.slice(0, 10),
        cpuPrng: createPrng(6100 + idx),
        savedAt: '2026-12-14T00:00:00.000Z',
      };
      const parsed = parseSavedMatch(JSON.parse(JSON.stringify(saved)));
      expect(parsed).not.toBeNull();
      expect(parsed?.config.characters).toEqual(characters);
      expect(parsed?.config.catalogSnapshot?.catalogVersion).toBe(
        catalog.catalogVersion,
      );
    });
  });

  it('단체전 릴레이(마이루·히메코·아와이·마호)가 전 차전을 완주하고 400,000점과 재현을 지킨다', () => {
    let relay = createTeamRelay({
      legMode: 'east',
      seed: 9500,
      abilityEnabled: true,
      startingTeamScore: 100000,
      teams: [
        { name: '아치가·유메노', roster: ['c31_mairu', 'c32_himeko', 'c17_maho'] },
        { name: '시라이토다이', roster: ['c33_teru', 'c37_awai', 'c35_takami'] },
        { name: '키요스미', roster: ['c01_saki', 'c02_nodoka', 'c04_hisa'] },
        { name: '류몬부치', roster: ['c07_koromo', 'c06_touka', 'c08_hajime'] },
      ],
    });

    let prng = createPrng(9501);
    let guard = 0;
    while (!relay.finished) {
      guard += 1;
      if (guard > 20000) throw new Error('E9 릴레이 무한 루프 의심');
      if (relay.currentMatch === null) break;
      if (relay.currentMatch.phase.type === 'match_result') {
        relay = advanceTeamRelayLeg(relay);
        continue;
      }
      for (let i = 0; i < 4; i += 1) {
        const seat = i as SeatIndex;
        const obs = observeMatch(relay.currentMatch, seat);
        if (obs.legalActions.length > 0) {
          const { action, nextPrng } = chooseCpuAction(obs, prng, {
            level: 'standard',
          });
          prng = nextPrng;
          const res = stepTeamRelay(relay, seat, action);
          expect(res.ok).toBe(true);
          if (res.ok) relay = res.state;
          break;
        }
      }
    }

    const totalTeamScore = relay.teamScores.reduce((a, b) => a + b, 0);
    expect(totalTeamScore).toBe(400000);

    const replayed = replayTeamRelay(
      relay.config,
      relay.legHistory.map((h) => h.actionLog),
    );
    expect(replayed.ok).toBe(true);
    if (replayed.ok) {
      expect(replayed.state.teamScores).toEqual(relay.teamScores);
    }
  });
});
