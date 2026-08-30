import { ZERO_CP, addCp, cp, clampCp, points, rateCp } from './centipoints.js';
import type { CentiPoints } from './centipoints.js';
import { resolveCapGroups } from './caps.js';
import type { ScoringConfig } from './config.js';
import { FEST_REGISTRY, OTHER_FEST_KEY, RULES_BY_ID, requireRule } from './rules.js';
import type {
  Claim,
  Rule,
  RuleId,
  ScorableUnit,
  SourceAxis,
  SourceProvenance,
} from './types.js';
import { SCORABLE_STATUSES } from './types.js';

/**
 * Resolves a unit's source axis in three steps, and reports WHICH step decided — those are
 * the three badges on /rulebook. Step 2 is config, never a constant in rules.ts: the
 * inferred-college assignments are genuinely weak and must be visible as inferences.
 */
export function resolveSource(
  rule: Rule,
  config: ScoringConfig,
  declared: SourceAxis | undefined,
): { source: SourceAxis; provenance: SourceProvenance } {
  if (rule.sourceAssignment.source !== null && rule.sourceAssignment.confidence === 'EXPLICIT') {
    return { source: rule.sourceAssignment.source, provenance: 'explicit' };
  }
  const override = config.sourceOverrides[rule.id];
  if (override !== undefined) return { source: override, provenance: 'inferred' };

  switch (config.unmappedPolicy) {
    case 'default_college':
      return { source: 'college', provenance: 'unmapped' };
    case 'student_declared':
      return { source: declared ?? 'neutral', provenance: 'unmapped' };
    case 'default_neutral':
    default:
      return { source: 'neutral', provenance: 'unmapped' };
  }
}

const namesRegistryFest = (eventName: string | undefined): boolean =>
  FEST_REGISTRY.some((fest) => (eventName ?? '').toUpperCase().includes(fest));

/**
 * FEST.CLUB_COORDINATOR (18) and LEAD.CLUB_COORDINATOR (20/10) are two different rules with
 * near-identical names. Disambiguated deterministically, never by a model: LEAD requires an
 * organised-event count of 10 or more AND the absence of a registry fest name.
 */
export function resolveClubCoordinatorRule(claim: Pick<Claim, 'eventCount' | 'eventName' | 'festKey'>): RuleId {
  if (namesRegistryFest(claim.eventName) || claim.festKey !== undefined) return 'FEST.CLUB_COORDINATOR';
  return (claim.eventCount ?? 0) >= 10 ? 'LEAD.CLUB_COORDINATOR' : 'FEST.CLUB_COORDINATOR';
}

/** Fest bucket for a claim, so that per-fest cap groups can bind on separate units. */
function festBucket(claim: Claim, config: ScoringConfig): string | undefined {
  const named = (claim.festKey ?? '').toUpperCase();
  if (named === '') return OTHER_FEST_KEY;
  if (FEST_REGISTRY.some((f) => f === named)) return named;
  return config.thirdFestPolicy === 'own_group' ? named : OTHER_FEST_KEY;
}

function tierAward(rule: Rule, claims: readonly Claim[], config: ScoringConfig): CentiPoints {
  if (rule.aggregation.kind !== 'value_tiered') return ZERO_CP;
  const byName = new Map(rule.aggregation.tiers.map((t) => [t.tier, t.awardCp]));
  const awards: CentiPoints[] = [];
  for (const claim of claims) {
    const award = claim.tier === undefined ? undefined : byName.get(claim.tier);
    if (award !== undefined) awards.push(award);
  }
  if (awards.length === 0) return ZERO_CP;
  return config.tierMode === 'additive'
    ? addCp(...awards)
    : cp(Math.max(...awards));
}

/** Does this claim satisfy the rule's stated precondition? Deterministic, no model involved. */
function qualifies(rule: Rule, claim: Claim): boolean {
  if (rule.id === 'LEAD.CLUB_COORDINATOR') {
    return (claim.eventCount ?? 0) >= 10 && !namesRegistryFest(claim.eventName);
  }
  return true;
}

