import { expect, it } from 'vitest';
import { gameMode, schools } from '../src/components/rosters';
import {
  applyAbilityEventTrigger, createInitialSeatAbility, createPrng, executeBeforeNormalDraw,
  getDefaultCatalog, listEligibleCopyTargets, listPlayableCharacters, parseAndCompileCatalog,
  requireCharacterPlan, resetSeatAbilityForNewRound,
} from '../src/engine';

it('학교별 전체 캐릭터가 중복과 누락 없이 선택 명단을 구성하고 기존 4인은 제거된다', () => {
  const saki = schools.flatMap(group => group.ids);
  const playable = listPlayableCharacters().map(c => c.id);
  expect(saki.sort()).toEqual(playable.sort());
  expect(saki.length).toBeGreaterThanOrEqual(48);
  expect(gameMode(false)).toBe('normal');
  expect(gameMode(true)).toBe('saki');
  for (const removed of ['collector', 'painter', 'twins', 'sentinel']) {
    expect(playable).not.toContain(removed);
  }
  expect(schools.find(group => group.name === '아치가 여학원')?.ids).toContain('c20_kuro');
  expect(schools.find(group => group.name === '에이스이 여고')?.ids).toEqual([
    'c44_komaki', 'c45_tomoe', 'c46_haru', 'c47_hatsumi', 'c48_kasumi',
  ]);
});

it('참조 ID 제한이 없던 스냅샷에서는 마호가 레거시 캐릭터도 복사할 수 있다', () => {
  const snapshot = structuredClone(getDefaultCatalog().rawCatalog);
  const legacyChar = {
    id: 'legacy_test',
    name: '레거시',
    summary: '테스트',
    playableInSelector: true,
    defaultProfileId: 'legacy-default',
    profiles: [{
      profileId: 'legacy-default',
      name: '기본',
      source: 'original-p5',
      modes: ['east' as const],
      recipeIds: ['legacy-recipe'],
      cpuPolicy: {
        preferredStyle: 'balanced' as const,
        declaredSuitStyle: null,
        suitDeclarationMinCount: 0,
        suitDeclarationDiscardFallback: 0,
      },
    }],
  };
  const legacyRecipe = {
    schemaVersion: 1 as const,
    recipeId: 'legacy-recipe',
    rules: [{
      ruleId: 'r1',
      phase: 'beforeNormalDraw' as const,
      when: [{ kind: 'menzen' as const }],
      effect: {
        kind: 'candidateSwap' as const,
        selector: { kind: 'dora' as const, indicators: 'first' as const },
        probability: 0.5,
        extraCandidates: 1,
      },
    }],
  };
  const characters = [...snapshot.characters, legacyChar].map(character => {
    if (!('copyPoolPolicy' in character) || !character.copyPoolPolicy) return character;
    const { requireRefId, ...previous } = character.copyPoolPolicy;
    return { ...character, copyPoolPolicy: previous };
  });
  const parsed = parseAndCompileCatalog({
    ...snapshot,
    characters,
    recipes: [...snapshot.recipes, legacyRecipe],
  });
  if (!parsed.ok) throw Error(parsed.errors.join('\n'));
  expect(listEligibleCopyTargets({
    catalog: parsed.catalog,
    ownerPlan: requireCharacterPlan('c17_maho', parsed.catalog),
    isTeamRelay: false,
  })).toContain('legacy_test');
});

it.each([4, 52])('쿠로가 추가 후보 20장 중 유일한 표도라 또는 적5(%i)를 모으고 금기 후에는 멈춘다', target => {
  const plan = requireCharacterPlan('c20_kuro');
  const initial = createInitialSeatAbility('c20_kuro');
  const wall = [...Array.from({ length: 20 }, (_, i) => 60 + i), target];
  const draw = (seatAbility: typeof initial) => executeBeforeNormalDraw({
    plan, seatAbility, wall, abilityEnabled: true, prng: createPrng(123),
    context: {
      seatAbility, isMenzen: true, firstDoraIndicator: 0, publicDoraIndicators: [0],
      declaredSuit: null, remainingCharges: null, hand: [], meldsCount: 0,
      nonAnkanMeldCount: 0, firstRiichiDiscards: null, handIndex: 0, ownerWinningWaits: [],
    },
  });
  const result = draw(initial);
  expect(result.nextWall[0]).toBe(target);
  expect([...result.nextWall].sort()).toEqual([...wall].sort());
  const broken = applyAbilityEventTrigger({
    plan, seatAbility: initial, abilityEnabled: true, event: 'onDiscardPublicDoraOrRed',
  });
  expect(draw(resetSeatAbilityForNewRound(broken)).nextWall).toEqual(wall);
});
