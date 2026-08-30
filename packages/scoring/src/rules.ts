import { points, cp } from './centipoints.js';
import type { Category, Rule } from './types.js';

/**
 * Bump on ANY change to a value below. The audit output is hashed against it, so a
 * silently-edited rate card cannot masquerade as the one a past score was computed under.
 */
export const CATALOG_VERSION = 'bmsce-aicte-handout-2026-08-30.1';

/** Substituted per claim with the fest that claim names. See evaluate.ts. */
export const FEST_CAP_GROUP_TOKEN = 'fest:$FEST';

const HANDOUT = 'BMSCE Office of the Dean, Student Affairs — AICTE Activity Points handout (5pp)';

export const CATEGORIES: readonly Category[] = [
  { code: 'nss_social', label: 'NSS and Other Club Activities', citation: `${HANDOUT}, Table 1` },
  { code: 'professional_bodies', label: 'Professional Body Activities & Coordination', citation: `${HANDOUT}, Table 2` },
  { code: 'fests', label: 'Technical and Cultural Fests at the College Level', citation: `${HANDOUT}, Table 3` },
  { code: 'publications', label: 'Publications and Patents', citation: `${HANDOUT}, Table 4` },
  { code: 'qualifying_exams', label: 'Qualifying Exams', citation: `${HANDOUT}, Table 5` },
  { code: 'health_fitness', label: 'Health Related Activities', citation: `${HANDOUT}, Table 6` },
  { code: 'value_added_courses', label: 'Value Added Courses', citation: `${HANDOUT}, Table 7` },
  { code: 'outreach_teaching', label: 'Teaching and NGO Outreach', citation: `${HANDOUT}, narrative items 3–5` },
  { code: 'leadership_service', label: 'Leadership and Student Service Roles', citation: `${HANDOUT}, narrative items 8, 10, 11, 12` },
  { code: 'innovation_projects', label: 'Projects Beyond Curriculum', citation: `${HANDOUT}, narrative item 7` },
  { code: 'sponsorship', label: 'Sponsorship Raised for Events', citation: `${HANDOUT}, narrative item 15` },
];

/**
 * The four categories after `value_added_courses` do not exist in the handout. They house
 * narrative rules that carry a point value but sit in no table, and would be silently
 * dropped by a table-only transcription. The partition is an INFERENCE — said so on /rulebook.
 */
export const INFERRED_CATEGORIES = new Set([
  'outreach_teaching',
  'leadership_service',
  'innovation_projects',
  'sponsorship',
]);

