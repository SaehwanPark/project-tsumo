import type { PrngState } from '../rng';
import type { SeatIndex, Suit, TileId, TileKind } from '../types';

export type CharacterId = string;

export type AbilityPhase =
  | 'beforeOpeningDeal'
  | 'beforeNormalDraw'
  | 'beforeRinshanDraw'
  | 'beforeCallResponse'
  | 'observation'
  | 'declareAction'
  | 'eventTrigger';

export type NormalDrawSubject = 'owner' | 'others' | 'leader';

export type OpeningDealCondition =
  | 'counterAttackActive'
  | 'tabooIntact'
  | { readonly kind: 'lateHands'; readonly minHandsInclusive: number }
  | { readonly kind: 'lateHandsByMode'; readonly eastMin: number; readonly hanchanMin: number };

export type NormalDrawCondition =
  | { readonly kind: 'menzen' }
  | { readonly kind: 'declaredSuitActive' }
  | { readonly kind: 'firstRiichiExists' }
  | { readonly kind: 'awakened' }
  | { readonly kind: 'counterAttackActive' }
  | { readonly kind: 'tabooIntact' }
  | { readonly kind: 'earlyHands'; readonly maxHandsExclusive: number }
  | { readonly kind: 'lateHands'; readonly minHandsInclusive: number }
  | { readonly kind: 'lateHandsByMode'; readonly eastMin: number; readonly hanchanMin: number }
  | { readonly kind: 'postCallBoostActive' }
  | { readonly kind: 'disruptOthersActive' }
  | { readonly kind: 'firstRiichiBoostActive' }
  | { readonly kind: 'meldCountAtLeast'; readonly count: number; readonly includeAnkan: boolean }
  | { readonly kind: 'ownerTenpai' }
  | { readonly kind: 'rinshanBoostActive' }
  | { readonly kind: 'liveWallWinningCountAtMost'; readonly maxCount: number }
  | { readonly kind: 'riichiIppatsuHighValue'; readonly minHan: number };

export type TileSelector =
  | { readonly kind: 'dora'; readonly indicators: 'first' | 'allPublic' }
  | { readonly kind: 'publicDoraAndRed' }
  | { readonly kind: 'declaredSuit' }
  | { readonly kind: 'handExactCount'; readonly count: number }
  | { readonly kind: 'firstRiichiDiscards' }
  | { readonly kind: 'effectiveDraw' }
  | { readonly kind: 'uselessDraw' }
  | { readonly kind: 'winningDraw' }
  | { readonly kind: 'effectiveOrWinningDraw' }
  | { readonly kind: 'ownerWinningWaits' }
  | {
      readonly kind: 'tilePredicate';
      readonly suits?: readonly Suit[];
      readonly kinds?: readonly TileKind[];
      readonly includeRedFive?: boolean;
    };

export type OpeningDealEffect =
  | {
      readonly kind: 'openingHandQuality';
      readonly candidateHands: number;
    }
  | {
      readonly kind: 'openingHandPairs';
      readonly candidateHands: number;
    }
  | {
      readonly kind: 'openingHandSuitFocus';
      readonly suit: Suit;
      readonly candidateHands: number;
    };

export interface BeforeOpeningDealRule {
  readonly ruleId: string;
  readonly phase: 'beforeOpeningDeal';
  readonly when?: readonly OpeningDealCondition[];
  readonly effect: OpeningDealEffect;
}

export type StateConsumeKind = 'postCallBoost' | 'disruptOthers' | 'rinshanBoost';

export type NormalDrawEffect = {
  readonly kind: 'candidateSwap';
  readonly selector: TileSelector;
  readonly probability: number;
  readonly extraCandidates: number;
  readonly consumeCharge?: boolean;
  readonly consumeState?: StateConsumeKind;
};

export interface BeforeNormalDrawRule {
  readonly ruleId: string;
  readonly phase: 'beforeNormalDraw';
  readonly subject?: NormalDrawSubject;
  readonly when: readonly NormalDrawCondition[];
  readonly effect: NormalDrawEffect;
}

export interface BeforeRinshanDrawRule {
  readonly ruleId: string;
  readonly phase: 'beforeRinshanDraw';
  readonly when: readonly NormalDrawCondition[];
  readonly effect: NormalDrawEffect;
}

