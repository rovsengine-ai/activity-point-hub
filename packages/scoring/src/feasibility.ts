import { ZERO_CP, formatCp } from './centipoints.js';
import type { CentiPoints } from './centipoints.js';
import { buildCapTable, resolveCapGroups } from './caps.js';
import { FEASIBILITY_SUPPLY_CP } from './config.js';
import type { ScoringConfig } from './config.js';
import { resolveSource } from './evaluate.js';
import { allocate } from './network.js';
import { FEST_REGISTRY, OTHER_FEST_KEY, RULES } from './rules.js';
import type { FeasibilityResult, ScorableUnit, SourceAxis } from './types.js';

/**
 * THE FEASIBILITY FINDING — the single most important thing this engine reports.
 *
 * Rule 13 mandates 60 college / 40 NGO but never maps activities to either side. Only three
 * rules are explicitly NGO, and under Q14 all three share one 20-point category cap. So if
 * every unmapped rule is treated as `college`, the maximum attainable NGO total is 20, not 40,
 * the overall ceiling is 60 + 20 = 80, and a regular-entry student can NEVER reach 100. The
 * 40-point NGO cap is permanently slack — dead code in the source document.
 *
 * This is a property of the handout, not a bug to patch and not a fact about any student.
 * Never "fix" it by changing a number.
 *
 * Implemented by running the real flow network over synthetic units that each supply far more
 * than any cap could pass, so the max flow IS the ceiling the cap structure permits.
 */
export function computeFeasibility(config: ScoringConfig, requiredCp: CentiPoints): FeasibilityResult {
  const table = buildCapTable(config);
  const units: ScorableUnit[] = [];

  for (const rule of RULES) {
    if (rule.aggregation.kind === 'no_value_in_source' && config.dpcAwardCp === null) continue;
    const { source, provenance } = resolveSource(rule, config, undefined);
    // A fest rule can be claimed once per fest, so its ceiling spans every fest bucket.
    const buckets =
      rule.category === 'fests' ? [...FEST_REGISTRY, OTHER_FEST_KEY] : [undefined];
    for (const bucket of buckets) {
      units.push({
        key: `feasibility|${rule.id}|${bucket ?? ''}`,
        ruleId: rule.id,
        category: rule.category,
        academicYear: 0,
        source,
        sourceProvenance: provenance,
        capGroups: resolveCapGroups(rule, config, bucket),
        claimIds: [],
        earnedBeforeCapsCp: FEASIBILITY_SUPPLY_CP,
        rawEarnedCp: FEASIBILITY_SUPPLY_CP,
        notes: [],
      });
    }
  }

  const allocation = allocate(units, table);
  const perSourceCeilingCp: Record<SourceAxis, CentiPoints> = {
    college: allocation.sourceAwardedCp.college,
    ngo: allocation.sourceAwardedCp.ngo,
    neutral: allocation.sourceAwardedCp.neutral,
  };
  const maxAttainableCp = allocation.totalCp;
  const reachable = maxAttainableCp >= requiredCp;

  const explanation = reachable
    ? `Under this policy the cap structure permits at most ${formatCp(maxAttainableCp)} points ` +
      `(college ${formatCp(perSourceCeilingCp.college)}, NGO ${formatCp(perSourceCeilingCp.ngo)}, ` +
      `unmapped ${formatCp(perSourceCeilingCp.neutral)}), which meets the requirement of ` +
      `${formatCp(requiredCp)}.`
    : `Under this mapping the NGO ceiling is ${formatCp(perSourceCeilingCp.ngo)} and the college ` +
      `ceiling is ${formatCp(perSourceCeilingCp.college)}, so the maximum attainable total is ` +
      `${formatCp(maxAttainableCp)} and the ${formatCp(requiredCp)}-point requirement cannot be met. ` +
      `That is evidence the handout's source split is incomplete, not a fact about the student: ` +
      `rule 13 sets a 40-point NGO allowance but names only three NGO activities, and they share ` +
      `one 20-point category cap.`;

  return { maxAttainableCp, requiredCp, reachable, perSourceCeilingCp, explanation };
}

export const ZERO_FEASIBILITY_CP = ZERO_CP;
