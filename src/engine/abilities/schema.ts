import type {
  AbilityCatalog,
  AbilityProfile,
  AbilityRecipe,
  AbilityRule,
  BeforeNormalDrawRule,
  BeforeOpeningDealRule,
  CharacterDefinition,
  CompiledAbilityCatalog,
  CompiledAbilityPlan,
  CpuPolicy,
  DeclareActionRule,
  NormalDrawCondition,
  NormalDrawEffect,
  OpeningDealEffect,
  TileSelector,
} from './types';
import type { Suit, TileKind } from '../types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkAllowedKeys(
  obj: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
  errors: string[]
): void {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(obj)) {
    if (!allowedSet.has(key)) {
      errors.push(`${path}: 알 수 없는 필드 '${key}'`);
    }
  }
}

function readNonEmptyString(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[]
): string | null {
  const val = obj[key];
  if (typeof val !== 'string' || val.trim().length === 0) {
    errors.push(`${path}.${key}: 비어 있지 않은 문자열이어야 합니다.`);
    return null;
  }
  return val;
}

function readBoolean(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[]
): boolean | null {
  const val = obj[key];
  if (typeof val !== 'boolean') {
    errors.push(`${path}.${key}: 불리언이어야 합니다.`);
    return null;
  }
  return val;
}

function readInt(
  obj: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  path: string,
  errors: string[]
): number | null {
  const val = obj[key];
  if (typeof val !== 'number' || !Number.isInteger(val) || val < min || val > max) {
    errors.push(`${path}.${key}: ${min}~${max} 범위의 정수여야 합니다.`);
    return null;
  }
  return val;
}

function readProbability(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[]
): number | null {
  const val = obj[key];
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0 || val > 1) {
    errors.push(`${path}.${key}: 0~1 범위의 유한한 숫자여야 합니다.`);
    return null;
  }
  return val;
}

const CONDITION_KINDS = ['menzen', 'declaredSuitActive', 'firstRiichiExists'] as const;
const SELECTOR_KINDS = [
  'dora',
  'declaredSuit',
  'handExactCount',
  'firstRiichiDiscards',
  'effectiveDraw',
  'uselessDraw',
  'tilePredicate',
] as const;
const MODE_KINDS = ['east', 'hanchan'] as const;
const SUIT_KINDS = ['m', 'p', 's', 'z'] as const;

