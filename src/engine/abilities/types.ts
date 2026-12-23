import type { PrngState } from '../rng';
import type { Meld, SeatIndex, Suit, TileId, TileKind, Wind } from '../types';

export type CharacterId = string;

export type WaveState = 'high' | 'normal' | 'low';

export type AbilityPhase =
  | 'beforeOpeningDeal'
  | 'beforeNormalDraw'
  | 'beforeRinshanDraw'
  | 'beforeCallResponse'
  | 'beforeDiscardLegal'
  | 'beforeSettlement'
  | 'suppressDrawEffect'
  | 'observation'
  | 'declareAction'
  | 'eventTrigger';

export type NormalDrawSubject = 'owner' | 'others' | 'leader' | 'firstRiichi' | 'duelTarget';

export type OpeningGoalKind =
  | 'ittsu_or_kokushi'
  | 'yakuman_seed'
  | 'sanshoku'
  | 'ryuka_high_hand'
  | 'kan_triplets'
  | 'koromo_honors_pairs';

export type OpeningDealCondition =
  | 'counterAttackActive'
  | 'tabooIntact'
  | 'evenRound'
  | 'isOorasuNotHarvested'
  | 'teruChainActive'
  | 'hasTeamReservation'
  | { readonly kind: 'lateHands'; readonly minHandsInclusive: number }
  | { readonly kind: 'lateHandsByMode'; readonly eastMin: number; readonly hanchanMin: number }
  | { readonly kind: 'scoreAtMost'; readonly maxScore: number }
  | { readonly kind: 'rankAtLeast'; readonly minRank: number }
  | { readonly kind: 'roundTierAtLeast'; readonly minTier: number };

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
  | { readonly kind: 'riichiIppatsuHighValue'; readonly minHan: number }
  | { readonly kind: 'exactWaitPatternSet'; readonly patternSetId: string }
  | { readonly kind: 'hasActiveGoal' }
  | { readonly kind: 'notSealedThisRound' }
  | { readonly kind: 'isHaiteiDraw' }
  | { readonly kind: 'scoreAtMost'; readonly maxScore: number }
  | { readonly kind: 'ownerChasingRiichi' }
  | { readonly kind: 'seatWindIs'; readonly wind: Wind }
  | { readonly kind: 'hasMeldOfKinds'; readonly kinds: readonly TileKind[]; readonly minCount?: number }
  | { readonly kind: 'selfDiscardCountAtLeast'; readonly count: number }
  | { readonly kind: 'selfDiscardCountBelow'; readonly count: number }
  | { readonly kind: 'otherTenpaiOrRiichiExists' }
  | { readonly kind: 'roundTierAtLeast'; readonly minTier: number }
  | { readonly kind: 'roundTierAtMost'; readonly maxTier: number }
  | { readonly kind: 'roundWaveIs'; readonly state: WaveState }
  | { readonly kind: 'notSelfWonLastRound' }
  | { readonly kind: 'duelActive' };

export type TileSelector =
  | { readonly kind: 'dora'; readonly indicators: 'first' | 'allPublic' }
  | { readonly kind: 'publicDoraAndRed' }
  | { readonly kind: 'declaredSuit'; readonly includeHonors?: boolean }
  | { readonly kind: 'avoidDeclaredSuit' }
  | { readonly kind: 'windTiles'; readonly includeRoundWindSouth?: boolean }
  | { readonly kind: 'handExactCount'; readonly count: number }
  | { readonly kind: 'firstRiichiDiscards' }
  | { readonly kind: 'effectiveDraw' }
  | { readonly kind: 'uselessDraw' }
  | { readonly kind: 'winningDraw' }
  | { readonly kind: 'effectiveOrWinningDraw' }
  | { readonly kind: 'ownerWinningWaits' }
  | { readonly kind: 'goalDraw'; readonly goal: OpeningGoalKind }
  | { readonly kind: 'activeGoalDraw' }
  | { readonly kind: 'kanMaterialDraw' }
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
      readonly scaleWithTeruChain?: boolean;
      readonly grantsOpeningDisruptImmunity?: boolean;
    }
  | {
      readonly kind: 'openingHandPairs';
      readonly candidateHands: number;
    }
  | {
      readonly kind: 'openingHandSuitFocus';
      readonly suit: Suit;
      readonly candidateHands: number;
    }
  | {
      readonly kind: 'openingHandGoal';
      readonly goal: OpeningGoalKind;
      readonly candidateHands: number;
      readonly probability?: number;
    }
  | {
      readonly kind: 'takamiHarvest';
    }
  | {
      readonly kind: 'disruptOpponentOpeningHands';
      readonly minTargetShanten: number;
      readonly candidateHands: number;
      readonly respectedImmunityFlag: 'immuneToOpeningDisrupt';
    }
  | {
      readonly kind: 'rollRoundTier';
      readonly maxTier: number;
    }
  | {
      readonly kind: 'rollRoundWave';
    };

