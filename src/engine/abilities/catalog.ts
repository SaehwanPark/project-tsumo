import rawCatalogJson from '../../data/ability-catalog.json';
import { parseAndCompileCatalog } from './schema';
import type { CharacterDefinition, CharacterId, CompiledAbilityCatalog, CompiledAbilityPlan } from './types';

let cachedDefaultCatalog: CompiledAbilityCatalog | null = null;

export function getDefaultCatalog(): CompiledAbilityCatalog {
  if (cachedDefaultCatalog !== null) {
    return cachedDefaultCatalog;
  }
  const compiled = parseAndCompileCatalog(rawCatalogJson as unknown);
  if (!compiled.ok) {
    throw new Error(`기본 능력 카탈로그 검증 실패:\n${compiled.errors.join('\n')}`);
  }
  cachedDefaultCatalog = compiled.catalog;
  return cachedDefaultCatalog;
}

export function listPlayableCharacters(
  catalog: CompiledAbilityCatalog = getDefaultCatalog()
): readonly CharacterDefinition[] {
  return catalog.characterList.filter((c) => c.playableInSelector);
}

export function listAllCharacters(
  catalog: CompiledAbilityCatalog = getDefaultCatalog()
): readonly CharacterDefinition[] {
  return catalog.characterList;
}

export function getCharacterPlan(
  characterId: CharacterId,
  catalog: CompiledAbilityCatalog = getDefaultCatalog()
): CompiledAbilityPlan | undefined {
  return catalog.byCharacterId.get(characterId);
}

export function requireCharacterPlan(
  characterId: CharacterId,
  catalog: CompiledAbilityCatalog = getDefaultCatalog()
): CompiledAbilityPlan {
  const plan = catalog.byCharacterId.get(characterId);
  if (!plan) {
    throw new Error(`알 수 없는 캐릭터 ID '${characterId}' (카탈로그 ${catalog.catalogVersion})`);
  }
  return plan;
}

export function isValidCharacterId(
  value: unknown,
  catalog: CompiledAbilityCatalog = getDefaultCatalog()
): value is CharacterId {
  return typeof value === 'string' && catalog.byCharacterId.has(value);
}
