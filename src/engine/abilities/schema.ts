import type {
  AbilityCatalog,
  AbilityProfile,
  AbilityRecipe,
  AbilityRule,
  AbilityTriggerAction,
  AbilityTriggerEvent,
  BeforeCallResponseRule,
  BeforeDiscardLegalRule,
  BeforeNormalDrawRule,
  BeforeOpeningDealRule,
  BeforeRinshanDrawRule,
  BeforeSettlementRule,
  CharacterDefinition,
  CompiledAbilityCatalog,
  CompiledAbilityPlan,
  CopyPoolPolicy,
  CpuPolicy,
  DeclareActionRule,
  EventTriggerRule,
  NormalDrawCondition,
  NormalDrawEffect,
  NormalDrawSubject,
  ObservationGrantKind,
  ObservationRule,
  OpeningDealCondition,
  OpeningDealEffect,
  OpeningGoalKind,
  StateConsumeKind,
  SuppressDrawEffectRule,
  TileSelector,
  WaitPatternDefinition,
  WaveState,
} from './types';
import type { Suit, TileKind, Wind } from '../types';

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

const CONDITION_KINDS = [
  'menzen',
  'declaredSuitActive',
  'firstRiichiExists',
  'awakened',
  'counterAttackActive',
  'tabooIntact',
  'earlyHands',
  'lateHands',
  'lateHandsByMode',
  'postCallBoostActive',
  'disruptOthersActive',
  'firstRiichiBoostActive',
  'meldCountAtLeast',
  'ownerTenpai',
  'rinshanBoostActive',
  'liveWallWinningCountAtMost',
  'riichiIppatsuHighValue',
  'exactWaitPatternSet',
  'hasActiveGoal',
  'notSealedThisRound',
  'isHaiteiDraw',
  'scoreAtMost',
  'ownerChasingRiichi',
  'seatWindIs',
  'hasMeldOfKinds',
  'selfDiscardCountAtLeast',
  'selfDiscardCountBelow',
  'otherTenpaiOrRiichiExists',
  'roundTierAtLeast',
  'roundTierAtMost',
  'roundWaveIs',
  'notSelfWonLastRound',
  'duelActive',
] as const;
const SELECTOR_KINDS = [
  'dora',
  'publicDoraAndRed',
  'declaredSuit',
  'avoidDeclaredSuit',
  'windTiles',
  'handExactCount',
  'firstRiichiDiscards',
  'effectiveDraw',
  'uselessDraw',
  'winningDraw',
  'effectiveOrWinningDraw',
  'ownerWinningWaits',
  'goalDraw',
  'activeGoalDraw',
  'kanMaterialDraw',
  'tilePredicate',
] as const;
const WIND_KINDS = ['east', 'south', 'west', 'north'] as const;
const WAVE_STATE_KINDS = ['high', 'normal', 'low'] as const;
const GOAL_KINDS = [
  'ittsu_or_kokushi',
  'yakuman_seed',
  'sanshoku',
  'ryuka_high_hand',
  'kan_triplets',
  'koromo_honors_pairs',
] as const;
const MODE_KINDS = ['east', 'hanchan'] as const;
const SUIT_KINDS = ['m', 'p', 's', 'z'] as const;
const SUBJECT_KINDS = ['owner', 'others', 'leader', 'firstRiichi', 'duelTarget'] as const;
const OPENING_CONDITION_KINDS = ['counterAttackActive', 'tabooIntact'] as const;
const CONSUME_STATE_KINDS = ['postCallBoost', 'disruptOthers', 'rinshanBoost', 'duelDraws'] as const;
const TRIGGER_EVENT_KINDS = [
  'onSelfWin',
  'onOtherWin',
  'onDirectDealIn',
  'onMeldConfirmed',
  'onFirstRiichiConfirmed',
  'onDiscardPublicDoraOrRed',
  'onFirstDiscard',
  'onOpponentKanConfirmed',
  'onOpponentChasingRiichiConfirmed',
] as const;
const TRIGGER_ACTION_KINDS = [
  'setAwakened',
  'clearAwakened',
  'setCounterAttack',
  'clearCounterAttack',
  'breakTaboo',
  'grantPostCallBoost',
  'grantRinshanBoost',
  'grantDisruptOthers',
  'setFirstRiichiBoost',
  'recordTakamiSeed',
  'updateTeruChain',
  'sealThisRound',
  'markWonThisRound',
  'setDuelTarget',
] as const;
const MELD_KINDS = ['chi', 'pon', 'daiminkan', 'kakan', 'ankan'] as const;
const OBSERVATION_GRANT_KINDS = [
  'tenpaiSeats',
  'dangerTileKinds',
  'opponentHandSuits',
  'targetGoal',
  'futureDraws',
] as const;