function parseCondition(raw: unknown, path: string, errors: string[]): NormalDrawCondition | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: 객체여야 합니다.`);
    return null;
  }
  const kind = raw.kind;
  if (kind === 'menzen' || kind === 'declaredSuitActive' || kind === 'firstRiichiExists') {
    checkAllowedKeys(raw, ['kind'], path, errors);
    return { kind };
  }
  errors.push(`${path}.kind: 지원하지 않는 조건 '${String(kind)}'`);
  return null;
}

function parseSelector(raw: unknown, path: string, errors: string[]): TileSelector | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: 객체여야 합니다.`);
    return null;
  }
  const kind = raw.kind;
  if (kind === 'dora') {
    checkAllowedKeys(raw, ['kind', 'indicators'], path, errors);
    if (raw.indicators !== 'first') {
      errors.push(`${path}.indicators: 'first'만 지원합니다.`);
      return null;
    }
    return { kind: 'dora', indicators: 'first' };
  }
  if (kind === 'declaredSuit') {
    checkAllowedKeys(raw, ['kind'], path, errors);
    return { kind: 'declaredSuit' };
  }
  if (kind === 'handExactCount') {
    checkAllowedKeys(raw, ['kind', 'count'], path, errors);
    const count = readInt(raw, 'count', 1, 4, path, errors);
    if (count === null) return null;
    return { kind: 'handExactCount', count };
  }
  if (kind === 'firstRiichiDiscards') {
    checkAllowedKeys(raw, ['kind'], path, errors);
    return { kind: 'firstRiichiDiscards' };
  }
  if (kind === 'effectiveDraw') {
    checkAllowedKeys(raw, ['kind'], path, errors);
    return { kind: 'effectiveDraw' };
  }
  if (kind === 'uselessDraw') {
    checkAllowedKeys(raw, ['kind'], path, errors);
    return { kind: 'uselessDraw' };
  }
  if (kind === 'tilePredicate') {
    checkAllowedKeys(raw, ['kind', 'suits', 'kinds', 'includeRedFive'], path, errors);
    let suits: Suit[] | undefined;
    if (raw.suits !== undefined) {
      if (!Array.isArray(raw.suits)) {
        errors.push(`${path}.suits: 배열이어야 합니다.`);
      } else {
        suits = [];
        raw.suits.forEach((s, idx) => {
          if (s !== 'm' && s !== 'p' && s !== 's' && s !== 'z') {
            errors.push(`${path}.suits[${idx}]: 'm'|'p'|'s'|'z'여야 합니다.`);
          } else {
            suits!.push(s);
          }
        });
      }
    }
    let kinds: TileKind[] | undefined;
    if (raw.kinds !== undefined) {
      if (!Array.isArray(raw.kinds)) {
        errors.push(`${path}.kinds: 배열이어야 합니다.`);
      } else {
        kinds = [];
        raw.kinds.forEach((k, idx) => {
          if (typeof k !== 'number' || !Number.isInteger(k) || k < 0 || k > 33) {
            errors.push(`${path}.kinds[${idx}]: 0~33 범위의 정수여야 합니다.`);
          } else {
            kinds!.push(k);
          }
        });
      }
    }
    let includeRedFive: boolean | undefined;
    if (raw.includeRedFive !== undefined) {
      const parsed = readBoolean(raw, 'includeRedFive', path, errors);
      if (parsed !== null) includeRedFive = parsed;
    }
    if (
      (suits === undefined || suits.length === 0) &&
      (kinds === undefined || kinds.length === 0) &&
      includeRedFive !== true
    ) {
      errors.push(`${path}: suits, kinds, includeRedFive 중 최소 하나가 필요합니다.`);
      return null;
    }
    return {
      kind: 'tilePredicate',
      ...(suits !== undefined ? { suits } : {}),
      ...(kinds !== undefined ? { kinds } : {}),
      ...(includeRedFive !== undefined ? { includeRedFive } : {}),
    };
  }
  errors.push(`${path}.kind: 지원하지 않는 선택자 '${String(kind)}'`);
  return null;
}

function parseOpeningDealEffect(
  raw: unknown,
  path: string,
  errors: string[]
): OpeningDealEffect | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: 객체여야 합니다.`);
    return null;
  }
  if (raw.kind !== 'openingHandQuality') {
    errors.push(`${path}.kind: 지원하지 않는 배패 효과 '${String(raw.kind)}'`);
    return null;
  }
  checkAllowedKeys(raw, ['kind', 'candidateHands'], path, errors);
  const candidateHands = readInt(raw, 'candidateHands', 2, 16, path, errors);
  if (candidateHands === null) return null;
  return {
    kind: 'openingHandQuality',
    candidateHands,
  };
}

function parseNormalDrawEffect(
  raw: unknown,
  path: string,
  errors: string[]
): NormalDrawEffect | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: 객체여야 합니다.`);
    return null;
  }
  if (raw.kind !== 'candidateSwap') {
    errors.push(`${path}.kind: 지원하지 않는 효과 '${String(raw.kind)}'`);
    return null;
  }
  checkAllowedKeys(
    raw,
    ['kind', 'selector', 'probability', 'extraCandidates', 'consumeCharge'],
    path,
    errors
  );
  const selector = parseSelector(raw.selector, `${path}.selector`, errors);
  const probability = readProbability(raw, 'probability', path, errors);
  const extraCandidates = readInt(raw, 'extraCandidates', 0, 20, path, errors);
  let consumeCharge: boolean | undefined;
  if (raw.consumeCharge !== undefined) {
    const parsed = readBoolean(raw, 'consumeCharge', path, errors);
    if (parsed !== null) consumeCharge = parsed;
  }
  if (selector === null || probability === null || extraCandidates === null) {
    return null;
  }
  return {
    kind: 'candidateSwap',
    selector,
    probability,
    extraCandidates,
    ...(consumeCharge !== undefined ? { consumeCharge } : {}),
  };
}