function rawEarned(
  rule: Rule,
  claims: readonly Claim[],
  config: ScoringConfig,
  notes: string[],
): CentiPoints {
  const agg = rule.aggregation;
  switch (agg.kind) {
    case 'flat':
      return addCp(...claims.map(() => agg.awardCp));
    case 'once_per_year':
      return claims.length > 0 ? agg.awardCp : ZERO_CP;
    case 'count_tiered': {
      const count = claims.reduce((total, c) => total + Math.max(1, Math.trunc(c.units ?? 1)), 0);
      let award = ZERO_CP;
      for (const tier of agg.tiers) if (count >= tier.minCount) award = tier.awardCp;
      return award;
    }
    case 'value_tiered':
      return tierAward(rule, claims, config);
    case 'per_unit': {
      const total = claims.reduce((sum, c) => sum + Math.max(0, Math.trunc(c.units ?? 0)), 0);
      const counted = Math.min(total, agg.maxUnits);
      if (total > agg.maxUnits) {
        notes.push(
          `${total} ${agg.unitLabel}s logged; ${agg.maxUnits} counted — maxUnits binds before the rule maximum.`,
        );
      }
      return cp(agg.perUnitCp * counted);
    }
    case 'rate': {
      const total = claims.reduce((sum, c) => sum + Math.max(0, c.amount ?? 0), 0);
      const earned = rateCp(total, agg.divisor);
      const remainder = total % agg.divisor;
      if (remainder > 0) {
        notes.push(
          `${agg.unitLabel} ${remainder} below the ${agg.unitLabel} ${agg.divisor} step is floored, not rounded up.`,
        );
      }
      return earned;
    }
    case 'no_value_in_source': {
      if (config.dpcAwardCp === null) {
        notes.push(
          `The handout states no point value for this role (${agg.configRef}). Awarding 0 until an ` +
            `official value is supplied — no number has been invented.`,
        );
        return ZERO_CP;
      }
      return config.dpcAwardCp;
    }
    default:
      return ZERO_CP;
  }
}

export interface EvaluateInput {
  readonly studentId: string;
  readonly claims: readonly Claim[];
  readonly config: ScoringConfig;
}

/**
 * Claims -> scorable units. Units are keyed (studentId, ruleId, academicYear, discriminator).
 *
 * The discriminator is a REFINEMENT of the build spec's three-part key and is load-bearing:
 * without it, a PHASESHIFT claim and a UTSAV claim for the same role in the same year would
 * merge into one unit and the per-fest cap groups could never bind separately.
 */
export function evaluate(input: EvaluateInput): ScorableUnit[] {
  const { studentId, claims, config } = input;
  const buckets = new Map<string, { rule: Rule; discriminator: string; claims: Claim[] }>();

  for (const claim of claims) {
    if (!SCORABLE_STATUSES.includes(claim.status)) continue;
    const rule = RULES_BY_ID.get(claim.ruleId);
    if (rule === undefined) throw new Error(`Claim ${claim.id} references unknown rule ${claim.ruleId}`);
    const discriminator = rule.category === 'fests' ? (festBucket(claim, config) ?? '') : '';
    const key = `${studentId}|${rule.id}|${claim.academicYear}|${discriminator}`;
    const existing = buckets.get(key);
    if (existing === undefined) buckets.set(key, { rule, discriminator, claims: [claim] });
    else existing.claims.push(claim);
  }

  const units: ScorableUnit[] = [];
  for (const [key, bucket] of buckets) {
    const notes: string[] = [];
    const qualifying = bucket.claims.filter((c) => qualifies(bucket.rule, c));
    const rejected = bucket.claims.length - qualifying.length;
    if (rejected > 0) {
      notes.push(
        `${rejected} claim(s) did not meet this rule's stated precondition and were not counted.`,
      );
    }
    const claimIds = [...bucket.claims].map((c) => c.id).sort();
    const raw = rawEarned(bucket.rule, qualifying, config, notes);
    const earned = bucket.rule.ruleMaxCp === null ? raw : clampCp(raw, bucket.rule.ruleMaxCp);
    const declared = qualifying.find((c) => c.declaredSource !== undefined)?.declaredSource;
    const { source, provenance } = resolveSource(bucket.rule, config, declared);
    const festKey = bucket.discriminator === '' ? undefined : bucket.discriminator;
    const academicYear = qualifying[0]?.academicYear ?? bucket.claims[0]?.academicYear ?? 0;

    units.push({
      key,
      ruleId: bucket.rule.id,
      category: bucket.rule.category,
      academicYear,
      source,
      sourceProvenance: provenance,
      capGroups: resolveCapGroups(bucket.rule, config, festKey),
      claimIds,
      earnedBeforeCapsCp: earned,
      rawEarnedCp: raw,
      notes,
    });
  }

  units.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return units;
}

/** Sanity export so callers can spot a rule id typo without importing the whole catalog. */
export const ruleExists = (id: string): boolean => RULES_BY_ID.has(id);
export { requireRule, points };