function parseCondition(raw: unknown, path: string, errors: string[]): NormalDrawCondition | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: 객체여야 합니다.`);
    return null;
  }
  const kind = raw.kind;
  if (
    kind === 'menzen' ||
    kind === 'declaredSuitActive' ||
    kind === 'firstRiichiExists' ||
    kind === 'awakened' ||
    kind === 'counterAttackActive' ||
    kind === 'tabooIntact' ||
    kind === 'postCallBoostActive' ||
    kind === 'disruptOthersActive' ||
    kind === 'firstRiichiBoostActive' ||
    kind === 'ownerTenpai' ||
    kind === 'rinshanBoostActive'
  ) {
    checkAllowedKeys(raw, ['kind'], path, errors);
    return { kind };
  }
  if (kind === 'earlyHands') {
    checkAllowedKeys(raw, ['kind', 'maxHandsExclusive'], path, errors);
    const maxHandsExclusive = readInt(raw, 'maxHandsExclusive', 1, 32, path, errors);
    if (maxHandsExclusive === null) return null;
    return { kind: 'earlyHands', maxHandsExclusive };
  }
  if (kind === 'lateHands') {
    checkAllowedKeys(raw, ['kind', 'minHandsInclusive'], path, errors);
    const minHandsInclusive = readInt(raw, 'minHandsInclusive', 0, 32, path, errors);
    if (minHandsInclusive === null) return null;
    return { kind: 'lateHands', minHandsInclusive };
  }
  if (kind === 'lateHandsByMode') {
    checkAllowedKeys(raw, ['kind', 'eastMin', 'hanchanMin'], path, errors);
    const eastMin = readInt(raw, 'eastMin', 0, 32, path, errors);
    const hanchanMin = readInt(raw, 'hanchanMin', 0, 32, path, errors);
    if (eastMin === null || hanchanMin === null) return null;
    return { kind: 'lateHandsByMode', eastMin, hanchanMin };
  }
  if (kind === 'meldCountAtLeast') {
    checkAllowedKeys(raw, ['kind', 'count', 'includeAnkan'], path, errors);
    const count = readInt(raw, 'count', 1, 4, path, errors);
    const includeAnkan = readBoolean(raw, 'includeAnkan', path, errors);
    if (count === null || includeAnkan === null) return null;
    return { kind: 'meldCountAtLeast', count, includeAnkan };
  }
  if (kind === 'liveWallWinningCountAtMost') {
    checkAllowedKeys(raw, ['kind', 'maxCount'], path, errors);
    const maxCount = readInt(raw, 'maxCount', 1, 16, path, errors);
    if (maxCount === null) return null;
    return { kind: 'liveWallWinningCountAtMost', maxCount };
  }
  if (kind === 'riichiIppatsuHighValue') {
    checkAllowedKeys(raw, ['kind', 'minHan'], path, errors);
    const minHan = readInt(raw, 'minHan', 1, 13, path, errors);
    if (minHan === null) return null;
    return { kind: 'riichiIppatsuHighValue', minHan };
  }
  if (kind === 'exactWaitPatternSet') {
    checkAllowedKeys(raw, ['kind', 'patternSetId'], path, errors);
    const patternSetId = readNonEmptyString(raw, 'patternSetId', path, errors);
    if (patternSetId === null) return null;
    return { kind: 'exactWaitPatternSet', patternSetId };
  }
  if (kind === 'scoreAtMost') {
    checkAllowedKeys(raw, ['kind', 'maxScore'], path, errors);
    const maxScore = readInt(raw, 'maxScore', -100000, 200000, path, errors);
    if (maxScore === null) return null;
    return { kind: 'scoreAtMost', maxScore };
  }
  if (
    kind === 'hasActiveGoal' ||
    kind === 'notSealedThisRound' ||
    kind === 'isHaiteiDraw' ||
    kind === 'ownerChasingRiichi' ||
    kind === 'otherTenpaiOrRiichiExists' ||
    kind === 'notSelfWonLastRound' ||
    kind === 'duelActive'
  ) {
    checkAllowedKeys(raw, ['kind'], path, errors);
    return { kind };
  }
  if (kind === 'seatWindIs') {
    checkAllowedKeys(raw, ['kind', 'wind'], path, errors);
    const wind = raw.wind;
    if (typeof wind !== 'string' || !(WIND_KINDS as readonly string[]).includes(wind)) {
      errors.push(`${path}.wind: 'east'|'south'|'west'|'north'여야 합니다.`);
      return null;
    }
    return { kind: 'seatWindIs', wind: wind as Wind };
  }
  if (kind === 'hasMeldOfKinds') {
    checkAllowedKeys(raw, ['kind', 'kinds', 'minCount'], path, errors);
    if (!Array.isArray(raw.kinds) || raw.kinds.length === 0) {
      errors.push(`${path}.kinds: 비어 있지 않은 배열이어야 합니다.`);
      return null;
    }
    const kinds: TileKind[] = [];
    raw.kinds.forEach((k, idx) => {
      if (typeof k !== 'number' || !Number.isInteger(k) || k < 0 || k > 33) {
        errors.push(`${path}.kinds[${idx}]: 0~33 범위의 정수여야 합니다.`);
      } else {
        kinds.push(k);
      }
    });
    let minCount: number | undefined;
    if (raw.minCount !== undefined) {
      const parsed = readInt(raw, 'minCount', 1, 4, path, errors);
      if (parsed !== null) minCount = parsed;
    }
    return {
      kind: 'hasMeldOfKinds',
      kinds,
      ...(minCount !== undefined ? { minCount } : {}),
    };
  }
  if (kind === 'selfDiscardCountAtLeast' || kind === 'selfDiscardCountBelow') {
    checkAllowedKeys(raw, ['kind', 'count'], path, errors);
    const count = readInt(raw, 'count', 0, 30, path, errors);
    if (count === null) return null;
    return { kind, count };
  }
  if (kind === 'roundTierAtLeast') {
    checkAllowedKeys(raw, ['kind', 'minTier'], path, errors);
    const minTier = readInt(raw, 'minTier', 1, 16, path, errors);
    if (minTier === null) return null;
    return { kind: 'roundTierAtLeast', minTier };
  }
  if (kind === 'roundTierAtMost') {
    checkAllowedKeys(raw, ['kind', 'maxTier'], path, errors);
    const maxTier = readInt(raw, 'maxTier', 1, 16, path, errors);
    if (maxTier === null) return null;
    return { kind: 'roundTierAtMost', maxTier };
  }
  if (kind === 'roundWaveIs') {
    checkAllowedKeys(raw, ['kind', 'state'], path, errors);
    const state = raw.state;
    if (typeof state !== 'string' || !(WAVE_STATE_KINDS as readonly string[]).includes(state)) {
      errors.push(`${path}.state: 'high'|'normal'|'low'여야 합니다.`);
      return null;
    }
    return { kind: 'roundWaveIs', state: state as WaveState };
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
    if (raw.indicators !== 'first' && raw.indicators !== 'allPublic') {
      errors.push(`${path}.indicators: 'first' 또는 'allPublic'만 지원합니다.`);
      return null;
    }
    return { kind: 'dora', indicators: raw.indicators };
  }
  if (kind === 'declaredSuit') {
    checkAllowedKeys(raw, ['kind', 'includeHonors'], path, errors);
    let includeHonors: boolean | undefined;
    if (raw.includeHonors !== undefined) {
      const parsed = readBoolean(raw, 'includeHonors', path, errors);
      if (parsed !== null) includeHonors = parsed;
    }
    return {
      kind: 'declaredSuit',
      ...(includeHonors !== undefined ? { includeHonors } : {}),
    };
  }
  if (kind === 'windTiles') {
    checkAllowedKeys(raw, ['kind', 'includeRoundWindSouth'], path, errors);
    let includeRoundWindSouth: boolean | undefined;
    if (raw.includeRoundWindSouth !== undefined) {
      const parsed = readBoolean(raw, 'includeRoundWindSouth', path, errors);
      if (parsed !== null) includeRoundWindSouth = parsed;
    }
    return {
      kind: 'windTiles',
      ...(includeRoundWindSouth !== undefined ? { includeRoundWindSouth } : {}),
    };
  }
  if (
    kind === 'publicDoraAndRed' ||
    kind === 'avoidDeclaredSuit' ||
    kind === 'firstRiichiDiscards' ||
    kind === 'effectiveDraw' ||
    kind === 'uselessDraw' ||
    kind === 'winningDraw' ||
    kind === 'effectiveOrWinningDraw' ||
    kind === 'ownerWinningWaits' ||
    kind === 'activeGoalDraw' ||
    kind === 'kanMaterialDraw'
  ) {
    checkAllowedKeys(raw, ['kind'], path, errors);
    return { kind };
  }
  if (kind === 'goalDraw') {
    checkAllowedKeys(raw, ['kind', 'goal'], path, errors);
    const goal = raw.goal;
    if (typeof goal !== 'string' || !(GOAL_KINDS as readonly string[]).includes(goal)) {
      errors.push(`${path}.goal: 지원하지 않는 목표 '${String(goal)}'`);
      return null;
    }
    return { kind: 'goalDraw', goal: goal as OpeningGoalKind };
  }
  if (kind === 'handExactCount') {
    checkAllowedKeys(raw, ['kind', 'count'], path, errors);
    const count = readInt(raw, 'count', 1, 4, path, errors);
    if (count === null) return null;
    return { kind: 'handExactCount', count };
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
  if (raw.kind === 'takamiHarvest') {
    checkAllowedKeys(raw, ['kind'], path, errors);
    return { kind: 'takamiHarvest' };
  }
  if (raw.kind === 'rollRoundWave') {
    checkAllowedKeys(raw, ['kind'], path, errors);
    return { kind: 'rollRoundWave' };
  }
  if (raw.kind === 'rollRoundTier') {
    checkAllowedKeys(raw, ['kind', 'maxTier'], path, errors);
    const maxTier = readInt(raw, 'maxTier', 1, 16, path, errors);
    if (maxTier === null) return null;
    return { kind: 'rollRoundTier', maxTier };
  }
  if (raw.kind === 'disruptOpponentOpeningHands') {
    checkAllowedKeys(
      raw,
      ['kind', 'minTargetShanten', 'candidateHands', 'respectedImmunityFlag'],
      path,
      errors
    );
    const minTargetShanten = readInt(raw, 'minTargetShanten', 1, 6, path, errors);
    const candidateHands = readInt(raw, 'candidateHands', 2, 16, path, errors);
    if (raw.respectedImmunityFlag !== 'immuneToOpeningDisrupt') {
      errors.push(`${path}.respectedImmunityFlag: 'immuneToOpeningDisrupt'여야 합니다.`);
      return null;
    }
    if (minTargetShanten === null || candidateHands === null) return null;
    return {
      kind: 'disruptOpponentOpeningHands',
      minTargetShanten,
      candidateHands,
      respectedImmunityFlag: 'immuneToOpeningDisrupt',
    };
  }
  if (raw.kind === 'openingHandGoal') {
    checkAllowedKeys(raw, ['kind', 'goal', 'candidateHands', 'probability'], path, errors);
    const goal = raw.goal;
    if (typeof goal !== 'string' || !(GOAL_KINDS as readonly string[]).includes(goal)) {
      errors.push(`${path}.goal: 지원하지 않는 목표 '${String(goal)}'`);
      return null;
    }
    const candidateHands = readInt(raw, 'candidateHands', 2, 16, path, errors);
    let probability: number | undefined;
    if (raw.probability !== undefined) {
      const p = readProbability(raw, 'probability', path, errors);
      if (p !== null) probability = p;
    }
    if (candidateHands === null) return null;
    return {
      kind: 'openingHandGoal',
      goal: goal as OpeningGoalKind,
      candidateHands,
      ...(probability !== undefined ? { probability } : {}),
    };
  }
  if (raw.kind === 'openingHandSuitFocus') {
    checkAllowedKeys(raw, ['kind', 'suit', 'candidateHands'], path, errors);
    const suit = raw.suit;
    if (suit !== 'm' && suit !== 'p' && suit !== 's' && suit !== 'z') {
      errors.push(`${path}.suit: 'm'|'p'|'s'|'z'여야 합니다.`);
      return null;
    }
    const candidateHands = readInt(raw, 'candidateHands', 2, 16, path, errors);
    if (candidateHands === null) return null;
    return { kind: 'openingHandSuitFocus', suit, candidateHands };
  }
  if (raw.kind !== 'openingHandQuality' && raw.kind !== 'openingHandPairs') {
    errors.push(`${path}.kind: 지원하지 않는 배패 효과 '${String(raw.kind)}'`);
    return null;
  }
  checkAllowedKeys(
    raw,
    ['kind', 'candidateHands', 'scaleWithTeruChain', 'grantsOpeningDisruptImmunity'],
    path,
    errors
  );
  const candidateHands = readInt(raw, 'candidateHands', 2, 16, path, errors);
  let scaleWithTeruChain: boolean | undefined;
  if (raw.scaleWithTeruChain !== undefined) {
    const parsed = readBoolean(raw, 'scaleWithTeruChain', path, errors);
    if (parsed !== null) scaleWithTeruChain = parsed;
  }
  let grantsOpeningDisruptImmunity: boolean | undefined;
  if (raw.grantsOpeningDisruptImmunity !== undefined) {
    const parsed = readBoolean(raw, 'grantsOpeningDisruptImmunity', path, errors);
    if (parsed !== null) grantsOpeningDisruptImmunity = parsed;
  }
  if (candidateHands === null) return null;
  if (raw.kind === 'openingHandPairs') {
    return { kind: 'openingHandPairs', candidateHands };
  }
  return {
    kind: 'openingHandQuality',
    candidateHands,
    ...(scaleWithTeruChain !== undefined ? { scaleWithTeruChain } : {}),
    ...(grantsOpeningDisruptImmunity !== undefined ? { grantsOpeningDisruptImmunity } : {}),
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
    ['kind', 'selector', 'probability', 'extraCandidates', 'consumeCharge', 'consumeState'],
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
  let consumeState: StateConsumeKind | undefined;
  if (raw.consumeState !== undefined) {
    if (
      raw.consumeState !== 'postCallBoost' &&
      raw.consumeState !== 'disruptOthers' &&
      raw.consumeState !== 'rinshanBoost' &&
      raw.consumeState !== 'duelDraws'
    ) {
      errors.push(`${path}.consumeState: 지원하지 않는 상태 소비 '${String(raw.consumeState)}'`);
    } else {
      consumeState = raw.consumeState;
    }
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
    ...(consumeState !== undefined ? { consumeState } : {}),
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
    checkAllowedKeys(raw, ['ruleId', 'phase', 'when', 'effect'], path, errors);
    let when: OpeningDealCondition[] | undefined;
    if (raw.when !== undefined) {
      if (!Array.isArray(raw.when)) {
        errors.push(`${path}.when: 배열이어야 합니다.`);
      } else {
        when = [];
        raw.when.forEach((w, idx) => {
          if (
            w === 'counterAttackActive' ||
            w === 'tabooIntact' ||
            w === 'evenRound' ||
            w === 'isOorasuNotHarvested' ||
            w === 'teruChainActive' ||
            w === 'hasTeamReservation'
          ) {
            when!.push(w);
          } else if (isRecord(w) && w.kind === 'scoreAtMost') {
            const maxScore = readInt(w, 'maxScore', -100000, 200000, `${path}.when[${idx}]`, errors);
            if (maxScore !== null) when!.push({ kind: 'scoreAtMost', maxScore });
          } else if (isRecord(w) && w.kind === 'rankAtLeast') {
            const minRank = readInt(w, 'minRank', 1, 4, `${path}.when[${idx}]`, errors);
            if (minRank !== null) when!.push({ kind: 'rankAtLeast', minRank });
          } else if (isRecord(w) && w.kind === 'lateHands') {
            const minHandsInclusive = readInt(w, 'minHandsInclusive', 0, 32, `${path}.when[${idx}]`, errors);
            if (minHandsInclusive !== null) when!.push({ kind: 'lateHands', minHandsInclusive });
          } else if (isRecord(w) && w.kind === 'lateHandsByMode') {
            const eastMin = readInt(w, 'eastMin', 0, 32, `${path}.when[${idx}]`, errors);
            const hanchanMin = readInt(w, 'hanchanMin', 0, 32, `${path}.when[${idx}]`, errors);
            if (eastMin !== null && hanchanMin !== null) {
              when!.push({ kind: 'lateHandsByMode', eastMin, hanchanMin });
            }
          } else if (isRecord(w) && w.kind === 'roundTierAtLeast') {
            checkAllowedKeys(w, ['kind', 'minTier'], `${path}.when[${idx}]`, errors);
            const minTier = readInt(w, 'minTier', 1, 16, `${path}.when[${idx}]`, errors);
            if (minTier !== null) when!.push({ kind: 'roundTierAtLeast', minTier });
          } else {
            errors.push(`${path}.when[${idx}]: 지원하지 않는 배패 조건 '${String(w)}'`);
          }
        });
      }
    }
    const effect = parseOpeningDealEffect(raw.effect, `${path}.effect`, errors);
    if (ruleId === null || effect === null) return null;
    return {
      ruleId,
      phase: 'beforeOpeningDeal',
      ...(when !== undefined ? { when } : {}),
      effect,
    };
  }

  if (phase === 'beforeNormalDraw') {
    checkAllowedKeys(raw, ['ruleId', 'phase', 'subject', 'when', 'effect'], path, errors);
    let subject: NormalDrawSubject | undefined;
    if (raw.subject !== undefined) {
      if (
        raw.subject !== 'owner' &&
        raw.subject !== 'others' &&
        raw.subject !== 'leader' &&
        raw.subject !== 'firstRiichi' &&
        raw.subject !== 'duelTarget'
      ) {
        errors.push(`${path}.subject: 'owner' | 'others' | 'leader' | 'firstRiichi' | 'duelTarget'여야 합니다.`);
      } else {
        subject = raw.subject;
      }
    }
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
      ...(subject !== undefined ? { subject } : {}),
      when,
      effect,
    };
  }

  if (phase === 'beforeCallResponse') {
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
    if (!isRecord(raw.effect) || raw.effect.kind !== 'blockCallResponses') {
      errors.push(`${path}.effect: blockCallResponses여야 합니다.`);
      return null;
    }
    checkAllowedKeys(
      raw.effect,
      ['kind', 'applyFuritenOnBlockedRon', 'respectedImmunityFlag'],
      `${path}.effect`,
      errors
    );
    const applyFuritenOnBlockedRon = readBoolean(
      raw.effect,
      'applyFuritenOnBlockedRon',
      `${path}.effect`,
      errors
    );
    if (raw.effect.respectedImmunityFlag !== 'immuneToResponseBlock') {
      errors.push(`${path}.effect.respectedImmunityFlag: 'immuneToResponseBlock'여야 합니다.`);
      return null;
    }
    if (ruleId === null || applyFuritenOnBlockedRon === null) return null;
    return {
      ruleId,
      phase: 'beforeCallResponse',
      when,
      effect: {
        kind: 'blockCallResponses',
        applyFuritenOnBlockedRon,
        respectedImmunityFlag: 'immuneToResponseBlock',
      },
    };
  }

  if (phase === 'suppressDrawEffect') {
    checkAllowedKeys(raw, ['ruleId', 'phase', 'when', 'probability', 'targetMode'], path, errors);
    if (!Array.isArray(raw.when)) {
      errors.push(`${path}.when: 배열이어야 합니다.`);
      return null;
    }
    const when: NormalDrawCondition[] = [];
    raw.when.forEach((item, idx) => {
      const cond = parseCondition(item, `${path}.when[${idx}]`, errors);
      if (cond !== null) when.push(cond);
    });
    const probability = readProbability(raw, 'probability', path, errors);
    let targetMode: 'all' | 'sealedTarget' | undefined;
    if (raw.targetMode !== undefined) {
      if (raw.targetMode !== 'all' && raw.targetMode !== 'sealedTarget') {
        errors.push(`${path}.targetMode: 'all' 또는 'sealedTarget'이어야 합니다.`);
      } else {
        targetMode = raw.targetMode;
      }
    }
    if (ruleId === null || probability === null) return null;
    return {
      ruleId,
      phase: 'suppressDrawEffect',
      when,
      probability,
      ...(targetMode !== undefined ? { targetMode } : {}),
    };
  }

  if (phase === 'beforeDiscardLegal') {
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
    if (!isRecord(raw.effect) || raw.effect.kind !== 'forbidDangerousDiscardsIfSafeExists') {
      errors.push(`${path}.effect: forbidDangerousDiscardsIfSafeExists여야 합니다.`);
      return null;
    }
    checkAllowedKeys(raw.effect, ['kind'], `${path}.effect`, errors);
    if (ruleId === null) return null;
    return {
      ruleId,
      phase: 'beforeDiscardLegal',
      when,
      effect: { kind: 'forbidDangerousDiscardsIfSafeExists' },
    };
  }

  if (phase === 'beforeSettlement') {
    checkAllowedKeys(raw, ['ruleId', 'phase', 'effect'], path, errors);
    if (!isRecord(raw.effect) || raw.effect.kind !== 'ronPaymentFloorProtection') {
      errors.push(`${path}.effect: ronPaymentFloorProtection이어야 합니다.`);
      return null;
    }
    checkAllowedKeys(raw.effect, ['kind', 'minRemainingScore'], `${path}.effect`, errors);
    const minRemainingScore = readInt(
      raw.effect,
      'minRemainingScore',
      0,
      25000,
      `${path}.effect`,
      errors
    );
    if (ruleId === null || minRemainingScore === null) return null;
    return {
      ruleId,
      phase: 'beforeSettlement',
      effect: { kind: 'ronPaymentFloorProtection', minRemainingScore },
    };
  }

  if (phase === 'observation') {
    checkAllowedKeys(raw, ['ruleId', 'phase', 'when', 'grant'], path, errors);
    if (!Array.isArray(raw.when)) {
      errors.push(`${path}.when: 배열이어야 합니다.`);
      return null;
    }
    const when: NormalDrawCondition[] = [];
    raw.when.forEach((item, idx) => {
      const cond = parseCondition(item, `${path}.when[${idx}]`, errors);
      if (cond !== null) when.push(cond);
    });
    const grant = raw.grant;
    if (
      typeof grant !== 'string' ||
      !(OBSERVATION_GRANT_KINDS as readonly string[]).includes(grant)
    ) {
      errors.push(`${path}.grant: 지원하지 않는 관측 권한 '${String(grant)}'`);
      return null;
    }
    if (ruleId === null) return null;
    return {
      ruleId,
      phase: 'observation',
      when,
      grant: grant as ObservationGrantKind,
    };
  }

  if (phase === 'beforeRinshanDraw') {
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
      phase: 'beforeRinshanDraw',
      when,
      effect,
    };
  }

  if (phase === 'eventTrigger') {
    checkAllowedKeys(raw, ['ruleId', 'phase', 'event', 'meldKinds', 'action', 'value'], path, errors);
    const event = raw.event;
    if (
      typeof event !== 'string' ||
      !(TRIGGER_EVENT_KINDS as readonly string[]).includes(event)
    ) {
      errors.push(`${path}.event: 지원하지 않는 사건 '${String(event)}'`);
      return null;
    }
    const action = raw.action;
    if (
      typeof action !== 'string' ||
      !(TRIGGER_ACTION_KINDS as readonly string[]).includes(action)
    ) {
      errors.push(`${path}.action: 지원하지 않는 상태 동작 '${String(action)}'`);
      return null;
    }
    let meldKinds: Array<'chi' | 'pon' | 'daiminkan' | 'kakan' | 'ankan'> | undefined;
    if (raw.meldKinds !== undefined) {
      if (!Array.isArray(raw.meldKinds)) {
        errors.push(`${path}.meldKinds: 배열이어야 합니다.`);
      } else {
        meldKinds = [];
        raw.meldKinds.forEach((m, idx) => {
          if (typeof m !== 'string' || !(MELD_KINDS as readonly string[]).includes(m)) {
            errors.push(`${path}.meldKinds[${idx}]: 지원하지 않는 부로 종류 '${String(m)}'`);
          } else {
            meldKinds!.push(m as 'chi' | 'pon' | 'daiminkan' | 'kakan' | 'ankan');
          }
        });
      }
    }
    let value: number | undefined;
    if (raw.value !== undefined) {
      const parsedVal = readInt(raw, 'value', 1, 20, path, errors);
      if (parsedVal !== null) value = parsedVal;
    }
    if (ruleId === null) return null;
    return {
      ruleId,
      phase: 'eventTrigger',
      event: event as AbilityTriggerEvent,
      ...(meldKinds !== undefined ? { meldKinds } : {}),
      action: action as AbilityTriggerAction,
      ...(value !== undefined ? { value } : {}),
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
    if (raw.actionKind !== 'declare_suit' && raw.actionKind !== 'seal_target') {
      errors.push(`${path}.actionKind: 'declare_suit' 또는 'seal_target'만 지원합니다.`);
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
      actionKind: raw.actionKind,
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
      'avoidPublicDoraDiscard',
      'preferCallsForAbility',
      'awakenedStyle',
      'avoidDangerWhenObserved',
      'preferAnkanAndKakan',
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
  let avoidPublicDoraDiscard: boolean | undefined;
  if (raw.avoidPublicDoraDiscard !== undefined) {
    const parsed = readBoolean(raw, 'avoidPublicDoraDiscard', path, errors);
    if (parsed !== null) avoidPublicDoraDiscard = parsed;
  }
  let preferCallsForAbility: boolean | undefined;
  if (raw.preferCallsForAbility !== undefined) {
    const parsed = readBoolean(raw, 'preferCallsForAbility', path, errors);
    if (parsed !== null) preferCallsForAbility = parsed;
  }
  let awakenedStyle: 'honitsu' | undefined;
  if (raw.awakenedStyle !== undefined) {
    if (raw.awakenedStyle !== 'honitsu') {
      errors.push(`${path}.awakenedStyle: 'honitsu'여야 합니다.`);
    } else {
      awakenedStyle = 'honitsu';
    }
  }
  let avoidDangerWhenObserved: boolean | undefined;
  if (raw.avoidDangerWhenObserved !== undefined) {
    const parsed = readBoolean(raw, 'avoidDangerWhenObserved', path, errors);
    if (parsed !== null) avoidDangerWhenObserved = parsed;
  }
  let preferAnkanAndKakan: boolean | undefined;
  if (raw.preferAnkanAndKakan !== undefined) {
    const parsed = readBoolean(raw, 'preferAnkanAndKakan', path, errors);
    if (parsed !== null) preferAnkanAndKakan = parsed;
  }
  if (suitDeclarationMinCount === null || suitDeclarationDiscardFallback === null) {
    return null;
  }
  return {
    preferredStyle,
    declaredSuitStyle,
    suitDeclarationMinCount,
    suitDeclarationDiscardFallback,
    ...(avoidPublicDoraDiscard !== undefined ? { avoidPublicDoraDiscard } : {}),
    ...(preferCallsForAbility !== undefined ? { preferCallsForAbility } : {}),
    ...(awakenedStyle !== undefined ? { awakenedStyle } : {}),
    ...(avoidDangerWhenObserved !== undefined ? { avoidDangerWhenObserved } : {}),
    ...(preferAnkanAndKakan !== undefined ? { preferAnkanAndKakan } : {}),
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
    [
      'id',
      'refId',
      'name',
      'summary',
      'sourceNote',
      'playableInSelector',
      'immuneToResponseBlock',
      'immuneToOpeningDisrupt',
      'immuneToDrawSeal',
      'teamOnly',
      'copyPoolPolicy',
      'defaultProfileId',
      'profiles',
    ],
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
  let immuneToResponseBlock: boolean | undefined;
  if (raw.immuneToResponseBlock !== undefined) {
    const parsed = readBoolean(raw, 'immuneToResponseBlock', path, errors);
    if (parsed !== null) immuneToResponseBlock = parsed;
  }
  let immuneToOpeningDisrupt: boolean | undefined;
  if (raw.immuneToOpeningDisrupt !== undefined) {
    const parsed = readBoolean(raw, 'immuneToOpeningDisrupt', path, errors);
    if (parsed !== null) immuneToOpeningDisrupt = parsed;
  }
  let immuneToDrawSeal: boolean | undefined;
  if (raw.immuneToDrawSeal !== undefined) {
    const parsed = readBoolean(raw, 'immuneToDrawSeal', path, errors);
    if (parsed !== null) immuneToDrawSeal = parsed;
  }
  let teamOnly: boolean | undefined;
  if (raw.teamOnly !== undefined) {
    const parsed = readBoolean(raw, 'teamOnly', path, errors);
    if (parsed !== null) teamOnly = parsed;
  }
  let copyPoolPolicy: CopyPoolPolicy | undefined;
  if (raw.copyPoolPolicy !== undefined) {
    if (!isRecord(raw.copyPoolPolicy)) {
      errors.push(`${path}.copyPoolPolicy: 객체여야 합니다.`);
    } else {
      checkAllowedKeys(
        raw.copyPoolPolicy,
        ['excludeSelf', 'excludeNoAbility', 'excludeTeamOnly', 'excludeRecursiveCopy', 'requireRefId'],
        `${path}.copyPoolPolicy`,
        errors
      );
      const requireRefId = raw.copyPoolPolicy.requireRefId === undefined
        ? undefined
        : readBoolean(raw.copyPoolPolicy, 'requireRefId', `${path}.copyPoolPolicy`, errors);
      const excludeSelf = readBoolean(raw.copyPoolPolicy, 'excludeSelf', `${path}.copyPoolPolicy`, errors);
      const excludeNoAbility = readBoolean(raw.copyPoolPolicy, 'excludeNoAbility', `${path}.copyPoolPolicy`, errors);
      const excludeTeamOnly = readBoolean(raw.copyPoolPolicy, 'excludeTeamOnly', `${path}.copyPoolPolicy`, errors);
      const excludeRecursiveCopy = readBoolean(raw.copyPoolPolicy, 'excludeRecursiveCopy', `${path}.copyPoolPolicy`, errors);
      if (
        requireRefId !== null &&
        excludeSelf !== null &&
        excludeNoAbility !== null &&
        excludeTeamOnly !== null &&
        excludeRecursiveCopy !== null
      ) {
        copyPoolPolicy = {
          excludeSelf,
          excludeNoAbility,
          excludeTeamOnly,
          excludeRecursiveCopy,
          ...(requireRefId !== undefined ? { requireRefId } : {}),
        };
      }
    }
  }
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
    ...(immuneToResponseBlock !== undefined ? { immuneToResponseBlock } : {}),
    ...(immuneToOpeningDisrupt !== undefined ? { immuneToOpeningDisrupt } : {}),
    ...(immuneToDrawSeal !== undefined ? { immuneToDrawSeal } : {}),
    ...(teamOnly !== undefined ? { teamOnly } : {}),
    ...(copyPoolPolicy !== undefined ? { copyPoolPolicy } : {}),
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
    ...(catalog.waitPatternSets ? { waitPatternSets: catalog.waitPatternSets } : {}),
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
  checkAllowedKeys(
    raw,
    ['schemaVersion', 'catalogVersion', 'waitPatternSets', 'characters', 'recipes'],
    'catalog',
    errors
  );
  if (raw.schemaVersion !== 1) {
    errors.push('catalog.schemaVersion: 1이어야 합니다.');
  }
  const catalogVersion = readNonEmptyString(raw, 'catalogVersion', 'catalog', errors);

  const waitPatternSets: Record<string, WaitPatternDefinition[]> = {};
  if (raw.waitPatternSets !== undefined) {
    if (!isRecord(raw.waitPatternSets)) {
      errors.push('catalog.waitPatternSets: 객체여야 합니다.');
    } else {
      for (const [setId, list] of Object.entries(raw.waitPatternSets)) {
        if (!Array.isArray(list)) {
          errors.push(`catalog.waitPatternSets.${setId}: 배열이어야 합니다.`);
          continue;
        }
        const patterns: WaitPatternDefinition[] = [];
        list.forEach((p, idx) => {
          if (!isRecord(p)) {
            errors.push(`catalog.waitPatternSets.${setId}[${idx}]: 객체여야 합니다.`);
            return;
          }
          checkAllowedKeys(p, ['name', 'kinds'], `catalog.waitPatternSets.${setId}[${idx}]`, errors);
          const pName = readNonEmptyString(p, 'name', `catalog.waitPatternSets.${setId}[${idx}]`, errors);
          if (!Array.isArray(p.kinds) || p.kinds.length === 0) {
            errors.push(`catalog.waitPatternSets.${setId}[${idx}].kinds: 비어 있지 않은 배열이어야 합니다.`);
            return;
          }
          const kinds: number[] = [];
          p.kinds.forEach((k, kIdx) => {
            if (typeof k !== 'number' || !Number.isInteger(k) || k < 0 || k > 33) {
              errors.push(`catalog.waitPatternSets.${setId}[${idx}].kinds[${kIdx}]: 0~33 정수여야 합니다.`);
            } else {
              kinds.push(k);
            }
          });
          if (pName !== null) {
            patterns.push({ name: pName, kinds });
          }
        });
        waitPatternSets[setId] = patterns;
      }
    }
  }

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
      const beforeRinshanDrawRules: BeforeRinshanDrawRule[] = [];
      const beforeCallResponseRules: BeforeCallResponseRule[] = [];
      const beforeDiscardLegalRules: BeforeDiscardLegalRule[] = [];
      const beforeSettlementRules: BeforeSettlementRule[] = [];
      const suppressDrawEffectRules: SuppressDrawEffectRule[] = [];
      const observationRules: ObservationRule[] = [];
      const declareActionRules: DeclareActionRule[] = [];
      const eventTriggerRules: EventTriggerRule[] = [];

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
          } else if (rule.phase === 'beforeRinshanDraw') {
            beforeRinshanDrawRules.push(rule);
          } else if (rule.phase === 'beforeCallResponse') {
            beforeCallResponseRules.push(rule);
          } else if (rule.phase === 'beforeDiscardLegal') {
            beforeDiscardLegalRules.push(rule);
          } else if (rule.phase === 'beforeSettlement') {
            beforeSettlementRules.push(rule);
          } else if (rule.phase === 'suppressDrawEffect') {
            suppressDrawEffectRules.push(rule);
          } else if (rule.phase === 'observation') {
            observationRules.push(rule);
          } else if (rule.phase === 'declareAction') {
            declareActionRules.push(rule);
          } else {
            eventTriggerRules.push(rule);
          }
        }
      }

      // Semantic checks across rules in the profile
      const declareSuitRule = declareActionRules.find((r) => r.actionKind === 'declare_suit');
      const sealTargetRule = declareActionRules.find((r) => r.actionKind === 'seal_target');
      for (const rule of beforeNormalDrawRules) {
        if (rule.effect.consumeCharge === true && declareSuitRule === undefined) {
          errors.push(
            `character '${charDef.id}' / profile '${profile.profileId}' / rule '${rule.ruleId}': consumeCharge를 사용하려면 charges가 있는 declareAction 규칙이 필요합니다.`
          );
        }
        if (
          (rule.effect.selector.kind === 'declaredSuit' ||
            rule.effect.selector.kind === 'avoidDeclaredSuit') &&
          !rule.when.some((w) => w.kind === 'declaredSuitActive')
        ) {
          errors.push(
            `character '${charDef.id}' / profile '${profile.profileId}' / rule '${rule.ruleId}': ${rule.effect.selector.kind} 선택자는 declaredSuitActive 조건이 필요합니다.`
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
          immuneToResponseBlock: charDef.immuneToResponseBlock === true,
          immuneToOpeningDisrupt: charDef.immuneToOpeningDisrupt === true,
          immuneToDrawSeal: charDef.immuneToDrawSeal === true,
          teamOnly: charDef.teamOnly === true,
          copyPoolPolicy: charDef.copyPoolPolicy ?? null,
          cpuPolicy: profile.cpuPolicy,
          beforeOpeningDealRules,
          beforeNormalDrawRules,
          beforeRinshanDrawRules,
          beforeCallResponseRules,
          beforeDiscardLegalRules,
          beforeSettlementRules,
          suppressDrawEffectRules,
          observationRules,
          declareActionRules,
          eventTriggerRules,
          maxCharges: declareSuitRule ? declareSuitRule.charges : null,
          maxSealCharges: sealTargetRule ? sealTargetRule.charges : null,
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
    ...(Object.keys(waitPatternSets).length > 0 ? { waitPatternSets } : {}),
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
      waitPatternSets,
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
      waitPatternSets: {
        type: 'object',
        additionalProperties: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['name', 'kinds'],
            properties: {
              name: { type: 'string', minLength: 1 },
              kinds: {
                type: 'array',
                minItems: 1,
                items: { type: 'integer', minimum: 0, maximum: 33 },
              },
            },
          },
        },
      },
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
          immuneToResponseBlock: { type: 'boolean' },
          immuneToOpeningDisrupt: { type: 'boolean' },
          immuneToDrawSeal: { type: 'boolean' },
          teamOnly: { type: 'boolean' },
          copyPoolPolicy: {
            type: 'object',
            additionalProperties: false,
            required: ['excludeSelf', 'excludeNoAbility', 'excludeTeamOnly', 'excludeRecursiveCopy'],
            properties: {
              excludeSelf: { type: 'boolean' },
              excludeNoAbility: { type: 'boolean' },
              excludeTeamOnly: { type: 'boolean' },
              excludeRecursiveCopy: { type: 'boolean' },
              requireRefId: { type: 'boolean' },
            },
          },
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
              avoidPublicDoraDiscard: { type: 'boolean' },
              preferCallsForAbility: { type: 'boolean' },
              awakenedStyle: { enum: ['honitsu'] },
              avoidDangerWhenObserved: { type: 'boolean' },
              preferAnkanAndKakan: { type: 'boolean' },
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
                { $ref: '#/$defs/beforeRinshanDrawRule' },
                { $ref: '#/$defs/beforeCallResponseRule' },
                { $ref: '#/$defs/beforeDiscardLegalRule' },
                { $ref: '#/$defs/beforeSettlementRule' },
                { $ref: '#/$defs/suppressDrawEffectRule' },
                { $ref: '#/$defs/observationRule' },
                { $ref: '#/$defs/declareActionRule' },
                { $ref: '#/$defs/eventTriggerRule' },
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
          when: {
            type: 'array',
            items: {
              oneOf: [
                {
                  enum: [
                    'counterAttackActive',
                    'tabooIntact',
                    'evenRound',
                    'isOorasuNotHarvested',
                    'teruChainActive',
                    'hasTeamReservation',
                  ],
                },
                {
                  type: 'object',
                  required: ['kind'],
                  properties: {
                    kind: {
                      enum: [
                        'lateHands',
                        'lateHandsByMode',
                        'scoreAtMost',
                        'rankAtLeast',
                        'roundTierAtLeast',
                      ],
                    },
                    minHandsInclusive: { type: 'integer', minimum: 0, maximum: 32 },
                    eastMin: { type: 'integer', minimum: 0, maximum: 32 },
                    hanchanMin: { type: 'integer', minimum: 0, maximum: 32 },
                    maxScore: { type: 'integer', minimum: -100000, maximum: 200000 },
                    minRank: { type: 'integer', minimum: 1, maximum: 4 },
                    minTier: { type: 'integer', minimum: 1, maximum: 16 },
                  },
                },
              ],
            },
          },
          effect: {
            type: 'object',
            additionalProperties: false,
            required: ['kind'],
            properties: {
              kind: {
                enum: [
                  'openingHandQuality',
                  'openingHandPairs',
                  'openingHandSuitFocus',
                  'openingHandGoal',
                  'takamiHarvest',
                  'disruptOpponentOpeningHands',
                  'rollRoundTier',
                  'rollRoundWave',
                ],
              },
              suit: { enum: [...SUIT_KINDS] },
              goal: { enum: [...GOAL_KINDS] },
              candidateHands: { type: 'integer', minimum: 2, maximum: 16 },
              minTargetShanten: { type: 'integer', minimum: 1, maximum: 6 },
              respectedImmunityFlag: { const: 'immuneToOpeningDisrupt' },
              probability: { type: 'number', minimum: 0, maximum: 1 },
              scaleWithTeruChain: { type: 'boolean' },
              grantsOpeningDisruptImmunity: { type: 'boolean' },
              maxTier: { type: 'integer', minimum: 1, maximum: 16 },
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
          subject: { enum: [...SUBJECT_KINDS] },
          when: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['kind'],
              properties: {
                kind: { enum: [...CONDITION_KINDS] },
                maxHandsExclusive: { type: 'integer', minimum: 1, maximum: 32 },
                minHandsInclusive: { type: 'integer', minimum: 0, maximum: 32 },
                eastMin: { type: 'integer', minimum: 0, maximum: 32 },
                hanchanMin: { type: 'integer', minimum: 0, maximum: 32 },
                count: { type: 'integer', minimum: 0, maximum: 30 },
                includeAnkan: { type: 'boolean' },
                maxCount: { type: 'integer', minimum: 1, maximum: 16 },
                minHan: { type: 'integer', minimum: 1, maximum: 13 },
                patternSetId: { type: 'string', minLength: 1 },
                maxScore: { type: 'integer', minimum: -100000, maximum: 200000 },
                wind: { enum: [...WIND_KINDS] },
                kinds: {
                  type: 'array',
                  minItems: 1,
                  items: { type: 'integer', minimum: 0, maximum: 33 },
                },
                minCount: { type: 'integer', minimum: 1, maximum: 4 },
                minTier: { type: 'integer', minimum: 1, maximum: 16 },
                maxTier: { type: 'integer', minimum: 1, maximum: 16 },
                state: { enum: [...WAVE_STATE_KINDS] },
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
                  indicators: { enum: ['first', 'allPublic'] },
                  includeHonors: { type: 'boolean' },
                  includeRoundWindSouth: { type: 'boolean' },
                  count: { type: 'integer', minimum: 1, maximum: 4 },
                  goal: { enum: [...GOAL_KINDS] },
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
              consumeState: { enum: [...CONSUME_STATE_KINDS] },
            },
          },
        },
      },
      beforeRinshanDrawRule: {
        type: 'object',
        additionalProperties: false,
        required: ['ruleId', 'phase', 'when', 'effect'],
        properties: {
          ruleId: { type: 'string', minLength: 1 },
          phase: { const: 'beforeRinshanDraw' },
          when: { $ref: '#/$defs/beforeNormalDrawRule/properties/when' },
          effect: { $ref: '#/$defs/beforeNormalDrawRule/properties/effect' },
        },
      },
      beforeCallResponseRule: {
        type: 'object',
        additionalProperties: false,
        required: ['ruleId', 'phase', 'when', 'effect'],
        properties: {
          ruleId: { type: 'string', minLength: 1 },
          phase: { const: 'beforeCallResponse' },
          when: { $ref: '#/$defs/beforeNormalDrawRule/properties/when' },
          effect: {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'applyFuritenOnBlockedRon', 'respectedImmunityFlag'],
            properties: {
              kind: { const: 'blockCallResponses' },
              applyFuritenOnBlockedRon: { type: 'boolean' },
              respectedImmunityFlag: { const: 'immuneToResponseBlock' },
            },
          },
        },
      },
      beforeDiscardLegalRule: {
        type: 'object',
        additionalProperties: false,
        required: ['ruleId', 'phase', 'when', 'effect'],
        properties: {
          ruleId: { type: 'string', minLength: 1 },
          phase: { const: 'beforeDiscardLegal' },
          when: { $ref: '#/$defs/beforeNormalDrawRule/properties/when' },
          effect: {
            type: 'object',
            additionalProperties: false,
            required: ['kind'],
            properties: {
              kind: { const: 'forbidDangerousDiscardsIfSafeExists' },
            },
          },
        },
      },
      beforeSettlementRule: {
        type: 'object',
        additionalProperties: false,
        required: ['ruleId', 'phase', 'effect'],
        properties: {
          ruleId: { type: 'string', minLength: 1 },
          phase: { const: 'beforeSettlement' },
          effect: {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'minRemainingScore'],
            properties: {
              kind: { const: 'ronPaymentFloorProtection' },
              minRemainingScore: { type: 'integer', minimum: 0, maximum: 25000 },
            },
          },
        },
      },
      suppressDrawEffectRule: {
        type: 'object',
        additionalProperties: false,
        required: ['ruleId', 'phase', 'when', 'probability'],
        properties: {
          ruleId: { type: 'string', minLength: 1 },
          phase: { const: 'suppressDrawEffect' },
          when: { $ref: '#/$defs/beforeNormalDrawRule/properties/when' },
          probability: { type: 'number', minimum: 0, maximum: 1 },
          targetMode: { enum: ['all', 'sealedTarget'] },
        },
      },
      observationRule: {
        type: 'object',
        additionalProperties: false,
        required: ['ruleId', 'phase', 'when', 'grant'],
        properties: {
          ruleId: { type: 'string', minLength: 1 },
          phase: { const: 'observation' },
          when: { $ref: '#/$defs/beforeNormalDrawRule/properties/when' },
          grant: { enum: [...OBSERVATION_GRANT_KINDS] },
        },
      },
      eventTriggerRule: {
        type: 'object',
        additionalProperties: false,
        required: ['ruleId', 'phase', 'event', 'action'],
        properties: {
          ruleId: { type: 'string', minLength: 1 },
          phase: { const: 'eventTrigger' },
          event: { enum: [...TRIGGER_EVENT_KINDS] },
          meldKinds: {
            type: 'array',
            items: { enum: [...MELD_KINDS] },
          },
          action: { enum: [...TRIGGER_ACTION_KINDS] },
          value: { type: 'integer', minimum: 1, maximum: 20 },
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
          actionKind: { enum: ['declare_suit', 'seal_target'] },
          maxDiscardsExclusive: { type: 'integer', minimum: 0, maximum: 30 },
          charges: { type: 'integer', minimum: 1, maximum: 50 },
          oncePerRound: { type: 'boolean' },
          forbidInRiichi: { type: 'boolean' },
        },
      },
    },
  };
}
