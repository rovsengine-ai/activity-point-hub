import { UNBOUNDED_CP, points } from './centipoints.js';
import type { CentiPoints } from './centipoints.js';
import { hashValue } from './hash.js';
import type { CategoryCode, Confidence, RuleId, SourceAxis } from './types.js';

/**
 * GOVERNING PRINCIPLE: where the handout is ambiguous, the engine encodes the ambiguity,
 * never a silent resolution. Every open question is a key here with a default, an
 * alternatives list, a confidence, a rationale and a citation — mirrored into the
 * policy_assumption table and rendered on /rulebook.
 *
 * Resolving one of these by editing rules.ts is always the wrong move.
 */

export interface PolicyAssumption {
  readonly key: string;
  readonly question: string;
  readonly defaultValue: string;
  readonly alternatives: readonly string[];
  readonly confidence: Confidence;
  readonly rationale: string;
  readonly citation: string;
}

export type UnmappedPolicy = 'default_college' | 'default_neutral' | 'student_declared';
export type TierMode = 'highest_applicable' | 'additive';
export type FestCapMode = 'per_fest' | 'shared';
export type ThirdFestPolicy = 'shared_other' | 'own_group';
export type SectionCapMode = 'section_wide' | 'per_row';
export type YearlyFloorBasis = 'earned_before_caps' | 'awarded_after_caps';
export type ReportPointsPolicy = 'precondition_only' | 'awards_five';
export type GeoPhotoPolicy = 'require' | 'warn' | 'ignore';
export type OutreachRateBasis = 'max_on_completion' | 'per_day_unspecified';

export interface ScoringConfig {
  readonly unmappedPolicy: UnmappedPolicy;
  readonly tierMode: TierMode;
  readonly festCapMode: FestCapMode;
  readonly thirdFestPolicy: ThirdFestPolicy;
  readonly sectionCapMode: Readonly<Record<CategoryCode, SectionCapMode>>;
  readonly yearlyFloorBasis: YearlyFloorBasis;
  readonly reportPointsPolicy: ReportPointsPolicy;
  readonly evidenceCompleteness: {
    readonly requireCertificate: boolean;
    readonly requireReport: boolean;
    readonly requireGeoPhoto: GeoPhotoPolicy;
  };
  /** Q7's third bucket has no printed ceiling. Configurable so the question stays visible. */
  readonly neutralSourceCapCp: CentiPoints;
  /** Every non-EXPLICIT source assignment lives here, not in rules.ts. */
  readonly sourceOverrides: Readonly<Record<RuleId, SourceAxis>>;
  /** Q1. null means the source states no value and none has been invented. */
  readonly dpcAwardCp: CentiPoints | null;
  readonly outreachRateBasis: OutreachRateBasis;
}

/**
 * The inferred-college source map. NOT hardcoded in rules.ts, precisely because these are
 * inferences: NSS.BOOK_DRIVE and NSS.INDEC in particular are weak — NSS is the National
 * Service Scheme and a book collection drive is routinely run with an NGO partner.
 */
export const DEFAULT_SOURCE_OVERRIDES: Readonly<Record<RuleId, SourceAxis>> = {
  'FEST.CORE_COMMITTEE': 'college',
  'FEST.SENIOR_COORDINATOR': 'college',
  'FEST.JUNIOR_EVENT_COORDINATOR': 'college',
  'FEST.VOLUNTEER': 'college',
  'FEST.CLUB_COORDINATOR': 'college',
  'PROF.CHAIR_SEC_TREAS': 'college',
  'PROF.JOINT_SEC_VICE_CHAIR': 'college',
  'PROF.EC_MEMBER': 'college',
  'LEAD.CLUB_COORDINATOR': 'college',
  'LEAD.CLASS_REP': 'college',
  'LEAD.DPC': 'college',
  'LEAD.DEPT_SEMINAR': 'college',
  'NSS.BOOK_DRIVE': 'college',
  'NSS.INDEC': 'college',
};

const ALL_SECTION_WIDE: Readonly<Record<CategoryCode, SectionCapMode>> = {
  nss_social: 'section_wide',
  professional_bodies: 'section_wide',
  fests: 'section_wide',
  publications: 'section_wide',
  qualifying_exams: 'section_wide',
  health_fitness: 'section_wide',
  value_added_courses: 'section_wide',
  outreach_teaching: 'section_wide',
  leadership_service: 'section_wide',
  innovation_projects: 'section_wide',
  sponsorship: 'section_wide',
};

export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  unmappedPolicy: 'default_neutral',
  tierMode: 'highest_applicable',
  festCapMode: 'per_fest',
  thirdFestPolicy: 'shared_other',
  sectionCapMode: ALL_SECTION_WIDE,
  yearlyFloorBasis: 'earned_before_caps',
  reportPointsPolicy: 'precondition_only',
  evidenceCompleteness: {
    requireCertificate: true,
    requireReport: true,
    requireGeoPhoto: 'warn',
  },
  neutralSourceCapCp: UNBOUNDED_CP,
  sourceOverrides: DEFAULT_SOURCE_OVERRIDES,
  dpcAwardCp: null,
  outreachRateBasis: 'max_on_completion',
};

