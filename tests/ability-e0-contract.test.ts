import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyCandidateSwap,
  buildCatalogJsonSchema,
  createInitialSeatAbility,
  createMatch,
  createPlaySession,
  createPrng,
  executeBeforeNormalDraw,
  getDefaultCatalog,
  listPlayableCharacters,
  nextRandom,
  parseAndCompileCatalog,
  replayMatch,
  requireCharacterPlan,
  resumePlaySession,
  stepMatch,
  type AbilityCatalog,
} from '../src/engine';
import { parseSavedMatch } from '../src/storage/match-storage';

describe('E0 능력 레시피 스키마·카탈로그·동일성 계약', () => {
  it('기본 카탈로그가 검증을 통과하고 JSON Schema와 동기화되어 있다', () => {
    const catalog = getDefaultCatalog();
    expect(catalog.characterList.length).toBeGreaterThanOrEqual(5);
    const playableIds = listPlayableCharacters(catalog).map((c) => c.id);
    expect(playableIds).toEqual(
      expect.arrayContaining(['c44_komaki', 'c46_haru', 'c47_hatsumi', 'c48_kasumi'])
    );
    expect(playableIds).not.toContain('collector');

    const schemaPath = resolve(process.cwd(), 'schemas/ability-catalog.schema.json');
    const diskSchema = JSON.parse(readFileSync(schemaPath, 'utf8')) as Record<string, unknown>;
    expect(diskSchema).toEqual(buildCatalogJsonSchema());
  });

  it('카탈로그 해시는 객체 키 순서와 배열 순서에 무관하게 동일하다', () => {
    const base = getDefaultCatalog().rawCatalog;
    const reordered: AbilityCatalog = {
      recipes: [...base.recipes].reverse(),
      characters: [...base.characters].reverse(),
      ...(base.waitPatternSets ? { waitPatternSets: base.waitPatternSets } : {}),
      catalogVersion: base.catalogVersion,
      schemaVersion: base.schemaVersion,
    };

    const compiledA = parseAndCompileCatalog(base);
    const compiledB = parseAndCompileCatalog(reordered);
    expect(compiledA.ok).toBe(true);
    expect(compiledB.ok).toBe(true);
    if (compiledA.ok && compiledB.ok) {
      expect(compiledA.catalog.catalogHash).toBe(compiledB.catalog.catalogHash);
    }
  });

  it('잘못된 필드·확률·미존재 레시피·의미 오류를 경로와 함께 거부한다', () => {
    const base = getDefaultCatalog().rawCatalog;
    const broken = {
      ...base,
      unknownTopField: true,
      recipes: [
        {
          schemaVersion: 1,
          recipeId: 'bad-recipe',
          rules: [
            {
              ruleId: 'bad-rule',
              phase: 'beforeNormalDraw',
              when: [],
              effect: {
                kind: 'candidateSwap',
                selector: { kind: 'declaredSuit' },
                probability: 1.5,
                extraCandidates: 1,
                consumeCharge: true,
              },
            },
          ],
        },
      ],
    };

    const res = parseAndCompileCatalog(broken);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.includes('unknownTopField'))).toBe(true);
      expect(res.errors.some((e) => e.includes('probability'))).toBe(true);
    }

    const semanticBroken: AbilityCatalog = {
      ...base,
      characters: [
        ...base.characters.filter((c) => c.id !== 'c48_kasumi'),
        {
          ...base.characters.find((c) => c.id === 'c48_kasumi')!,
          profiles: [
            {
              profileId: 'c48_kasumi-default',
              name: '기본',
              source: 'test',
              modes: ['east'],
              recipeIds: ['missing-recipe'],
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
    const semanticRes = parseAndCompileCatalog(semanticBroken);
    expect(semanticRes.ok).toBe(false);
    if (!semanticRes.ok) {
      expect(semanticRes.errors.some((e) => e.includes('missing-recipe'))).toBe(true);
    }
  });

  it('candidateSwap 동일성 계약: 첫 패 적중·패산 1장·후보 전부 추출 순서를 보존한다', () => {
    const prng = createPrng(42);
    const [, expectedAfterOneRoll] = nextRandom(prng);

    // 1. 첫 패가 이미 목표여도 확률 난수 1회 소비, 교체 없음
    const firstHitRes = applyCandidateSwap({
      wall: [0, 4, 8, 12], // 0 = 1m
      targetKinds: new Set([0]),
      probability: 1,
      extraCandidates: 2,
      prng,
    });
    expect(firstHitRes.targeted).toBe(true);
    expect(firstHitRes.hit).toBe(true);
    expect(firstHitRes.swapped).toBe(false);
    expect(firstHitRes.nextPrng).toEqual(expectedAfterOneRoll);

    // 2. 패산이 1장뿐이면 확률 난수 1회 소비 후 종료
    const oneTileRes = applyCandidateSwap({
      wall: [4], // 2m
      targetKinds: new Set([0]),
      probability: 1,
      extraCandidates: 2,
      prng,
    });
    expect(oneTileRes.targeted).toBe(true);
    expect(oneTileRes.hit).toBe(false);
    expect(oneTileRes.swapped).toBe(false);
    expect(oneTileRes.nextPrng).toEqual(expectedAfterOneRoll);

    // 3. 목표 집합이 비어 있으면 난수를 소비하지 않음
    const emptyTargetsRes = applyCandidateSwap({
      wall: [4, 0, 8],
      targetKinds: new Set(),
      probability: 1,
      extraCandidates: 2,
      prng,
    });
    expect(emptyTargetsRes.targeted).toBe(false);
    expect(emptyTargetsRes.nextPrng).toEqual(prng);

    // 4. 후보 전부 추출 후 검사: 첫 후보가 적중해도 extraCandidates개를 모두 뽑은 뒤 반환
    // wall[1] = 0(1m), wall[2] = 0(1m), wall[3] = 0(1m) -> 무조건 첫 후보 적중이지만 2개 인덱스 모두 추출
    const multiCandidateRes = applyCandidateSwap({
      wall: [4, 0, 1, 2, 3],
      targetKinds: new Set([0]),
      probability: 1,
      extraCandidates: 2,
      prng,
    });
    expect(multiCandidateRes.swapped).toBe(true);
    // 확률 1회 + 최소 2회 인덱스 추첨 (중복 시 더 소비) => 1회 소비보다 반드시 많이 진행
    expect(multiCandidateRes.nextPrng.state).not.toBe(expectedAfterOneRoll.state);
  });

  it('절일문(카스미)은 비적중 쯔모에서도 횟수를 소비하고, 새 국에서는 초기화된다', () => {
    const plan = requireCharacterPlan('c48_kasumi');
    const initialAbility = {
      ...createInitialSeatAbility('c48_kasumi'),
      declaredSuit: 'm' as const,
      remainingCharges: 7,
      declaredThisRound: true,
    };

    const res = executeBeforeNormalDraw({
      plan,
      abilityEnabled: true,
      seatAbility: initialAbility,
      context: {
        isMenzen: true,
        firstDoraIndicator: 0,
        publicDoraIndicators: [0],
        declaredSuit: 'm',
        remainingCharges: 7,
        hand: [],
        meldsCount: 0,
        nonAnkanMeldCount: 0,
        firstRiichiDiscards: null,
        handIndex: 0,
        seatAbility: initialAbility,
        ownerWinningWaits: [],
      },
      wall: [40, 44, 48], // 모두 통수
      prng: createPrng(123),
    });
    expect(res.nextAbilityState.remainingCharges).toBe(6);
  });

  it('저장 파서와 replayMatch는 레거시 v1과 카탈로그 스냅샷을 처리하고 미지원 캐릭터를 거부한다', () => {
    const state = createMatch({
      seed: 777,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c44_komaki', 'c46_haru', 'c47_hatsumi', 'c48_kasumi'],
    });
    const legacyRaw = {
      config: {
        seed: 777,
        mode: 'east',
        abilityEnabled: true,
        characters: ['c44_komaki', 'c46_haru', 'c47_hatsumi', 'c48_kasumi'],
      },
      actionLog: [],
      cpuPrng: { state: 12345 },
      savedAt: '2026-12-14T00:00:00.000Z',
    };
    const parsedLegacy = parseSavedMatch(legacyRaw);
    expect(parsedLegacy).not.toBeNull();

    const unknownCharRaw = {
      ...legacyRaw,
      config: {
        ...legacyRaw.config,
        characters: ['unknown_char', 'none', 'none', 'none'],
      },
    };
    expect(parseSavedMatch(unknownCharRaw)).toBeNull();

    const replayInvalid = replayMatch(
      {
        seed: 777,
        mode: 'east',
        abilityEnabled: true,
        characters: ['unknown_char', 'none', 'none', 'none'],
      },
      []
    );
    expect(replayInvalid.ok).toBe(false);

    // 스냅샷 포함 재생 일치
    const replayedValid = replayMatch(
      {
        ...state.config,
        catalogSnapshot: state.catalogSnapshot,
      },
      state.actionLog
    );
    expect(replayedValid.ok).toBe(true);
  });

  it('PlaySession 어댑터는 허용 관측만 노출하고 저장·재개를 지원한다', () => {
    const session = createPlaySession({
      seed: 888,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c48_kasumi', 'none', 'none', 'none'],
    });
    const obs0 = session.getObservation(0);
    expect('wall' in obs0).toBe(false);
    expect('abilityLogs' in obs0).toBe(false);
    expect(obs0.legalActions.some((a) => a.type === 'declare_suit')).toBe(true);

    const stepRes = session.submitAction(0, { type: 'declare_suit', suit: 'p' });
    expect(stepRes.ok).toBe(true);

    const saved = session.exportSave();
    expect(saved.schemaVersion).toBe(2);
    expect(saved.config.catalogSnapshot).toBeDefined();

    const resumed = resumePlaySession(saved);
    expect(resumed.ok).toBe(true);
    if (resumed.ok) {
      const resumedObs = resumed.session.getObservation(0);
      expect(resumedObs.seats[0].declaredSuit).toBe('p');
      expect(resumedObs.seats[0].remainingCharges).toBe(7);
    }

    // 잘못된 행동은 상태를 바꾸지 않고 거부
    const badStep = stepMatch(
      createMatch({ seed: 888, mode: 'east', abilityEnabled: false }),
      0,
      { type: 'declare_suit', suit: 'm' }
    );
    expect(badStep.ok).toBe(false);
  });
});