export const RULES: readonly Rule[] = [
  // ---------------------------------------------------------------- nss_social
  {
    id: 'NSS.BLOOD_DONATION',
    label: 'Blood donation',
    category: 'nss_social',
    capGroups: [],
    aggregation: {
      kind: 'count_tiered',
      tiers: [
        { minCount: 1, awardCp: points(10) },
        { minCount: 2, awardCp: points(20) },
      ],
    },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 1 — "Once in a semester: 10 / More than once a year: 20"`,
    ambiguityRefs: ['Q3'],
    confidence: 'EXPLICIT',
    notes:
      'Count-tiered, NOT 10 per donation. Three donations in a year award 20, not 30. The handout ' +
      'expresses this per semester; the engine aggregates per academic year because the two readings coincide.',
  },
  {
    id: 'NSS.BOOK_DRIVE',
    label: 'Book collection drive — coordinator',
    category: 'nss_social',
    capGroups: [],
    aggregation: {
      kind: 'count_tiered',
      tiers: [
        { minCount: 1, awardCp: points(5) },
        { minCount: 4, awardCp: points(20) },
      ],
    },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 1 — "Coordinator: 5 / Coordinator of four or more per year: 20"`,
    ambiguityRefs: ['Q3', 'Q7'],
    confidence: 'EXPLICIT',
    notes:
      'Source axis is a WEAK inference. NSS is the National Service Scheme and a book collection ' +
      'drive is routinely run with an NGO partner, so college is far from certain here.',
  },
  {
    id: 'NSS.INDEC',
    label: 'INDEC (Industrial Engineering Club) activity',
    category: 'nss_social',
    capGroups: [],
    aggregation: { kind: 'once_per_year', awardCp: points(20) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 1 — "Once in a year: 20"`,
    ambiguityRefs: ['Q3', 'Q7'],
    confidence: 'EXPLICIT',
  },

  // -------------------------------------------------------- professional_bodies
  {
    id: 'PROF.CHAIR_SEC_TREAS',
    label: 'Professional body — Chairman / Secretary / Treasurer',
    category: 'professional_bodies',
    capGroups: [],
    aggregation: { kind: 'flat', awardCp: points(20) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 2`,
    ambiguityRefs: ['Q7'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'PROF.JOINT_SEC_VICE_CHAIR',
    label: 'Professional body — Joint Secretary / Vice Chairman',
    category: 'professional_bodies',
    capGroups: [],
    aggregation: { kind: 'flat', awardCp: points(20) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 2 — prints 20, identical to the tier above it`,
    ambiguityRefs: ['Q4', 'Q7'],
    confidence: 'EXPLICIT',
    notes:
      'SUSPECT but seeded as printed. Reads 20, the same as Chairman, with EC Member at 10 below; ' +
      'a 20/15/10 gradient is the plausible intent. Deviating would be editing the source, so the ' +
      'deviation lives in SCORING_CONFIG.jointSecretaryAward instead.',
  },
  {
    id: 'PROF.EC_MEMBER',
    label: 'Professional body — Executive Committee member',
    category: 'professional_bodies',
    capGroups: [],
    aggregation: { kind: 'flat', awardCp: points(10) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 2`,
    ambiguityRefs: ['Q7'],
    confidence: 'EXPLICIT',
  },

  // -------------------------------------------------------------------- fests
  {
    id: 'FEST.CORE_COMMITTEE',
    label: 'Fest — core committee',
    category: 'fests',
    capGroups: [FEST_CAP_GROUP_TOKEN],
    aggregation: { kind: 'flat', awardCp: points(20) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 3 — same values for PHASESHIFT and UTSAV`,
    ambiguityRefs: ['Q7', 'Q12'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'FEST.SENIOR_COORDINATOR',
    label: 'Fest — senior coordinator',
    category: 'fests',
    capGroups: [FEST_CAP_GROUP_TOKEN],
    aggregation: { kind: 'flat', awardCp: points(18) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 3`,
    ambiguityRefs: ['Q7', 'Q12'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'FEST.JUNIOR_EVENT_COORDINATOR',
    label: 'Fest — junior / event coordinator',
    category: 'fests',
    capGroups: [FEST_CAP_GROUP_TOKEN],
    aggregation: { kind: 'flat', awardCp: points(14) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 3`,
    ambiguityRefs: ['Q7', 'Q12'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'FEST.VOLUNTEER',
    label: 'Fest — volunteer / event volunteer',
    category: 'fests',
    capGroups: [FEST_CAP_GROUP_TOKEN],
    aggregation: { kind: 'flat', awardCp: points(10) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 3`,
    ambiguityRefs: ['Q7', 'Q12'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'FEST.CLUB_COORDINATOR',
    label: 'Fest — club coordinator',
    category: 'fests',
    capGroups: [FEST_CAP_GROUP_TOKEN],
    aggregation: { kind: 'flat', awardCp: points(18) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 3`,
    ambiguityRefs: ['Q7', 'Q12'],
    confidence: 'EXPLICIT',
    notes:
      'Distinct from LEAD.CLUB_COORDINATOR despite the near-identical name. This one requires a ' +
      'registry fest name on the claim; that one requires an organised-event count of 10 or more ' +
      'and the ABSENCE of a registry fest name. Disambiguated deterministically in evaluate.ts.',
  },

  // ------------------------------------------------------------- publications
  {
    id: 'PUB.WOS_SCOPUS_JOURNAL',
    label: 'WOS / Scopus journal paper',
    category: 'publications',
    capGroups: [],
    aggregation: {
      kind: 'value_tiered',
      tiers: [
        { tier: 'submitted', awardCp: points(10) },
        { tier: 'published', awardCp: points(20) },
      ],
    },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 4`,
    ambiguityRefs: ['Q7'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'PUB.SCOPUS_CONFERENCE',
    label: 'Scopus conference paper',
    category: 'publications',
    capGroups: [],
    aggregation: {
      kind: 'value_tiered',
      tiers: [
        { tier: 'submitted', awardCp: points(10) },
        { tier: 'published', awardCp: points(15) },
      ],
    },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 4`,
    ambiguityRefs: ['Q7'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'PUB.OTHER_PUBLISHED',
    label: 'Other journal / conference paper (published)',
    category: 'publications',
    capGroups: [],
    aggregation: { kind: 'flat', awardCp: points(5) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 4`,
    ambiguityRefs: ['Q7'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'PUB.PROJECT_TO_PAPER',
    label: 'Project converted to a paper',
    category: 'publications',
    capGroups: [],
    aggregation: { kind: 'flat', awardCp: points(20) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 4`,
    ambiguityRefs: ['Q7'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'PUB.PATENT',
    label: 'Patent',
    category: 'publications',
    capGroups: [],
    aggregation: {
      kind: 'value_tiered',
      tiers: [
        { tier: 'filed', awardCp: points(10) },
        { tier: 'granted', awardCp: points(20) },
      ],
    },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 4 — "same applies to Patent"`,
    ambiguityRefs: ['Q7'],
    confidence: 'EXPLICIT',
  },

  // ---------------------------------------------------------- qualifying_exams
  {
    id: 'EXAM.APPEARED',
    label: 'Qualifying exam — appeared',
    category: 'qualifying_exams',
    capGroups: [],
    aggregation: { kind: 'flat', awardCp: points(5) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 5`,
    ambiguityRefs: ['Q7'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'EXAM.QUALIFIED',
    label: 'Qualified in GATE / CAT / GRE etc.',
    category: 'qualifying_exams',
    capGroups: [],
    aggregation: { kind: 'flat', awardCp: points(10) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 5`,
    ambiguityRefs: ['Q7'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'EXAM.GOOD_NATIONAL_RANK',
    label: 'Good national ranking in GATE / CAT etc.',
    category: 'qualifying_exams',
    capGroups: [],
    aggregation: { kind: 'flat', awardCp: points(20) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 5`,
    ambiguityRefs: ['Q7'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'EXAM.GOVT_EXAM_CLEARED',
    label: 'Cleared government exam',
    category: 'qualifying_exams',
    capGroups: [],
    aggregation: { kind: 'flat', awardCp: points(20) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 5`,
    ambiguityRefs: ['Q7'],
    confidence: 'EXPLICIT',
  },

  // ------------------------------------------------------------ health_fitness
  {
    id: 'HEALTH.WALKATHON',
    label: 'Walkathon — 10,000+ steps per day via the IMPACT app',
    category: 'health_fitness',
    capGroups: [],
    aggregation: { kind: 'per_unit', perUnitCp: points(2), maxUnits: 10, unitLabel: 'day' },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 6 — "2 points per day; walk for 10 days = 20"`,
    ambiguityRefs: ['Q7'],
    confidence: 'EXPLICIT',
    notes: '12 days awards 20, not 24 — maxUnits binds before the rule maximum does.',
  },

  // ------------------------------------------------------ value_added_courses
  {
    id: 'VAC.COURSE',
    label: 'Value added course',
    category: 'value_added_courses',
    capGroups: [],
    aggregation: {
      kind: 'value_tiered',
      tiers: [
        { tier: 'one_week', awardCp: points(10) },
        { tier: 'two_weeks_or_more', awardCp: points(20) },
      ],
    },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, Table 7`,
    ambiguityRefs: ['Q7'],
    confidence: 'EXPLICIT',
    notes:
      'Duration is parsed in code from a verbatim duration string and mapped to a tier. A model ' +
      'may transcribe the string; it never picks the tier and never computes the points.',
  },

  // ------------------------------------------------------- outreach_teaching
  // The only three rules the handout explicitly ties to NGOs. This is the whole
  // evidentiary basis of the 40-point NGO axis — see feasibility.ts.
  {
    id: 'OUTREACH.GOVT_SCHOOL_TEACHING',
    label: 'Teaching in government schools',
    category: 'outreach_teaching',
    capGroups: ['rule:OUTREACH.GOVT_SCHOOL_TEACHING'],
    aggregation: { kind: 'flat', awardCp: points(20) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: 'ngo', confidence: 'EXPLICIT' },
    citation: `${HANDOUT}, narrative item 3 — "maximum 20 points", basis: days taught plus preparation`,
    ambiguityRefs: ['Q14', 'Q16'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'OUTREACH.FREE_VIDYA_ONLINE',
    label: 'Online teaching — Free Vidya Coaching and other NGOs',
    category: 'outreach_teaching',
    capGroups: ['rule:OUTREACH.FREE_VIDYA_ONLINE'],
    aggregation: { kind: 'flat', awardCp: points(20) },
    ruleMaxCp: points(20),
    sourceAssignment: { source: 'ngo', confidence: 'EXPLICIT' },
    citation: `${HANDOUT}, narrative item 4 — "maximum 20 points"; the college holds an MoU`,
    ambiguityRefs: ['Q14', 'Q16'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'OUTREACH.NGO_NATIONAL_EVENT',
    label: 'National event run by an NGO (e.g. All India Essay Writing)',
    category: 'outreach_teaching',
    capGroups: ['rule:OUTREACH.NGO_NATIONAL_EVENT'],
    aggregation: {
      kind: 'value_tiered',
      tiers: [
        { tier: 'participation', awardCp: points(10) },
        { tier: 'winner', awardCp: points(20) },
      ],
    },
    ruleMaxCp: points(20),
    sourceAssignment: { source: 'ngo', confidence: 'EXPLICIT' },
    citation: `${HANDOUT}, narrative item 5 — participation 10, winner 20, maximum 20`,
    ambiguityRefs: ['Q14'],
    confidence: 'EXPLICIT',
  },

  // ------------------------------------------------------- leadership_service
  {
    id: 'LEAD.CLUB_COORDINATOR',
    label: 'Club coordinator (10+ events organised)',
    category: 'leadership_service',
    capGroups: [],
    aggregation: {
      kind: 'value_tiered',
      tiers: [
        { tier: 'main_coordinator', awardCp: points(20) },
        { tier: 'co_coordinator', awardCp: points(10) },
      ],
    },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, narrative item 8 — "organises at least 10 events"`,
    ambiguityRefs: ['Q7', 'Q15'],
    confidence: 'EXPLICIT',
  },
  {
    id: 'LEAD.CLASS_REP',
    label: 'Class Representative',
    category: 'leadership_service',
    capGroups: ['rule:LEAD.CLASS_REP'],
    aggregation: { kind: 'once_per_year', awardCp: points(5) },
    ruleMaxCp: points(5),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, narrative item 10 — "5 points per year", maximum 20`,
    ambiguityRefs: ['Q7', 'Q15'],
    confidence: 'EXPLICIT',
    notes:
      'ruleMaxCp is the PER-YEAR 5. The printed lifetime maximum of 20 lives in the ' +
      'rule:LEAD.CLASS_REP cap group, because units are keyed per academic year and a per-unit ' +
      'clamp therefore cannot bind across years.',
  },
  {
    id: 'LEAD.DPC',
    label: 'Department Placement Coordinator',
    category: 'leadership_service',
    capGroups: [],
    aggregation: { kind: 'no_value_in_source', configRef: 'CONFIG.dpc' },
    ruleMaxCp: null,
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, narrative item 11 — a full paragraph of duties and NO point value`,
    ambiguityRefs: ['Q1'],
    confidence: 'MISSING',
    notes:
      'STOP-AND-ASK item Q1, asked and answered on 2026-08-30: the value is not known. Awards 0 cp ' +
      'and carries an AWAITING_OFFICIAL_VALUE warning. Do not invent a number here — put it in ' +
      'SCORING_CONFIG.dpc if the Dean’s office ever supplies one.',
  },
  {
    id: 'LEAD.DEPT_SEMINAR',
    label: 'Organising a department-level seminar or webinar',
    category: 'leadership_service',
    capGroups: ['dept_seminar'],
    aggregation: { kind: 'flat', awardCp: points(5) },
    ruleMaxCp: points(5),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, narrative item 12 — maximum 5`,
    ambiguityRefs: ['Q7', 'Q15'],
    confidence: 'EXPLICIT',
    notes:
      'The only ceiling in the document below 20, and it nests INSIDE the 20-point ' +
      'leadership_service category cap. Tighter, where the fests exception is looser.',
  },

  // ------------------------------------------------------ innovation_projects
  {
    id: 'PROJ.BEYOND_CURRICULUM',
    label: 'Project beyond the curriculum addressing a societal issue',
    category: 'innovation_projects',
    capGroups: [],
    aggregation: {
      kind: 'value_tiered',
      tiers: [
        { tier: 'base', awardCp: points(10) },
        { tier: 'national_competition', awardCp: points(20) },
        { tier: 'winner', awardCp: points(20) },
      ],
    },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, narrative item 7 — "20 points ... in a national level competition (20 points for a winner)"`,
    ambiguityRefs: ['Q5', 'Q7'],
    confidence: 'EXPLICIT',
    notes:
      'SUSPECT but seeded as printed: winning is worth nothing over entering. The deviation, if ' +
      'ever wanted, belongs in SCORING_CONFIG.projectWinnerAward — not in this file.',
  },

  // -------------------------------------------------------------- sponsorship
  {
    id: 'SPONSOR.RAISED',
    label: 'Sponsorship raised for college events',
    category: 'sponsorship',
    capGroups: ['rule:SPONSOR.RAISED'],
    aggregation: { kind: 'rate', divisor: 100, unitLabel: 'INR' },
    ruleMaxCp: points(20),
    sourceAssignment: { source: null, confidence: 'INFERRED' },
    citation: `${HANDOUT}, narrative item 15 — "INR 25,000 = 2.5 points", maximum 20`,
    ambiguityRefs: ['Q7'],
    confidence: 'EXPLICIT',
    notes:
      'INR 25,000 = 2.5 points is exactly 1 cp per INR 100. Remainders below INR 100 floor: ' +
      'INR 25,050 awards 250 cp, never 251. INR 200,000 reaches the printed maximum.',
  },
];

export const RULES_BY_ID: ReadonlyMap<string, Rule> = new Map(RULES.map((r) => [r.id, r]));

export function requireRule(id: string): Rule {
  const rule = RULES_BY_ID.get(id);
  if (!rule) throw new Error(`Unknown rule id: ${id}`);
  return rule;
}

/** Fest registry. A fest not named here shares fest:OTHER under Q12's default. */
export const FEST_REGISTRY = ['PHASESHIFT', 'UTSAV'] as const;
export const OTHER_FEST_KEY = 'OTHER';

export const POINTS_PER_UNIT_SANITY = cp(1);

/**
 * Rule-scoped LIFETIME cap groups. Mandatory, and easy to miss: scorable units are keyed
 * (student, rule, academicYear), so a per-unit `ruleMaxCp` cannot bind across years. Without
 * these, a student logging Class Rep in four years would collect 4 x 5 = 20 only by accident,
 * and 4 x 20 = 80 for an outreach rule printed as "maximum 20".
 */
export const CAP_GROUP_LIMITS: ReadonlyMap<string, ReturnType<typeof points>> = new Map([
  ['dept_seminar', points(5)],
  ['rule:OUTREACH.GOVT_SCHOOL_TEACHING', points(20)],
  ['rule:OUTREACH.FREE_VIDYA_ONLINE', points(20)],
  ['rule:OUTREACH.NGO_NATIONAL_EVENT', points(20)],
  ['rule:LEAD.CLASS_REP', points(20)],
  ['rule:SPONSOR.RAISED', points(20)],
]);

/** Printed global numbers. These live in the catalog, never inline in the scorer. */
export const CATEGORY_CAP_CP = points(20);
export const FEST_CAP_CP = points(20);
export const COLLEGE_SOURCE_CAP_CP = points(60);
export const NGO_SOURCE_CAP_CP = points(40);
export const YEARLY_FLOOR_CP = points(30);

/**
 * Provisioning values for student_profile.required_cp. Read once when a profile is created;
 * the scorer receives requiredCp as a per-student input and never consults this.
 */
export const REQUIRED_CP_BY_ENTRY_TYPE = {
  regular: points(100),
  lateral: points(75),
} as const;

export const GLOBAL_CITATION = `${HANDOUT}, rules 13 and 14 and the header of the rate card`;
