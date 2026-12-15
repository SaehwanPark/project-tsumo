import { expect, it } from 'vitest';
import { gameMode, originals, schools } from '../src/components/rosters';
import {
  applyAbilityEventTrigger, createInitialSeatAbility, createPrng, executeBeforeNormalDraw,
  getDefaultCatalog, listEligibleCopyTargets, listPlayableCharacters, parseAndCompileCatalog,
  requireCharacterPlan, resetSeatAbilityForNewRound,
} from '../src/engine';

it('기타 4명과 학교별 43명이 중복과 누락 없이 전체 선택 명단을 구성한다', () => {
  const saki = schools.flatMap(group => group.ids);
  expect(saki).toHaveLength(43);
  expect([...originals, ...saki].sort()).toEqual(listPlayableCharacters().map(c => c.id).sort());
  for (const id of originals) expect(gameMode(true, id)).toBe('original');
  for (const id of saki) expect(gameMode(true, id)).toBe('saki');
  expect(schools.find(group => group.name === '아치가 여학원')?.ids).toContain('c20_kuro');
});

it('참조 ID 제한이 없던 저장본에서는 마호가 기존 네 능력도 복사할 수 있다', () => {
  const snapshot = structuredClone(getDefaultCatalog().rawCatalog);
  const characters = snapshot.characters.map(character => {
    if (!character.copyPoolPolicy) return character;
    const { requireRefId, ...previous } = character.copyPoolPolicy;
    return { ...character, copyPoolPolicy: previous };
  });
  const parsed = parseAndCompileCatalog({ ...snapshot, characters });
  if (!parsed.ok) throw Error(parsed.errors.join('\n'));
  expect(listEligibleCopyTargets({
    catalog: parsed.catalog,
    ownerPlan: requireCharacterPlan('c17_maho', parsed.catalog),
    isTeamRelay: false,
  })).toEqual(expect.arrayContaining([...originals]));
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