const HANDOUT = 'BMSCE Dean–Student Affairs AICTE Activity Points handout';

export const POLICY_ASSUMPTIONS: readonly PolicyAssumption[] = [
  {
    key: 'Q1 · dpcAwardCp',
    question: 'What is the Department Placement Coordinator worth?',
    defaultValue: 'null — no value stated in the source, and none invented',
    alternatives: ['any integer cp value supplied by the Dean’s office'],
    confidence: 'MISSING',
    rationale:
      'The handout gives the DPC a full paragraph of duties and no number anywhere. This was ' +
      'raised as a stop-and-ask item and the answer was that the value is not known. A claim ' +
      'against LEAD.DPC is therefore accepted and awarded 0 cp with an AWAITING_OFFICIAL_VALUE ' +
      'note, so that the gap is visible on the scorecard rather than papered over.',
    citation: `${HANDOUT}, narrative item 11`,
  },
  {
    key: 'Q2 · reportPointsPolicy',
    question: 'Does the mandatory 1-page report earn 5 points itself, or is 5 a floor?',
    defaultValue: 'precondition_only',
    alternatives: ['awards_five'],
    confidence: 'ASSUMED',
    rationale:
      'The phrase "1 page report with photos and the certificate (5 activity points)" sits inside ' +
      'the evidence requirements, not the rate card. Reading it as a separate award would pay ' +
      'every claim an extra 5 and inflate every total.',
    citation: `${HANDOUT}, evidence requirements paragraph`,
  },
  {
    key: 'Q3 · sectionCapMode.nss_social',
    question: 'Does each row of Table 1 cap at 20 independently, or does the section share one 20?',
    defaultValue: 'section_wide',
    alternatives: ['per_row'],
    confidence: 'ASSUMED',
    rationale:
      'The header reads "maximum of 20 points will be awarded for each of the activity" while each ' +
      'row also prints a Max Points cell of 20. Per-row would let Table 1 alone yield 60, which ' +
      'reads as a formatting artefact rather than intent. Toggleable, because it is genuinely unclear.',
    citation: `${HANDOUT}, Table 1 header and Max Points column`,
  },
  {
    key: 'Q4 · PROF.JOINT_SEC_VICE_CHAIR',
    question: 'Is Joint Secretary really equal to Chairman at 20?',
    defaultValue: 'seeded as printed: 20',
    alternatives: ['15, giving the 20/15/10 gradient the tiers imply'],
    confidence: 'EXPLICIT',
    rationale:
      'The page prints 20, identical to the tier above it, with EC Member at 10 below. Suspect, but ' +
      'transcribing what is printed is the whole point of a verbatim seed. Any deviation is a config change.',
    citation: `${HANDOUT}, Table 2`,
  },
  {
    key: 'Q5 · PROJ.BEYOND_CURRICULUM',
    question: 'Are participation in a national competition and winning it both worth 20?',
    defaultValue: 'seeded as printed: both 20',
    alternatives: ['winner above participation, e.g. 20 vs 10'],
    confidence: 'EXPLICIT',
    rationale:
      'The sentence reads "20 points if a student participates in a national level competition ' +
      '(20 points for a winner)", which collapses the distinction. Seeded as printed.',
    citation: `${HANDOUT}, narrative item 7`,
  },
  {
    key: 'Q6 · yearly floor vs cumulative total',
    question: 'How does the 30-points-per-year floor interact with the 100-point total?',
    defaultValue: 'separate dimensions, never summed',
    alternatives: ['treat 30 x 4 = 120 as the real requirement'],
    confidence: 'INFERRED',
    rationale:
      'Rule 14 requires 30 points per year and 30 x 4 = 120 exceeds the 100-point requirement, so ' +
      'the two cannot be the same quantity. Yearly compliance is a separate axis from cumulative progress.',
    citation: `${HANDOUT}, rule 14`,
  },
  {
    key: 'Q7 · unmappedPolicy',
    question: 'Which activities count as college events and which as NGO volunteering?',
    defaultValue: 'default_neutral',
    alternatives: ['default_college', 'student_declared'],
    confidence: 'INFERRED',
    rationale:
      'Rule 13 mandates a 60/40 college/NGO split but never maps activities to either side. Only ' +
      'three rules are explicitly NGO and they share one 20-point category cap, so default_college ' +
      'puts the ceiling at 60 + 20 = 80 and makes the 100-point requirement unreachable. That is a ' +
      'property of the source document, not of the student — see computeFeasibility().',
    citation: `${HANDOUT}, rule 13`,
  },
  {
    key: 'Q12 · thirdFestPolicy',
    question: 'Does a fest other than PHASESHIFT or UTSAV get its own 20, or share one?',
    defaultValue: 'shared_other',
    alternatives: ['own_group'],
    confidence: 'ASSUMED',
    rationale:
      'The handout names only the two flagship fests and says "20 per fest". Giving every named ' +
      'third-party fest its own 20 would make the cap trivially escapable by renaming an event.',
    citation: `${HANDOUT}, Table 3 caption`,
  },
  {
    key: 'Q14 · sectionCapMode.outreach_teaching',
    question: 'Do the three outreach rules share one 20, or hold 20 each?',
    defaultValue: 'section_wide',
    alternatives: ['per_row'],
    confidence: 'ASSUMED',
    rationale:
      'Each narrative item prints its own "maximum 20". Sharing is the conservative reading, and it ' +
      'is also what makes the NGO ceiling 20 rather than 60 — the finding this project exists to surface. ' +
      'Switching to per_row raises the NGO ceiling to 40 and makes default_college feasible; that is ' +
      'exactly the sensitivity worth showing a viva.',
    citation: `${HANDOUT}, narrative items 3–5`,
  },
  {
    key: 'Q15 · sectionCapMode.leadership_service',
    question: 'Is leadership_service one shared 20, or per-rule maxima?',
    defaultValue: 'section_wide',
    alternatives: ['per_row'],
    confidence: 'ASSUMED',
    rationale:
      'These rules are narrative items with individual maxima and no stated section. Grouping them ' +
      'is an inference made when the 11-category partition was drawn.',
    citation: `${HANDOUT}, narrative items 8, 10, 11, 12`,
  },
  {
    key: 'Q16 · outreachRateBasis',
    question: 'The outreach rules print a maximum of 20 but no per-day rate. What does one claim earn?',
    defaultValue: 'max_on_completion',
    alternatives: ['per_day_unspecified'],
    confidence: 'ASSUMED',
    rationale:
      'ADDED beyond the build spec’s question list. Items 3 and 4 say points are "based on the number ' +
      'of days taught and days of preparation" and then give only a ceiling. No rate is derivable, so a ' +
      'completed engagement claims the printed maximum and the lifetime cap group stops it repeating. ' +
      'The alternative is listed to record that the rate is genuinely absent, not to offer a computable option.',
    citation: `${HANDOUT}, narrative items 3 and 4`,
  },
  {
    key: '— · tierMode',
    question: 'Are tiers additive or highest-applicable?',
    defaultValue: 'highest_applicable',
    alternatives: ['additive'],
    confidence: 'INFERRED',
    rationale:
      'A paper that is submitted and then published should be worth 20, not 30. Every tiered rule in ' +
      'the handout describes progressive states of one achievement.',
    citation: `${HANDOUT}, Tables 4 and 7 and narrative items 5 and 7`,
  },
  {
    key: '— · festCapMode',
    question: 'Is the 20-point fest cap per fest or shared across fests?',
    defaultValue: 'per_fest',
    alternatives: ['shared'],
    confidence: 'EXPLICIT',
    rationale:
      'The handout states "maximum points for these categories are 20 per fest" in as many words, so ' +
      'PHASESHIFT and UTSAV together can yield 40. This is why `fests` carries no category-level cap.',
    citation: `${HANDOUT}, Table 3 caption`,
  },
  {
    key: '— · evidenceCompleteness',
    question: 'Which evidence artefacts block a claim, and which only warn?',
    defaultValue: 'certificate and report required; geo-tagged photo warns',
    alternatives: ['geo-tagged photo also required'],
    confidence: 'ASSUMED',
    rationale:
      'The handout requires all three. Hard-blocking on a geo-tagged photo would make historical ' +
      'claims unloggable, so it warns instead. The requirement is stated on /rulebook either way.',
    citation: `${HANDOUT}, evidence requirements paragraph`,
  },
  {
    key: '— · yearlyFloorBasis',
    question: 'Is the 30-per-year floor measured before or after caps?',
    defaultValue: 'earned_before_caps',
    alternatives: ['awarded_after_caps'],
    confidence: 'INFERRED',
    rationale:
      'Awards come out of a flow network whose allocation redistributes when claims are added, so an ' +
      'existing line can legitimately drop from 20 to 6 while the total rises. Post-cap per-year sums ' +
      'are therefore not monotone, and a year could flip from met to short because of an unrelated claim ' +
      'in a different year. The floor is about activity in the year, not cap arithmetic.',
    citation: `${HANDOUT}, rule 14`,
  },
  {
    key: '— · 11-category partition',
    question: 'What categories exist?',
    defaultValue: '11 categories',
    alternatives: ['the 7 the handout tabulates, dropping the narrative rules'],
    confidence: 'INFERRED',
    rationale:
      'The handout names 7 table categories and assigns its narrative rules to no category at all. ' +
      'The last four categories exist so those rules are not silently dropped. The partition is ours.',
    citation: `${HANDOUT}, Tables 1–7 versus narrative items 3–15`,
  },
];

export function withConfig(overrides: Partial<ScoringConfig>): ScoringConfig {
  return { ...DEFAULT_SCORING_CONFIG, ...overrides };
}

export const configHash = (config: ScoringConfig): string => hashValue(config);

/** Synthetic per-rule supply used only by computeFeasibility. Larger than any cap, small enough to add safely. */
export const FEASIBILITY_SUPPLY_CP: CentiPoints = points(500);
