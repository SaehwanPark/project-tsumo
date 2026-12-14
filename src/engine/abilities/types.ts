import type { PrngState } from '../rng';
import type { SeatIndex, Suit, TileId, TileKind } from '../types';

export type CharacterId = string;

export type AbilityPhase = 'beforeOpeningDeal' | 'beforeNormalDraw' | 'declareAction';

export type NormalDrawCondition =
  | { readonly kind: 'menzen' }
  | { readonly kind: 'declaredSuitActive' }
  | { readonly kind: 'firstRiichiExists' };

export type TileSelector =
  | { readonly kind: 'dora'; readonly indicators: 'first' }
  | { readonly kind: 'declaredSuit' }
  | { readonly kind: 'handExactCount'; readonly count: number }
  | { readonly kind: 'firstRiichiDiscards' }
  | { readonly kind: 'effectiveDraw' }
  | { readonly kind: 'uselessDraw' }
  | {
      readonly kind: 'tilePredicate';
      readonly suits?: readonly Suit[];
      readonly kinds?: readonly TileKind[];
      readonly includeRedFive?: boolean;
    };

export type OpeningDealEffect = {
  readonly kind: 'openingHandQuality';
  readonly candidateHands: number;
};

export interface BeforeOpeningDealRule {
  readonly ruleId: string;
  readonly phase: 'beforeOpeningDeal';
  readonly effect: OpeningDealEffect;
}

export type NormalDrawEffect = {
  readonly kind: 'candidateSwap';
  readonly selector: TileSelector;
  readonly probability: number;
  readonly extraCandidates: number;
  readonly consumeCharge?: boolean;
};

export interface BeforeNormalDrawRule {
  readonly ruleId: string;
  readonly phase: 'beforeNormalDraw';
  readonly when: readonly NormalDrawCondition[];
  readonly effect: NormalDrawEffect;
}

export interface DeclareActionRule {
  readonly ruleId: string;
  readonly phase: 'declareAction';
  readonly actionKind: 'declare_suit';
  readonly maxDiscardsExclusive: number;
  readonly charges: number;
  readonly oncePerRound: boolean;
  readonly forbidInRiichi: boolean;
}

export type AbilityRule = BeforeOpeningDealRule | BeforeNormalDrawRule | DeclareActionRule;

export interface AbilityRecipe {
  readonly schemaVersion: 1;
  readonly recipeId: string;
  readonly rules: readonly AbilityRule[];
}

export interface CpuPolicy {
  readonly preferredStyle: 'balanced' | 'menzen';
  readonly declaredSuitStyle: 'honitsu' | null;
  readonly suitDeclarationMinCount: number;
  readonly suitDeclarationDiscardFallback: number;
}

export interface AbilityProfile {
  readonly profileId: string;
  readonly name: string;
  readonly source: string;
  readonly modes: readonly ('east' | 'hanchan')[];
  readonly recipeIds: readonly string[];
  readonly cpuPolicy: CpuPolicy;
}

export interface CharacterDefinition {
  readonly id: CharacterId;
  readonly refId?: string;
  readonly name: string;
  readonly summary: string;
  readonly sourceNote?: string;
  readonly playableInSelector: boolean;
  readonly defaultProfileId: string;
  readonly profiles: readonly AbilityProfile[];
}

export interface AbilityCatalog {
  readonly schemaVersion: 1;
  readonly catalogVersion: string;
  readonly characters: readonly CharacterDefinition[];
  readonly recipes: readonly AbilityRecipe[];
}

export interface CompiledAbilityPlan {
  readonly characterId: CharacterId;
  readonly refId?: string;
  readonly profileId: string;
  readonly name: string;
  readonly summary: string;
  readonly playableInSelector: boolean;
  readonly cpuPolicy: CpuPolicy;
  readonly beforeOpeningDealRules: readonly BeforeOpeningDealRule[];
  readonly beforeNormalDrawRules: readonly BeforeNormalDrawRule[];
  readonly declareActionRules: readonly DeclareActionRule[];
  readonly maxCharges: number | null;
}

export interface CompiledAbilityCatalog {
  readonly schemaVersion: 1;
  readonly catalogVersion: string;
  readonly catalogHash: string;
  readonly rawCatalog: AbilityCatalog;
  readonly characterList: readonly CharacterDefinition[];
  readonly byCharacterId: ReadonlyMap<CharacterId, CompiledAbilityPlan>;
}

export interface SeatAbilityState {
  readonly characterId: CharacterId;
  readonly declaredSuit: Exclude<Suit, 'z'> | null;
  readonly remainingCharges: number | null;
  readonly declaredThisRound: boolean;
}

export interface AbilityDrawLog {
  readonly seat: SeatIndex;
  readonly characterId: CharacterId;
  readonly roundIndex: number;
  readonly targeted: boolean;
  readonly hit: boolean;
  readonly swapped: boolean;
}

export interface NormalDrawContext {
  readonly isMenzen: boolean;
  readonly firstDoraIndicator: TileKind | undefined;
  readonly declaredSuit: Exclude<Suit, 'z'> | null;
  readonly remainingCharges: number | null;
  readonly hand: readonly TileId[];
  readonly meldsCount: number;
  readonly firstRiichiDiscards: readonly TileId[] | null;
}

export interface NormalDrawExecutionResult {
  readonly nextWall: TileId[];
  readonly nextPrng: PrngState;
  readonly targeted: boolean;
  readonly hit: boolean;
  readonly swapped: boolean;
  readonly nextAbilityState: SeatAbilityState;
}
