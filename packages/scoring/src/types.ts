import type { CentiPoints } from './centipoints.js';

/**
 * The 11-category partition is itself an inference. The handout names 7 table
 * categories and assigns the narrative rules to no category at all — the last four
 * exist so those rules are not silently dropped. Rendered as such on /rulebook.
 */
export const CATEGORY_CODES = [
  'nss_social',
  'professional_bodies',
  'fests',
  'publications',
  'qualifying_exams',
  'health_fitness',
  'value_added_courses',
  'outreach_teaching',
  'leadership_service',
  'innovation_projects',
  'sponsorship',
] as const;

export type CategoryCode = (typeof CATEGORY_CODES)[number];

/** The second, independent cap axis (Rule 13). */
export const SOURCE_AXES = ['college', 'ngo', 'neutral'] as const;
export type SourceAxis = (typeof SOURCE_AXES)[number];

export type Confidence = 'EXPLICIT' | 'INFERRED' | 'ASSUMED' | 'MISSING';

/** How a source assignment was arrived at — the three /rulebook badges. */
export type SourceProvenance = 'explicit' | 'inferred' | 'unmapped';

export type EntryType = 'regular' | 'lateral';

export type RuleId = string;

/** Verbatim, per Phase 2 of the build spec. */
export const CLAIM_STATUSES = [
  'draft',
  'scanning',
  'needs_confirmation',
  'submitted',
  'approved',
  'rejected',
  'withdrawn',
] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

/** Claims that count toward the awarded scorecard. rejected/withdrawn are excluded. */
export const SCORABLE_STATUSES: readonly ClaimStatus[] = ['submitted', 'approved'];

/**
 * How repeated claims against one rule, within one academic year, combine into a
 * single scorable unit's earned-before-caps value.
 */
export type Aggregation =
  /** Each claim awards `awardCp`; they sum, then clamp at the rule maximum. */
  | { readonly kind: 'flat'; readonly awardCp: CentiPoints }
  /** At most one award per academic year no matter how many claims. */
  | { readonly kind: 'once_per_year'; readonly awardCp: CentiPoints }
  /**
   * Award is a step function of the claim COUNT in the year, not a per-claim sum.
   * Blood donation: >=1 -> 10, >=2 -> 20. Three donations is 20, not 30.
   */
  | {
      readonly kind: 'count_tiered';
      readonly tiers: readonly { readonly minCount: number; readonly awardCp: CentiPoints }[];
    }
  /** Award is chosen from named tiers carried on the claim (submitted/published/...). */
  | {
      readonly kind: 'value_tiered';
      readonly tiers: readonly { readonly tier: string; readonly awardCp: CentiPoints }[];
    }
  /** Per countable unit (days walked), with its own unit ceiling inside the year. */
  | {
      readonly kind: 'per_unit';
      readonly perUnitCp: CentiPoints;
      readonly maxUnits: number;
      readonly unitLabel: string;
    }
  /** Integer rate with flooring. Sponsorship: 1 cp per INR 100. */
  | { readonly kind: 'rate'; readonly divisor: number; readonly unitLabel: string }
  /** The source states duties but no number. Awards nothing and says why. */
  | { readonly kind: 'no_value_in_source'; readonly configRef: string };

export interface SourceAssignment {
  /** null means "not assigned by the source document" — resolved by config, then policy. */
  readonly source: SourceAxis | null;
  readonly confidence: Confidence;
}

export interface Rule {
  readonly id: RuleId;
  readonly label: string;
  readonly category: CategoryCode;
  /**
   * Cap groups this rule's units pass through, innermost first. MUST be laminar and
   * MUST nest inside `category` — the flow network depends on it (see network.ts).
   * The token `fest:$FEST` is substituted per claim with the fest the claim names.
   */
  readonly capGroups: readonly string[];
  readonly aggregation: Aggregation;
  /** Printed per-unit maximum, applied at evaluate() time. */
  readonly ruleMaxCp: CentiPoints | null;
  readonly sourceAssignment: SourceAssignment;
  readonly citation: string;
  readonly ambiguityRefs: readonly string[];
  readonly confidence: Confidence;
  readonly notes?: string;
}

export interface Category {
  readonly code: CategoryCode;
  readonly label: string;
  readonly citation: string;
}

export type CapScope = 'category' | 'cap_group' | 'source' | 'global';
export type CapKind = 'max' | 'min';
export type CapWindow = 'lifetime' | 'academic_year';

export interface Cap {
  readonly scope: CapScope;
  readonly key: string;
  readonly kind: CapKind;
  readonly limitCp: CentiPoints;
  readonly window: CapWindow;
  readonly citation: string;
}