function parseRule(raw: unknown, path: string, errors: string[]): AbilityRule | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: 객체여야 합니다.`);
    return null;
  }
  const ruleId = readNonEmptyString(raw, 'ruleId', path, errors);
  const phase = raw.phase;

  if (phase === 'beforeOpeningDeal') {
    checkAllowedKeys(raw, ['ruleId', 'phase', 'effect'], path, errors);
    const effect = parseOpeningDealEffect(raw.effect, `${path}.effect`, errors);
    if (ruleId === null || effect === null) return null;
    return {
      ruleId,
      phase: 'beforeOpeningDeal',
      effect,
    };
  }

  if (phase === 'beforeNormalDraw') {
    checkAllowedKeys(raw, ['ruleId', 'phase', 'when', 'effect'], path, errors);
    if (!Array.isArray(raw.when)) {
      errors.push(`${path}.when: 배열이어야 합니다.`);
      return null;
    }
    const when: NormalDrawCondition[] = [];
    raw.when.forEach((item, idx) => {
      const cond = parseCondition(item, `${path}.when[${idx}]`, errors);
      if (cond !== null) when.push(cond);
    });
    const effect = parseNormalDrawEffect(raw.effect, `${path}.effect`, errors);
    if (ruleId === null || effect === null) return null;
    return {
      ruleId,
      phase: 'beforeNormalDraw',
      when,
      effect,
    };
  }

  if (phase === 'declareAction') {
    checkAllowedKeys(
      raw,
      [
        'ruleId',
        'phase',
        'actionKind',
        'maxDiscardsExclusive',
        'charges',
        'oncePerRound',
        'forbidInRiichi',
      ],
      path,
      errors
    );
    if (raw.actionKind !== 'declare_suit') {
      errors.push(`${path}.actionKind: 'declare_suit'만 지원합니다.`);
      return null;
    }
    const maxDiscardsExclusive = readInt(raw, 'maxDiscardsExclusive', 0, 30, path, errors);
    const charges = readInt(raw, 'charges', 1, 50, path, errors);
    const oncePerRound = readBoolean(raw, 'oncePerRound', path, errors);
    const forbidInRiichi = readBoolean(raw, 'forbidInRiichi', path, errors);
    if (
      ruleId === null ||
      maxDiscardsExclusive === null ||
      charges === null ||
      oncePerRound === null ||
      forbidInRiichi === null
    ) {
      return null;
    }
    return {
      ruleId,
      phase: 'declareAction',
      actionKind: 'declare_suit',
      maxDiscardsExclusive,
      charges,
      oncePerRound,
      forbidInRiichi,
    };
  }

  errors.push(`${path}.phase: 지원하지 않는 단계 '${String(phase)}'`);
  return null;
}

function parseRecipe(raw: unknown, path: string, errors: string[]): AbilityRecipe | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: 객체여야 합니다.`);
    return null;
  }
  checkAllowedKeys(raw, ['schemaVersion', 'recipeId', 'rules'], path, errors);
  if (raw.schemaVersion !== 1) {
    errors.push(`${path}.schemaVersion: 1이어야 합니다.`);
  }
  const recipeId = readNonEmptyString(raw, 'recipeId', path, errors);
  if (!Array.isArray(raw.rules)) {
    errors.push(`${path}.rules: 배열이어야 합니다.`);
    return null;
  }
  const rules: AbilityRule[] = [];
  const seenRuleIds = new Set<string>();
  raw.rules.forEach((item, idx) => {
    const rule = parseRule(item, `${path}.rules[${idx}]`, errors);
    if (rule !== null) {
      if (seenRuleIds.has(rule.ruleId)) {
        errors.push(`${path}.rules[${idx}].ruleId: 중복된 ruleId '${rule.ruleId}'`);
      } else {
        seenRuleIds.add(rule.ruleId);
        rules.push(rule);
      }
    }
  });
  if (recipeId === null) return null;
  return {
    schemaVersion: 1,
    recipeId,
    rules,
  };
}