export interface BeforeOpeningDealRule {
  readonly ruleId: string;
  readonly phase: 'beforeOpeningDeal';
  readonly when?: readonly OpeningDealCondition[];
  readonly effect: OpeningDealEffect;
}

export type StateConsumeKind = 'postCallBoost' | 'disruptOthers' | 'rinshanBoost' | 'duelDraws';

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
  | 'onDiscardPublicDoraOrRed'
  | 'onFirstDiscard'
  | 'onOpponentKanConfirmed'
  | 'onOpponentChasingRiichiConfirmed';

export type AbilityTriggerAction =
  | 'setAwakened'
  | 'clearAwakened'
  | 'setCounterAttack'
  | 'clearCounterAttack'
  | 'breakTaboo'
  | 'grantPostCallBoost'
  | 'grantRinshanBoost'
  | 'grantDisruptOthers'
  | 'setFirstRiichiBoost'
  | 'recordTakamiSeed'
  | 'updateTeruChain'
  | 'sealThisRound'
  | 'markWonThisRound'
  | 'setDuelTarget';

export interface EventTriggerRule {
  readonly ruleId: string;
  readonly phase: 'eventTrigger';
  readonly event: AbilityTriggerEvent;
  readonly meldKinds?: readonly ('chi' | 'pon' | 'daiminkan' | 'kakan' | 'ankan')[];
  readonly action: AbilityTriggerAction;
  readonly value?: number;
}

export interface DeclareSuitActionRule {
  readonly ruleId: string;
  readonly phase: 'declareAction';
  readonly actionKind: 'declare_suit';
  readonly maxDiscardsExclusive: number;
  readonly charges: number;
  readonly oncePerRound: boolean;
  readonly forbidInRiichi: boolean;
}

export interface SealTargetActionRule {
  readonly ruleId: string;
  readonly phase: 'declareAction';
  readonly actionKind: 'seal_target';
  readonly maxDiscardsExclusive: number;
  readonly charges: number;
  readonly oncePerRound: boolean;
  readonly forbidInRiichi: boolean;
}

export type DeclareActionRule = DeclareSuitActionRule | SealTargetActionRule;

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

export type ObservationGrantKind =
  | 'tenpaiSeats'
  | 'dangerTileKinds'
  | 'opponentHandSuits'
  | 'targetGoal'
  | 'futureDraws';

export interface ObservationRule {
  readonly ruleId: string;
  readonly phase: 'observation';
  readonly when: readonly NormalDrawCondition[];
  readonly grant: ObservationGrantKind;
}

export interface SuppressDrawEffectRule {
  readonly ruleId: string;
  readonly phase: 'suppressDrawEffect';
  readonly when: readonly NormalDrawCondition[];
  readonly probability: number;
  readonly targetMode?: 'all' | 'sealedTarget';
}

export interface BeforeDiscardLegalRule {
  readonly ruleId: string;
  readonly phase: 'beforeDiscardLegal';
  readonly when: readonly NormalDrawCondition[];
  readonly effect: {
    readonly kind: 'forbidDangerousDiscardsIfSafeExists';
  };
}

export interface BeforeSettlementRule {
  readonly ruleId: string;
  readonly phase: 'beforeSettlement';
  readonly effect: {
    readonly kind: 'ronPaymentFloorProtection';
    readonly minRemainingScore: number;
  };
}

export type AbilityRule =
  | BeforeOpeningDealRule
  | BeforeNormalDrawRule
  | BeforeRinshanDrawRule
  | BeforeCallResponseRule
  | BeforeDiscardLegalRule
  | BeforeSettlementRule
  | SuppressDrawEffectRule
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
  readonly preferAnkanAndKakan?: boolean;
}

export interface AbilityProfile {
  readonly profileId: string;
  readonly name: string;
  readonly source: string;
  readonly modes: readonly ('east' | 'hanchan')[];
  readonly recipeIds: readonly string[];
  readonly cpuPolicy: CpuPolicy;
}

export interface CopyPoolPolicy {
  readonly excludeSelf: boolean;
  readonly excludeNoAbility: boolean;
  readonly excludeTeamOnly: boolean;
  readonly excludeRecursiveCopy: boolean;
  readonly requireRefId?: boolean;
}

