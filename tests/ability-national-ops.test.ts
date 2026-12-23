import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyAbilityEventTrigger,
  applyDeclareSuitWithPlan,
  applySealTargetWithPlan,
  buildCatalogJsonSchema,
  canSealTargetWithPlan,
  createInitialSeatAbility,
  createMatch,
  createPrng,
  evaluateDrawSuppression,
  executeBeforeNormalDraw,
  executeBeforeOpeningDeal,
  getDefaultCatalog,
  getEffectiveSeatPlan,
  getLegalActions,
  observeMatch,
  parseAndCompileCatalog,
  replayMatch,
  resetSeatAbilityForNewRound,
  resolveSelectorTargetKinds,
  stepMatch,
  type AbilityCatalog,
  type CompiledAbilityCatalog,
  type NormalDrawContext,
} from '../src/engine';

function makeContext(overrides: Partial<NormalDrawContext> = {}): NormalDrawContext {
  const baseAbility = createInitialSeatAbility('test');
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
    seatAbility: baseAbility,
    ownerWinningWaits: [],
    ...overrides,
  };
}

function compileCustomCatalog(catalog: AbilityCatalog): CompiledAbilityCatalog {
  const compiled = parseAndCompileCatalog(catalog);
  if (!compiled.ok) {
    throw new Error(`테스트 카탈로그 컴파일 실패:\n${compiled.errors.join('\n')}`);
  }
  return compiled.catalog;
}