function parseCpuPolicy(raw: unknown, path: string, errors: string[]): CpuPolicy | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: 객체여야 합니다.`);
    return null;
  }
  checkAllowedKeys(
    raw,
    [
      'preferredStyle',
      'declaredSuitStyle',
      'suitDeclarationMinCount',
      'suitDeclarationDiscardFallback',
    ],
    path,
    errors
  );
  const preferredStyle = raw.preferredStyle;
  if (preferredStyle !== 'balanced' && preferredStyle !== 'menzen') {
    errors.push(`${path}.preferredStyle: 'balanced' 또는 'menzen'이어야 합니다.`);
    return null;
  }
  const declaredSuitStyle = raw.declaredSuitStyle;
  if (declaredSuitStyle !== null && declaredSuitStyle !== 'honitsu') {
    errors.push(`${path}.declaredSuitStyle: 'honitsu' 또는 null이어야 합니다.`);
    return null;
  }
  const suitDeclarationMinCount = readInt(raw, 'suitDeclarationMinCount', 0, 14, path, errors);
  const suitDeclarationDiscardFallback = readInt(
    raw,
    'suitDeclarationDiscardFallback',
    0,
    20,
    path,
    errors
  );
  if (suitDeclarationMinCount === null || suitDeclarationDiscardFallback === null) {
    return null;
  }
  return {
    preferredStyle,
    declaredSuitStyle,
    suitDeclarationMinCount,
    suitDeclarationDiscardFallback,
  };
}

function parseProfile(raw: unknown, path: string, errors: string[]): AbilityProfile | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: 객체여야 합니다.`);
    return null;
  }
  checkAllowedKeys(
    raw,
    ['profileId', 'name', 'source', 'modes', 'recipeIds', 'cpuPolicy'],
    path,
    errors
  );
  const profileId = readNonEmptyString(raw, 'profileId', path, errors);
  const name = readNonEmptyString(raw, 'name', path, errors);
  const source = readNonEmptyString(raw, 'source', path, errors);

  const modes: Array<'east' | 'hanchan'> = [];
  if (!Array.isArray(raw.modes) || raw.modes.length === 0) {
    errors.push(`${path}.modes: 비어 있지 않은 배열이어야 합니다.`);
  } else {
    raw.modes.forEach((m, idx) => {
      if (m !== 'east' && m !== 'hanchan') {
        errors.push(`${path}.modes[${idx}]: 지원하지 않는 모드 '${String(m)}'`);
      } else if (!modes.includes(m)) {
        modes.push(m);
      }
    });
  }

  const recipeIds: string[] = [];
  if (!Array.isArray(raw.recipeIds)) {
    errors.push(`${path}.recipeIds: 배열이어야 합니다.`);
  } else {
    raw.recipeIds.forEach((id, idx) => {
      if (typeof id !== 'string' || id.trim().length === 0) {
        errors.push(`${path}.recipeIds[${idx}]: 비어 있지 않은 문자열이어야 합니다.`);
      } else {
        recipeIds.push(id);
      }
    });
  }

  const cpuPolicy = parseCpuPolicy(raw.cpuPolicy, `${path}.cpuPolicy`, errors);
  if (profileId === null || name === null || source === null || cpuPolicy === null) {
    return null;
  }
  return {
    profileId,
    name,
    source,
    modes,
    recipeIds,
    cpuPolicy,
  };
}