/** A single logged activity. The engine never sees a certificate or a model output. */
export interface Claim {
  readonly id: string;
  readonly ruleId: RuleId;
  /** Academic year START year: 2024 means 2024-25. */
  readonly academicYear: number;
  readonly status: ClaimStatus;
  /** value_tiered rules: which tier this claim evidences. */
  readonly tier?: string;
  /** per_unit rules: how many countable units (e.g. days of 10,000+ steps). */
  readonly units?: number;
  /** rate rules: the raw amount (e.g. INR raised). */
  readonly amount?: number;
  /** fests: which fest, so per-fest cap groups can bind. */
  readonly festKey?: string;
  /** LEAD.CLUB_COORDINATOR vs FEST.CLUB_COORDINATOR disambiguation. */
  readonly eventCount?: number;
  readonly eventName?: string;
  /** Only consulted under unmappedPolicy 'student_declared'. */
  readonly declaredSource?: SourceAxis;
}

export interface Student {
  readonly id: string;
  readonly entryType: EntryType;
  /** Per-user column. Any literal 100 in the scorer is a bug. */
  readonly requiredCp: CentiPoints;
}

/** One (student, rule, academicYear, discriminator) bucket. */
export interface ScorableUnit {
  readonly key: string;
  readonly ruleId: RuleId;
  readonly category: CategoryCode;
  readonly academicYear: number;
  readonly source: SourceAxis;
  readonly sourceProvenance: SourceProvenance;
  readonly capGroups: readonly string[];
  readonly claimIds: readonly string[];
  /** Before any cap-table arithmetic, but AFTER the rule's own printed maximum. */
  readonly earnedBeforeCapsCp: CentiPoints;
  /** Before the rule maximum too — needed to attribute rule_max forfeiture. */
  readonly rawEarnedCp: CentiPoints;
  readonly notes: readonly string[];
}

export type ForfeitReasonCode =
  | 'rule_max'
  | 'cap_group'
  | 'category_cap'
  | 'source_cap'
  | 'no_value_in_source';

export interface ForfeitEntry {
  readonly reason: ForfeitReasonCode;
  readonly capKey: string;
  readonly cp: CentiPoints;
}

export interface UnitAward {
  readonly unit: ScorableUnit;
  readonly awardedCp: CentiPoints;
  readonly forfeitedCp: CentiPoints;
  /** Sums exactly to forfeitedCp. Multiple reasons can appear with their own amounts. */
  readonly forfeitReason: readonly ForfeitEntry[];
  /** Every cap saturated on this unit's path, whether or not it was attributed cp. */
  readonly bindingCaps: readonly { readonly reason: ForfeitReasonCode; readonly capKey: string }[];
}

export interface YearStatus {
  readonly academicYear: number;
  readonly earnedBeforeCapsCp: CentiPoints;
  readonly awardedAfterCapsCp: CentiPoints;
  readonly floorCp: CentiPoints;
  readonly status: 'met' | 'short';
  readonly evaluatedOn: 'earned_before_caps' | 'awarded_after_caps';
}

export type WarningCode =
  | 'REQUIREMENT_UNREACHABLE_UNDER_POLICY'
  | 'YEARLY_FLOOR_SHORT'
  | 'RULE_HAS_NO_POINT_VALUE'
  | 'AWAITING_OFFICIAL_VALUE';

export interface ScoringWarning {
  readonly code: WarningCode;
  readonly message: string;
  readonly detail?: Readonly<Record<string, string | number>>;
}

export interface AxisTotal {
  readonly key: string;
  readonly awardedCp: CentiPoints;
  readonly earnedBeforeCapsCp: CentiPoints;
  readonly limitCp: CentiPoints;
  readonly forfeitedCp: CentiPoints;
}

export interface FeasibilityResult {
  readonly maxAttainableCp: CentiPoints;
  readonly requiredCp: CentiPoints;
  readonly reachable: boolean;
  readonly perSourceCeilingCp: Readonly<Record<SourceAxis, CentiPoints>>;
  readonly explanation: string;
}

export interface ScoreResult {
  readonly catalogVersion: string;
  readonly configHash: string;
  readonly requiredCp: CentiPoints;
  readonly awardedCp: CentiPoints;
  readonly earnedBeforeCapsCp: CentiPoints;
  readonly units: readonly UnitAward[];
  readonly byCategory: readonly AxisTotal[];
  readonly bySource: readonly AxisTotal[];
  readonly byCapGroup: readonly AxisTotal[];
  readonly byYear: readonly YearStatus[];
  readonly warnings: readonly ScoringWarning[];
  readonly feasibility: FeasibilityResult;
  readonly auditHash: string;
}