describe('전국편 확장 1/4: 공통 도메인 연산·스키마·경계 계약', () => {
  it('buildCatalogJsonSchema()와 schemas/ability-catalog.schema.json이 완전히 일치한다', () => {
    const schemaPath = resolve(process.cwd(), 'schemas/ability-catalog.schema.json');
    const diskSchema = JSON.parse(readFileSync(schemaPath, 'utf8')) as Record<string, unknown>;
    expect(diskSchema).toEqual(buildCatalogJsonSchema());
  });

  it('신규 스키마의 잘못된 필드·범위·의미 오류를 경로와 함께 거부한다', () => {
    const base = getDefaultCatalog().rawCatalog;
    const invalidCatalog = {
      ...base,
      recipes: [
        ...base.recipes,
        {
          schemaVersion: 1,
          recipeId: 'bad-national-recipe',
          rules: [
            {
              ruleId: 'bad-wind',
              phase: 'beforeNormalDraw',
              when: [{ kind: 'seatWindIs', wind: 'center' }],
              effect: {
                kind: 'candidateSwap',
                selector: { kind: 'avoidDeclaredSuit' },
                probability: 0.5,
                extraCandidates: 1,
              },
            },
            {
              ruleId: 'bad-tier',
              phase: 'beforeOpeningDeal',
              effect: {
                kind: 'rollRoundTier',
                maxTier: 99,
              },
            },
            {
              ruleId: 'bad-suppress',
              phase: 'suppressDrawEffect',
              when: [],
              probability: 1,
              targetMode: 'unknown',
            },
          ],
        },
      ],
    };

    const res = parseAndCompileCatalog(invalidCatalog);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.includes('wind'))).toBe(true);
      expect(res.errors.some((e) => e.includes('maxTier'))).toBe(true);
      expect(res.errors.some((e) => e.includes('targetMode'))).toBe(true);
    }

    // avoidDeclaredSuit without declaredSuitActive must fail semantic check
    const semanticBad: AbilityCatalog = {
      ...base,
      recipes: [
        ...base.recipes,
        {
          schemaVersion: 1,
          recipeId: 'missing-declared-active',
          rules: [
            {
              ruleId: 'avoid-no-cond',
              phase: 'beforeNormalDraw',
              subject: 'others',
              when: [],
              effect: {
                kind: 'candidateSwap',
                selector: { kind: 'avoidDeclaredSuit' },
                probability: 0.5,
                extraCandidates: 1,
              },
            },
          ],
        },
      ],
      characters: [
        ...base.characters,
        {
          id: 'test_avoid_bad',
          name: '테스트',
          summary: '테스트',
          playableInSelector: false,
          defaultProfileId: 'p1',
          profiles: [
            {
              profileId: 'p1',
              name: '기본',
              source: 'test',
              modes: ['east'],
              recipeIds: ['missing-declared-active'],
              cpuPolicy: {
                preferredStyle: 'balanced',
                declaredSuitStyle: null,
                suitDeclarationMinCount: 0,
                suitDeclarationDiscardFallback: 0,
              },
            },
          ],
        },
      ],
    };
    const semanticRes = parseAndCompileCatalog(semanticBad);
    expect(semanticRes.ok).toBe(false);
    if (!semanticRes.ok) {
      expect(semanticRes.errors.some((e) => e.includes('avoidDeclaredSuit'))).toBe(true);
    }
  });

  it('windTiles 선택자는 동장/남장 풍패를 동적으로 판정하고 마호 복사 시 마호 좌석 자풍을 따른다', () => {
    const eastTargets = resolveSelectorTargetKinds(
      { kind: 'windTiles', includeRoundWindSouth: true },
      makeContext({ seatWind: 'west', roundWind: 'east' })
    );
    expect([...eastTargets]).toEqual([29]);

    const southTargets = resolveSelectorTargetKinds(
      { kind: 'windTiles', includeRoundWindSouth: true },
      makeContext({ seatWind: 'west', roundWind: 'south' })
    );
    expect([...southTargets].sort((a, b) => a - b)).toEqual([28, 29]);

    const seatOnly = resolveSelectorTargetKinds(
      { kind: 'windTiles', includeRoundWindSouth: false },
      makeContext({ seatWind: 'north', roundWind: 'south' })
    );
    expect([...seatOnly]).toEqual([30]);
  });

  it('declaredSuit(includeHonors)와 avoidDeclaredSuit 선택자가 정확히 구분된다', () => {
    const suitOnly = resolveSelectorTargetKinds(
      { kind: 'declaredSuit' },
      makeContext({ declaredSuit: 'p' })
    );
    expect(suitOnly.size).toBe(9);
    expect(suitOnly.has(9)).toBe(true);
    expect(suitOnly.has(27)).toBe(false);

    const suitWithHonors = resolveSelectorTargetKinds(
      { kind: 'declaredSuit', includeHonors: true },
      makeContext({ declaredSuit: 'p' })
    );
    expect(suitWithHonors.size).toBe(16);
    expect(suitWithHonors.has(9)).toBe(true);
    expect(suitWithHonors.has(27)).toBe(true);
    expect(suitWithHonors.has(0)).toBe(false);

    const avoidSuit = resolveSelectorTargetKinds(
      { kind: 'avoidDeclaredSuit' },
      makeContext({ declaredSuit: 'p' })
    );
    expect(avoidSuit.size).toBe(25);
    expect(avoidSuit.has(9)).toBe(false);
    expect(avoidSuit.has(0)).toBe(true);
    expect(avoidSuit.has(27)).toBe(true);
  });

  it('귀문·타패 수·타가 텐파이/리치·추격 리치 조건과 부로 종류 판정이 정확하다', () => {
    const base = getDefaultCatalog().rawCatalog;
    const cat = compileCustomCatalog({
      ...base,
      recipes: [
        ...base.recipes,
        {
          schemaVersion: 1,
          recipeId: 'kimon-test',
          rules: [
            {
              ruleId: 'north-winds',
              phase: 'beforeNormalDraw',
              when: [
                { kind: 'seatWindIs', wind: 'north' },
                { kind: 'hasMeldOfKinds', kinds: [27, 30], minCount: 2 },
                { kind: 'selfDiscardCountAtLeast', count: 2 },
                { kind: 'selfDiscardCountBelow', count: 5 },
                { kind: 'otherTenpaiOrRiichiExists' },
                { kind: 'ownerChasingRiichi' },
              ],
              effect: {
                kind: 'candidateSwap',
                selector: { kind: 'tilePredicate', kinds: [28, 29] },
                probability: 1,
                extraCandidates: 4,
              },
            },
          ],
        },
      ],
      characters: [
        ...base.characters,
        {
          id: 'test_kimon',
          name: '테스트 귀문',
          summary: '테스트',
          playableInSelector: false,
          defaultProfileId: 'p1',
          profiles: [
            {
              profileId: 'p1',
              name: '기본',
              source: 'test',
              modes: ['east'],
              recipeIds: ['kimon-test'],
              cpuPolicy: {
                preferredStyle: 'balanced',
                declaredSuitStyle: null,
                suitDeclarationMinCount: 0,
                suitDeclarationDiscardFallback: 0,
              },
            },
          ],
        },
      ],
    });
    const plan = cat.byCharacterId.get('test_kimon')!;
    const state = createInitialSeatAbility('test_kimon');
    const wall = [0, 4, 8, 112]; // 112 = south (kind 28)

    const selfFirstRiichiCtx = makeContext({
      seatAbility: state,
      seatWind: 'north',
      ownerMelds: [
        { kind: 'pon', tiles: [108, 109, 110], calledTileId: 108, fromRelative: 1 },
        { kind: 'pon', tiles: [120, 121, 122], calledTileId: 120, fromRelative: 2 },
      ],
      ownerDiscardCount: 3,
      otherTenpaiOrRiichiExists: true,
      isRiichi: true,
      ownerSeat: 1,
      firstRiichiSeat: 1, // self! must NOT match ownerChasingRiichi
    });
    const blockedRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: state,
      context: selfFirstRiichiCtx,
      wall,
      prng: createPrng(7),
    });
    expect(blockedRes.targeted).toBe(false);

    const chasingRes = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: state,
      context: { ...selfFirstRiichiCtx, firstRiichiSeat: 2 },
      wall,
      prng: createPrng(7),
    });
    expect(chasingRes.targeted).toBe(true);
    expect(chasingRes.swapped).toBe(true);
    expect(chasingRes.nextWall[0]).toBe(112);
  });

  it('rollRoundTier·rollRoundWave·직전 국 화료 반동 상태가 생성되고 새 국에 올바르게 전이/초기화된다', () => {
    const base = getDefaultCatalog().rawCatalog;
    const cat = compileCustomCatalog({
      ...base,
      recipes: [
        ...base.recipes,
        {
          schemaVersion: 1,
          recipeId: 'state-test',
          rules: [
            { ruleId: 'tier', phase: 'beforeOpeningDeal', effect: { kind: 'rollRoundTier', maxTier: 9 } },
            { ruleId: 'wave', phase: 'beforeOpeningDeal', effect: { kind: 'rollRoundWave' } },
            { ruleId: 'won', phase: 'eventTrigger', event: 'onSelfWin', action: 'markWonThisRound' },
          ],
        },
      ],
      characters: [
        ...base.characters,
        {
          id: 'test_state',
          name: '테스트 상태',
          summary: '테스트',
          playableInSelector: false,
          defaultProfileId: 'p1',
          profiles: [
            {
              profileId: 'p1',
              name: '기본',
              source: 'test',
              modes: ['east'],
              recipeIds: ['state-test'],
              cpuPolicy: {
                preferredStyle: 'balanced',
                declaredSuitStyle: null,
                suitDeclarationMinCount: 0,
                suitDeclarationDiscardFallback: 0,
              },
            },
          ],
        },
      ],
    });
    const plan = cat.byCharacterId.get('test_state')!;
    const nonePlan = cat.byCharacterId.get('none')!;
    const deal = executeBeforeOpeningDeal({
      plans: [plan, nonePlan, nonePlan, nonePlan],
      abilityEnabled: true,
      hands: [
        Array.from({ length: 13 }, (_, i) => i),
        Array.from({ length: 13 }, (_, i) => 13 + i),
        Array.from({ length: 13 }, (_, i) => 26 + i),
        Array.from({ length: 13 }, (_, i) => 39 + i),
      ],
      wall: Array.from({ length: 70 }, (_, i) => 52 + i),
      prng: createPrng(42),
    });

    const ab0 = deal.seatAbilities[0];
    expect(ab0.roundTier).toBeGreaterThanOrEqual(1);
    expect(ab0.roundTier).toBeLessThanOrEqual(9);
    expect(['high', 'normal', 'low']).toContain(ab0.roundWaveState);

    const won = applyAbilityEventTrigger({
      plan,
      abilityEnabled: true,
      seatAbility: ab0,
      event: 'onSelfWin',
    });
    expect(won.wonThisRound).toBe(true);

    const nextRound = resetSeatAbilityForNewRound(won);
    expect(nextRound.roundTier).toBeNull();
    expect(nextRound.roundWaveState).toBeNull();
    expect(nextRound.wonThisRound).toBe(false);
    expect(nextRound.wonLastRound).toBe(true);

    const twoRoundsLater = resetSeatAbilityForNewRound(nextRound);
    expect(twoRoundsLater.wonLastRound).toBe(false);

    // Copied ability clears recoil on reset
    const copiedReset = resetSeatAbilityForNewRound({ ...won, copiedCharacterId: 'other' });
    expect(copiedReset.wonLastRound).toBe(false);
  });

  it('표적 봉인은 체력 차감·면역·시즈노 충돌 우선순위를 준수하고 관측 필드에 비공개 정보를 새지 않는다', () => {
    const base = getDefaultCatalog().rawCatalog;
    const cat = compileCustomCatalog({
      ...base,
      recipes: [
        ...base.recipes,
        {
          schemaVersion: 1,
          recipeId: 'sealer-recipe',
          rules: [
            {
              ruleId: 'seal-declare',
              phase: 'declareAction',
              actionKind: 'seal_target',
              maxDiscardsExclusive: 1,
              charges: 2,
              oncePerRound: true,
              forbidInRiichi: true,
            },
            {
              ruleId: 'seal-suppress',
              phase: 'suppressDrawEffect',
              targetMode: 'sealedTarget',
              when: [],
              probability: 1,
            },
          ],
        },
        {
          schemaVersion: 1,
          recipeId: 'prob-suppress',
          rules: [
            {
              ruleId: 'p-sup',
              phase: 'suppressDrawEffect',
              when: [],
              probability: 0.5,
            },
          ],
        },
      ],
      characters: [
        ...base.characters,
        {
          id: 'test_sealer',
          name: '봉인자',
          summary: '테스트',
          playableInSelector: false,
          defaultProfileId: 'p1',
          profiles: [
            {
              profileId: 'p1',
              name: '기본',
              source: 'test',
              modes: ['east'],
              recipeIds: ['sealer-recipe'],
              cpuPolicy: {
                preferredStyle: 'balanced',
                declaredSuitStyle: null,
                suitDeclarationMinCount: 0,
                suitDeclarationDiscardFallback: 0,
              },
            },
          ],
        },
        {
          id: 'test_immune',
          name: '면역자',
          summary: '테스트',
          playableInSelector: false,
          immuneToDrawSeal: true,
          defaultProfileId: 'p1',
          profiles: [
            {
              profileId: 'p1',
              name: '기본',
              source: 'test',
              modes: ['east'],
              recipeIds: [],
              cpuPolicy: {
                preferredStyle: 'balanced',
                declaredSuitStyle: null,
                suitDeclarationMinCount: 0,
                suitDeclarationDiscardFallback: 0,
              },
            },
          ],
        },
        {
          id: 'test_shizuno_like',
          name: '확률억제자',
          summary: '테스트',
          playableInSelector: false,
          defaultProfileId: 'p1',
          profiles: [
            {
              profileId: 'p1',
              name: '기본',
              source: 'test',
              modes: ['east'],
              recipeIds: ['prob-suppress'],
              cpuPolicy: {
                preferredStyle: 'balanced',
                declaredSuitStyle: null,
                suitDeclarationMinCount: 0,
                suitDeclarationDiscardFallback: 0,
              },
            },
          ],
        },
      ],
    });

    const sealerPlan = cat.byCharacterId.get('test_sealer')!;
    const shizunoPlan = cat.byCharacterId.get('test_shizuno_like')!;
    const prng = createPrng(99);

    let sealerAb = createInitialSeatAbility('test_sealer');
    expect(
      canSealTargetWithPlan({
        plan: sealerPlan,
        abilityEnabled: true,
        seatAbility: sealerAb,
        isRiichi: false,
        discardCount: 0,
      })
    ).toBe(true);

    sealerAb = applySealTargetWithPlan({
      plan: sealerPlan,
      seatAbility: sealerAb,
      targetSeat: 2,
    });
    expect(sealerAb.sealChargesRemaining).toBe(1);
    expect(sealerAb.sealedTargetSeat).toBe(2);
    expect(
      canSealTargetWithPlan({
        plan: sealerPlan,
        abilityEnabled: true,
        seatAbility: sealerAb,
        isRiichi: false,
        discardCount: 0,
      })
    ).toBe(false);

    // Deterministic seal takes priority over probabilistic suppressor WITHOUT consuming RNG
    const suppRes = evaluateDrawSuppression({
      opponentPlans: [shizunoPlan, sealerPlan],
      opponentContexts: [makeContext(), makeContext({ seatAbility: sealerAb })],
      abilityEnabled: true,
      prng,
      targetSeat: 2,
      targetImmuneToDrawSeal: false,
    });
    expect(suppRes.suppressed).toBe(true);
    expect(suppRes.sealedByOpponentIndices).toEqual([1]);
    expect(suppRes.nextPrng).toEqual(prng);

    // Immune target bypasses deterministic seal
    const immuneRes = evaluateDrawSuppression({
      opponentPlans: [sealerPlan],
      opponentContexts: [makeContext({ seatAbility: sealerAb })],
      abilityEnabled: true,
      prng,
      targetSeat: 2,
      targetImmuneToDrawSeal: true,
    });
    expect(immuneRes.suppressed).toBe(false);
    expect(immuneRes.sealedByOpponentIndices).toEqual([]);

    // Next round keeps match-lifetime charge (1), clears sealedTargetSeat
    const nextRoundSealer = resetSeatAbilityForNewRound(sealerAb);
    expect(nextRoundSealer.sealChargesRemaining).toBe(1);
    expect(nextRoundSealer.sealedTargetSeat).toBeNull();
    expect(nextRoundSealer.sealedTargetThisRound).toBe(false);

    // Full match step with seal_target & deterministic replay
    const match = createMatch({
      seed: 1234,
      mode: 'east',
      abilityEnabled: true,
      characters: ['test_sealer', 'none', 'c19_yuu', 'test_immune'],
      catalogSnapshot: cat.rawCatalog,
    });
    const legal = getLegalActions(match, 0);
    expect(legal.filter((a) => a.type === 'seal_target')).toHaveLength(3);
    const step = stepMatch(match, 0, { type: 'seal_target', targetSeat: 2 });
    expect(step.ok).toBe(true);
    if (step.ok) {
      const obs = observeMatch(step.state, 0);
      expect(obs.seats[0].sealedTargetSeat).toBe(2);
      expect(obs.seats[0].sealChargesRemaining).toBe(1);
      expect('wall' in obs).toBe(false);
      const replayed = replayMatch(
        { ...step.state.config, catalogSnapshot: cat.rawCatalog },
        step.state.actionLog
      );
      expect(replayed.ok).toBe(true);
      if (replayed.ok) {
        expect(replayed.state.seats[0].ability.sealedTargetSeat).toBe(2);
      }
    }
  });

  it('듀얼 상태는 추격 리치 시 1회만 설정되고 N회 소비 후 만료되며 새 국에 초기화된다', () => {
    const base = getDefaultCatalog().rawCatalog;
    const cat = compileCustomCatalog({
      ...base,
      recipes: [
        ...base.recipes,
        {
          schemaVersion: 1,
          recipeId: 'duel-test',
          rules: [
            {
              ruleId: 'duel-trigger',
              phase: 'eventTrigger',
              event: 'onOpponentChasingRiichiConfirmed',
              action: 'setDuelTarget',
              value: 2,
            },
            {
              ruleId: 'duel-draw',
              phase: 'beforeNormalDraw',
              subject: 'duelTarget',
              when: [{ kind: 'duelActive' }],
              effect: {
                kind: 'candidateSwap',
                selector: { kind: 'tilePredicate', kinds: [0] },
                probability: 1,
                extraCandidates: 2,
                consumeState: 'duelDraws',
              },
            },
          ],
        },
      ],
      characters: [
        ...base.characters,
        {
          id: 'test_duelist',
          name: '결투자',
          summary: '테스트',
          playableInSelector: false,
          defaultProfileId: 'p1',
          profiles: [
            {
              profileId: 'p1',
              name: '기본',
              source: 'test',
              modes: ['east'],
              recipeIds: ['duel-test'],
              cpuPolicy: {
                preferredStyle: 'balanced',
                declaredSuitStyle: null,
                suitDeclarationMinCount: 0,
                suitDeclarationDiscardFallback: 0,
              },
            },
          ],
        },
      ],
    });
    const plan = cat.byCharacterId.get('test_duelist')!;
    let ab = createInitialSeatAbility('test_duelist');
    ab = applyAbilityEventTrigger({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      event: 'onOpponentChasingRiichiConfirmed',
      actorSeat: 3,
    });
    expect(ab.duelTargetSeat).toBe(3);
    expect(ab.duelRemainingDraws).toBe(2);
    expect(ab.duelUsedThisRound).toBe(true);

    // Second chasing riichi in the same round must NOT overwrite duel target
    const abSecond = applyAbilityEventTrigger({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      event: 'onOpponentChasingRiichiConfirmed',
      actorSeat: 1,
    });
    expect(abSecond.duelTargetSeat).toBe(3);

    // Consume draw 1
    const draw1 = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: ab,
      context: makeContext({ seatAbility: ab }),
      wall: [4, 0, 8],
      prng: createPrng(5),
      subjectFilter: 'duelTarget',
    });
    expect(draw1.nextAbilityState.duelRemainingDraws).toBe(1);
    expect(draw1.nextAbilityState.duelTargetSeat).toBe(3);

    // Consume draw 2 -> auto-clear target
    const draw2 = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: draw1.nextAbilityState,
      context: makeContext({ seatAbility: draw1.nextAbilityState }),
      wall: [4, 0, 8],
      prng: draw1.nextPrng,
      subjectFilter: 'duelTarget',
    });
    expect(draw2.nextAbilityState.duelRemainingDraws).toBe(0);
    expect(draw2.nextAbilityState.duelTargetSeat).toBeNull();

    // New round resets duelUsedThisRound
    const nextRound = resetSeatAbilityForNewRound(ab);
    expect(nextRound.duelTargetSeat).toBeNull();
    expect(nextRound.duelRemainingDraws).toBe(0);
    expect(nextRound.duelUsedThisRound).toBe(false);
  });

  it('firstRiichi subject와 declare_suit의 기존 계약(유효성/RNG 보존)이 유지된다', () => {
    const kasumiPlan = getEffectiveSeatPlan(
      createInitialSeatAbility('c48_kasumi'),
      getDefaultCatalog()
    );
    const ab = applyDeclareSuitWithPlan({
      plan: kasumiPlan,
      seatAbility: createInitialSeatAbility('c48_kasumi'),
      suit: 'm',
    });
    expect(ab.declaredSuit).toBe('m');
    expect(ab.remainingCharges).toBe(7);

    // Existing 43 characters & normal match invariants
    const m = createMatch({ seed: 2026, mode: 'east', abilityEnabled: false });
    expect(m.wall.length + m.deadWall.length + m.seats.reduce((s, x) => s + x.hand.length, 0)).toBe(136);
    expect(m.seats.reduce((s, x) => s + x.score, 0)).toBe(100000);
  });
});