export interface CharacterDefinition {
  readonly id: CharacterId;
  readonly refId?: string;
  readonly name: string;
  readonly summary: string;
  readonly sourceNote?: string;
  readonly playableInSelector: boolean;
  readonly immuneToResponseBlock?: boolean;
  readonly immuneToOpeningDisrupt?: boolean;
  readonly immuneToDrawSeal?: boolean;
  readonly teamOnly?: boolean;
  readonly copyPoolPolicy?: CopyPoolPolicy;
  readonly defaultProfileId: string;
  readonly profiles: readonly AbilityProfile[];
}

export interface WaitPatternDefinition {
  readonly name: string;
  readonly kinds: readonly TileKind[];
}

export interface AbilityCatalog {
  readonly schemaVersion: 1;
  readonly catalogVersion: string;
  readonly waitPatternSets?: Readonly<Record<string, readonly WaitPatternDefinition[]>>;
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
  readonly immuneToOpeningDisrupt: boolean;
  readonly immuneToDrawSeal: boolean;
  readonly teamOnly: boolean;
  readonly copyPoolPolicy: CopyPoolPolicy | null;
  readonly cpuPolicy: CpuPolicy;
  readonly beforeOpeningDealRules: readonly BeforeOpeningDealRule[];
  readonly beforeNormalDrawRules: readonly BeforeNormalDrawRule[];
  readonly beforeRinshanDrawRules: readonly BeforeRinshanDrawRule[];
  readonly beforeCallResponseRules: readonly BeforeCallResponseRule[];
  readonly beforeDiscardLegalRules: readonly BeforeDiscardLegalRule[];
  readonly beforeSettlementRules: readonly BeforeSettlementRule[];
  readonly suppressDrawEffectRules: readonly SuppressDrawEffectRule[];
  readonly observationRules: readonly ObservationRule[];
  readonly declareActionRules: readonly DeclareActionRule[];
  readonly eventTriggerRules: readonly EventTriggerRule[];
  readonly maxCharges: number | null;
  readonly maxSealCharges: number | null;
}

export interface CompiledAbilityCatalog {
  readonly schemaVersion: 1;
  readonly catalogVersion: string;
  readonly catalogHash: string;
  readonly rawCatalog: AbilityCatalog;
  readonly waitPatternSets: Readonly<Record<string, readonly WaitPatternDefinition[]>>;
  readonly characterList: readonly CharacterDefinition[];
  readonly byCharacterId: ReadonlyMap<CharacterId, CompiledAbilityPlan>;
}

export interface ActiveAbilityGoal {
  readonly name: string;
  readonly targetKinds: readonly TileKind[];
}

export interface SeatAbilityState {
  readonly characterId: CharacterId;
  readonly copiedCharacterId: CharacterId | null;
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
  readonly sealedThisRound: boolean;
  readonly haiteiReservedTileId: TileId | null;
  // E4 round/match goal & record state
  readonly activeGoal: ActiveAbilityGoal | null;
  readonly teruChainCount: number;
  readonly teruLastBasePoints: number | null;
  readonly teruChainBroken: boolean;
  readonly takamiSeeds: readonly TileKind[];
  readonly takamiHarvested: boolean;
  readonly teamReservationActiveThisRound: boolean;
  // National expansion round/match states
  readonly roundTier: number | null;
  readonly roundWaveState: WaveState | null;
  readonly wonThisRound: boolean;
  readonly wonLastRound: boolean;
  readonly sealChargesRemaining: number | null;
  readonly sealedTargetSeat: SeatIndex | null;
  readonly sealedTargetThisRound: boolean;
  readonly sealedTargetAttempted: boolean;
  readonly duelTargetSeat: SeatIndex | null;
  readonly duelRemainingDraws: number;
  readonly duelUsedThisRound: boolean;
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
  readonly structuralWaits?: readonly TileKind[];
  readonly waitPatternSets?: Readonly<Record<string, readonly WaitPatternDefinition[]>>;
  readonly isHaiteiDraw?: boolean;
  readonly protectedTileIds?: ReadonlySet<TileId>;
  readonly ownerScore?: number;
  readonly seatWind?: Wind;
  readonly roundWind?: Wind;
  readonly ownerMelds?: readonly Meld[];
  readonly ownerDiscardCount?: number;
  readonly ownerSeat?: SeatIndex;
  readonly firstRiichiSeat?: SeatIndex | null;
  readonly otherTenpaiOrRiichiExists?: boolean;
  readonly targetSeat?: SeatIndex;
}

export interface NormalDrawExecutionResult {
  readonly nextWall: TileId[];
  readonly nextPrng: PrngState;
  readonly targeted: boolean;
  readonly hit: boolean;
  readonly swapped: boolean;
  readonly nextAbilityState: SeatAbilityState;
}