export type AbilityTriggerEvent =
  | 'onSelfWin'
  | 'onOtherWin'
  | 'onDirectDealIn'
  | 'onMeldConfirmed'
  | 'onFirstRiichiConfirmed'
  | 'onDiscardPublicDoraOrRed';

export type AbilityTriggerAction =
  | 'setAwakened'
  | 'clearAwakened'
  | 'setCounterAttack'
  | 'clearCounterAttack'
  | 'breakTaboo'
  | 'grantPostCallBoost'
  | 'grantRinshanBoost'
  | 'grantDisruptOthers'
  | 'setFirstRiichiBoost';

export interface EventTriggerRule {
  readonly ruleId: string;
  readonly phase: 'eventTrigger';
  readonly event: AbilityTriggerEvent;
  readonly meldKinds?: readonly ('chi' | 'pon' | 'daiminkan' | 'kakan' | 'ankan')[];
  readonly action: AbilityTriggerAction;
  readonly value?: number;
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

export interface BeforeCallResponseRule {
  readonly ruleId: string;
  readonly phase: 'beforeCallResponse';
  readonly when: readonly NormalDrawCondition[];
  readonly effect: {
    readonly kind: 'blockCallResponses';
    readonly applyFuritenOnBlockedRon: boolean;
    readonly respectedImmunityFlag: 'immuneToResponseBlock';
  };
}

export type ObservationGrantKind = 'tenpaiSeats' | 'dangerTileKinds' | 'opponentHandSuits';

export interface ObservationRule {
  readonly ruleId: string;
  readonly phase: 'observation';
  readonly when: readonly NormalDrawCondition[];
  readonly grant: ObservationGrantKind;
}

export type AbilityRule =
  | BeforeOpeningDealRule
  | BeforeNormalDrawRule
  | BeforeRinshanDrawRule
  | BeforeCallResponseRule
  | ObservationRule
  | DeclareActionRule
  | EventTriggerRule;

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
  readonly avoidPublicDoraDiscard?: boolean;
  readonly preferCallsForAbility?: boolean;
  readonly awakenedStyle?: 'honitsu';
  readonly avoidDangerWhenObserved?: boolean;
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
  readonly immuneToResponseBlock?: boolean;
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
  readonly immuneToResponseBlock: boolean;
  readonly cpuPolicy: CpuPolicy;
  readonly beforeOpeningDealRules: readonly BeforeOpeningDealRule[];
  readonly beforeNormalDrawRules: readonly BeforeNormalDrawRule[];
  readonly beforeRinshanDrawRules: readonly BeforeRinshanDrawRule[];
  readonly beforeCallResponseRules: readonly BeforeCallResponseRule[];
  readonly observationRules: readonly ObservationRule[];
  readonly declareActionRules: readonly DeclareActionRule[];
  readonly eventTriggerRules: readonly EventTriggerRule[];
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
  // E2 match-lifetime state
  readonly awakenedRemainingHands: number;
  readonly tabooBroken: boolean;
  readonly counterAttackActive: boolean;
  // E2 round-lifetime state
  readonly postCallBoostCharges: number;
  readonly rinshanBoostActive: boolean;
  readonly disruptOthersNextDraws: number;
  readonly firstRiichiBoostActive: boolean;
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
  readonly publicDoraIndicators: readonly TileKind[];
  readonly declaredSuit: Exclude<Suit, 'z'> | null;
  readonly remainingCharges: number | null;
  readonly hand: readonly TileId[];
  readonly meldsCount: number;
  readonly nonAnkanMeldCount: number;
  readonly firstRiichiDiscards: readonly TileId[] | null;
  readonly handIndex: number;
  readonly mode?: 'east' | 'hanchan';
  readonly seatAbility: SeatAbilityState;
  readonly ownerWinningWaits: readonly TileKind[];
  readonly liveWallWinningCount?: number;
  readonly isRiichi?: boolean;
  readonly isIppatsu?: boolean;
  readonly ownerMaxIppatsuHan?: number;
}

export interface NormalDrawExecutionResult {
  readonly nextWall: TileId[];
  readonly nextPrng: PrngState;
  readonly targeted: boolean;
  readonly hit: boolean;
  readonly swapped: boolean;
  readonly nextAbilityState: SeatAbilityState;
}