function parseCharacter(raw: unknown, path: string, errors: string[]): CharacterDefinition | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: 객체여야 합니다.`);
    return null;
  }
  checkAllowedKeys(
    raw,
    ['id', 'refId', 'name', 'summary', 'sourceNote', 'playableInSelector', 'defaultProfileId', 'profiles'],
    path,
    errors
  );
  const id = readNonEmptyString(raw, 'id', path, errors);
  let refId: string | undefined;
  if (raw.refId !== undefined) {
    const parsedRefId = readNonEmptyString(raw, 'refId', path, errors);
    if (parsedRefId !== null) refId = parsedRefId;
  }
  const name = readNonEmptyString(raw, 'name', path, errors);
  const summary = readNonEmptyString(raw, 'summary', path, errors);
  let sourceNote: string | undefined;
  if (raw.sourceNote !== undefined) {
    const parsedSourceNote = readNonEmptyString(raw, 'sourceNote', path, errors);
    if (parsedSourceNote !== null) sourceNote = parsedSourceNote;
  }
  const playableInSelector = readBoolean(raw, 'playableInSelector', path, errors);
  const defaultProfileId = readNonEmptyString(raw, 'defaultProfileId', path, errors);

  const profiles: AbilityProfile[] = [];
  const seenProfileIds = new Set<string>();
  if (!Array.isArray(raw.profiles) || raw.profiles.length === 0) {
    errors.push(`${path}.profiles: 최소 1개의 프로필이 필요합니다.`);
  } else {
    raw.profiles.forEach((item, idx) => {
      const profile = parseProfile(item, `${path}.profiles[${idx}]`, errors);
      if (profile !== null) {
        if (seenProfileIds.has(profile.profileId)) {
          errors.push(`${path}.profiles[${idx}].profileId: 중복된 profileId '${profile.profileId}'`);
        } else {
          seenProfileIds.add(profile.profileId);
          profiles.push(profile);
        }
      }
    });
  }

  if (
    id === null ||
    name === null ||
    summary === null ||
    playableInSelector === null ||
    defaultProfileId === null
  ) {
    return null;
  }
  if (!seenProfileIds.has(defaultProfileId)) {
    errors.push(`${path}.defaultProfileId: '${defaultProfileId}'를 profiles에서 찾을 수 없습니다.`);
  }

  return {
    id,
    ...(refId !== undefined ? { refId } : {}),
    name,
    summary,
    ...(sourceNote !== undefined ? { sourceNote } : {}),
    playableInSelector,
    defaultProfileId,
    profiles,
  };
}

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${canonicalStringify(record[k])}`)
    .join(',')}}`;
}

function computeFnv1aHex(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function computeCatalogHash(catalog: AbilityCatalog): string {
  const normalized = {
    schemaVersion: catalog.schemaVersion,
    catalogVersion: catalog.catalogVersion,
    characters: [...catalog.characters].sort((a, b) => a.id.localeCompare(b.id)),
    recipes: [...catalog.recipes].sort((a, b) => a.recipeId.localeCompare(b.recipeId)),
  };
  return computeFnv1aHex(canonicalStringify(normalized));
}

export function parseAndCompileCatalog(
  raw: unknown
): { readonly ok: true; readonly catalog: CompiledAbilityCatalog } | { readonly ok: false; readonly errors: readonly string[] } {
  const errors: string[] = [];
  if (!isRecord(raw)) {
    return { ok: false, errors: ['catalog: 루트는 객체여야 합니다.'] };
  }
  checkAllowedKeys(raw, ['schemaVersion', 'catalogVersion', 'characters', 'recipes'], 'catalog', errors);
  if (raw.schemaVersion !== 1) {
    errors.push('catalog.schemaVersion: 1이어야 합니다.');
  }
  const catalogVersion = readNonEmptyString(raw, 'catalogVersion', 'catalog', errors);

  const recipes: AbilityRecipe[] = [];
  const recipeMap = new Map<string, AbilityRecipe>();
  if (!Array.isArray(raw.recipes)) {
    errors.push('catalog.recipes: 배열이어야 합니다.');
  } else {
    raw.recipes.forEach((item, idx) => {
      const recipe = parseRecipe(item, `catalog.recipes[${idx}]`, errors);
      if (recipe !== null) {
        if (recipeMap.has(recipe.recipeId)) {
          errors.push(`catalog.recipes[${idx}].recipeId: 중복된 recipeId '${recipe.recipeId}'`);
        } else {
          recipeMap.set(recipe.recipeId, recipe);
          recipes.push(recipe);
        }
      }
    });
  }

  const characters: CharacterDefinition[] = [];
  const seenCharIds = new Set<string>();
  if (!Array.isArray(raw.characters)) {
    errors.push('catalog.characters: 배열이어야 합니다.');
  } else {
    raw.characters.forEach((item, idx) => {
      const charDef = parseCharacter(item, `catalog.characters[${idx}]`, errors);
      if (charDef !== null) {
        if (seenCharIds.has(charDef.id)) {
          errors.push(`catalog.characters[${idx}].id: 중복된 캐릭터 ID '${charDef.id}'`);
        } else {
          seenCharIds.add(charDef.id);
          characters.push(charDef);
        }
      }
    });
  }

  if (!seenCharIds.has('none')) {
    errors.push("catalog.characters: 기본 무능력 캐릭터 'none'이 필요합니다.");
  }

  const byCharacterId = new Map<string, CompiledAbilityPlan>();
  for (const charDef of characters) {
    const defaultProfile = charDef.profiles.find((p) => p.profileId === charDef.defaultProfileId);
    if (!defaultProfile) continue;

    for (const profile of charDef.profiles) {
      const beforeOpeningDealRules: BeforeOpeningDealRule[] = [];
      const beforeNormalDrawRules: BeforeNormalDrawRule[] = [];
      const declareActionRules: DeclareActionRule[] = [];

      for (const recipeId of profile.recipeIds) {
        const recipe = recipeMap.get(recipeId);
        if (!recipe) {
          errors.push(
            `character '${charDef.id}' / profile '${profile.profileId}': 존재하지 않는 recipeId '${recipeId}'`
          );
          continue;
        }
        for (const rule of recipe.rules) {
          if (rule.phase === 'beforeOpeningDeal') {
            beforeOpeningDealRules.push(rule);
          } else if (rule.phase === 'beforeNormalDraw') {
            beforeNormalDrawRules.push(rule);
          } else {
            declareActionRules.push(rule);
          }
        }
      }

      // Semantic checks across rules in the profile
      const declareSuitRule = declareActionRules.find((r) => r.actionKind === 'declare_suit');
      for (const rule of beforeNormalDrawRules) {
        if (rule.effect.consumeCharge === true && declareSuitRule === undefined) {
          errors.push(
            `character '${charDef.id}' / profile '${profile.profileId}' / rule '${rule.ruleId}': consumeCharge를 사용하려면 charges가 있는 declareAction 규칙이 필요합니다.`
          );
        }
        if (
          rule.effect.selector.kind === 'declaredSuit' &&
          !rule.when.some((w) => w.kind === 'declaredSuitActive')
        ) {
          errors.push(
            `character '${charDef.id}' / profile '${profile.profileId}' / rule '${rule.ruleId}': declaredSuit 선택자는 declaredSuitActive 조건이 필요합니다.`
          );
        }
      }

      if (profile.profileId === defaultProfile.profileId) {
        byCharacterId.set(charDef.id, {
          characterId: charDef.id,
          ...(charDef.refId !== undefined ? { refId: charDef.refId } : {}),
          profileId: profile.profileId,
          name: charDef.name,
          summary: charDef.summary,
          playableInSelector: charDef.playableInSelector,
          cpuPolicy: profile.cpuPolicy,
          beforeOpeningDealRules,
          beforeNormalDrawRules,
          declareActionRules,
          maxCharges: declareSuitRule ? declareSuitRule.charges : null,
        });
      }
    }
  }

  if (errors.length > 0 || catalogVersion === null) {
    return { ok: false, errors };
  }

  const rawCatalog: AbilityCatalog = {
    schemaVersion: 1,
    catalogVersion,
    characters,
    recipes,
  };

  return {
    ok: true,
    catalog: {
      schemaVersion: 1,
      catalogVersion,
      catalogHash: computeCatalogHash(rawCatalog),
      rawCatalog,
      characterList: characters,
      byCharacterId,
    },
  };
}

export function buildCatalogJsonSchema(): Record<string, unknown> {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'Project Tsumo Ability Catalog',
    type: 'object',
    additionalProperties: false,
    required: ['schemaVersion', 'catalogVersion', 'characters', 'recipes'],
    properties: {
      schemaVersion: { const: 1 },
      catalogVersion: { type: 'string', minLength: 1 },
      characters: {
        type: 'array',
        items: { $ref: '#/$defs/character' },
      },
      recipes: {
        type: 'array',
        items: { $ref: '#/$defs/recipe' },
      },
    },
    $defs: {
      character: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'name', 'summary', 'playableInSelector', 'defaultProfileId', 'profiles'],
        properties: {
          id: { type: 'string', minLength: 1 },
          refId: { type: 'string', minLength: 1 },
          name: { type: 'string', minLength: 1 },
          summary: { type: 'string', minLength: 1 },
          sourceNote: { type: 'string', minLength: 1 },
          playableInSelector: { type: 'boolean' },
          defaultProfileId: { type: 'string', minLength: 1 },
          profiles: {
            type: 'array',
            minItems: 1,
            items: { $ref: '#/$defs/profile' },
          },
        },
      },
      profile: {
        type: 'object',
        additionalProperties: false,
        required: ['profileId', 'name', 'source', 'modes', 'recipeIds', 'cpuPolicy'],
        properties: {
          profileId: { type: 'string', minLength: 1 },
          name: { type: 'string', minLength: 1 },
          source: { type: 'string', minLength: 1 },
          modes: {
            type: 'array',
            minItems: 1,
            items: { enum: [...MODE_KINDS] },
          },
          recipeIds: {
            type: 'array',
            items: { type: 'string', minLength: 1 },
          },
          cpuPolicy: {
            type: 'object',
            additionalProperties: false,
            required: [
              'preferredStyle',
              'declaredSuitStyle',
              'suitDeclarationMinCount',
              'suitDeclarationDiscardFallback',
            ],
            properties: {
              preferredStyle: { enum: ['balanced', 'menzen'] },
              declaredSuitStyle: { enum: ['honitsu', null] },
              suitDeclarationMinCount: { type: 'integer', minimum: 0, maximum: 14 },
              suitDeclarationDiscardFallback: { type: 'integer', minimum: 0, maximum: 20 },
            },
          },
        },
      },
      recipe: {
        type: 'object',
        additionalProperties: false,
        required: ['schemaVersion', 'recipeId', 'rules'],
        properties: {
          schemaVersion: { const: 1 },
          recipeId: { type: 'string', minLength: 1 },
          rules: {
            type: 'array',
            items: {
              oneOf: [
                { $ref: '#/$defs/beforeOpeningDealRule' },
                { $ref: '#/$defs/beforeNormalDrawRule' },
                { $ref: '#/$defs/declareActionRule' },
              ],
            },
          },
        },
      },
      beforeOpeningDealRule: {
        type: 'object',
        additionalProperties: false,
        required: ['ruleId', 'phase', 'effect'],
        properties: {
          ruleId: { type: 'string', minLength: 1 },
          phase: { const: 'beforeOpeningDeal' },
          effect: {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'candidateHands'],
            properties: {
              kind: { const: 'openingHandQuality' },
              candidateHands: { type: 'integer', minimum: 2, maximum: 16 },
            },
          },
        },
      },
      beforeNormalDrawRule: {
        type: 'object',
        additionalProperties: false,
        required: ['ruleId', 'phase', 'when', 'effect'],
        properties: {
          ruleId: { type: 'string', minLength: 1 },
          phase: { const: 'beforeNormalDraw' },
          when: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['kind'],
              properties: {
                kind: { enum: [...CONDITION_KINDS] },
              },
            },
          },
          effect: {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'selector', 'probability', 'extraCandidates'],
            properties: {
              kind: { const: 'candidateSwap' },
              selector: {
                type: 'object',
                required: ['kind'],
                properties: {
                  kind: { enum: [...SELECTOR_KINDS] },
                  indicators: { const: 'first' },
                  count: { type: 'integer', minimum: 1, maximum: 4 },
                  suits: {
                    type: 'array',
                    items: { enum: [...SUIT_KINDS] },
                  },
                  kinds: {
                    type: 'array',
                    items: { type: 'integer', minimum: 0, maximum: 33 },
                  },
                  includeRedFive: { type: 'boolean' },
                },
              },
              probability: { type: 'number', minimum: 0, maximum: 1 },
              extraCandidates: { type: 'integer', minimum: 0, maximum: 20 },
              consumeCharge: { type: 'boolean' },
            },
          },
        },
      },
      declareActionRule: {
        type: 'object',
        additionalProperties: false,
        required: [
          'ruleId',
          'phase',
          'actionKind',
          'maxDiscardsExclusive',
          'charges',
          'oncePerRound',
          'forbidInRiichi',
        ],
        properties: {
          ruleId: { type: 'string', minLength: 1 },
          phase: { const: 'declareAction' },
          actionKind: { const: 'declare_suit' },
          maxDiscardsExclusive: { type: 'integer', minimum: 0, maximum: 30 },
          charges: { type: 'integer', minimum: 1, maximum: 50 },
          oncePerRound: { type: 'boolean' },
          forbidInRiichi: { type: 'boolean' },
        },
      },
    },
  };
}
