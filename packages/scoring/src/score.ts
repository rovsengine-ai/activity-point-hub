import { ZERO_CP, cp, formatCp, subCp } from './centipoints.js';
import type { CentiPoints } from './centipoints.js';
import { buildCapTable, capGroupLimit } from './caps.js';
import { DEFAULT_SCORING_CONFIG, configHash } from './config.js';
import type { ScoringConfig } from './config.js';
import { evaluate } from './evaluate.js';
import { computeFeasibility } from './feasibility.js';
import { hashValue } from './hash.js';
import { allocate } from './network.js';
import { CATALOG_VERSION } from './rules.js';
import type {
  AxisTotal,
  Claim,
  ForfeitEntry,
  ForfeitReasonCode,
  ScoreResult,
  ScoringWarning,
  Student,
  UnitAward,
  YearStatus,
} from './types.js';

export interface ScoreInput {
  readonly student: Student;
  readonly claims: readonly Claim[];
  readonly config?: ScoringConfig;
}

/**
 * CONSTRAINT 1(4) — score() is a PURE function and may be called freely: by the scorecard, by
 * the unmappedPolicy toggle, by whatIf(), by sensitivity analysis. It touches no database, no
 * clock and no network. Only commitScoringRun() writes, and it is reachable from exactly one
 * code path: claim mutation.
 */
export function score(input: ScoreInput): ScoreResult {
  const config = input.config ?? DEFAULT_SCORING_CONFIG;
  const { requiredCp } = input.student;
  const units = evaluate({ studentId: input.student.id, claims: input.claims, config });
  const table = buildCapTable(config);

  // Four solves. The first is the answer; the other three exist only to attribute forfeiture,
  // by lifting cap families from tightest to broadest and measuring what each release unlocks.
  const base = allocate(units, table);
  const noGroups = allocate(units, table, { liftCapGroups: true });
  const noCategories = allocate(units, table, { liftCapGroups: true, liftCategories: true });
  const noCaps = allocate(units, table, {
    liftCapGroups: true,
    liftCategories: true,
    liftSources: true,
  });

  const awards: UnitAward[] = units.map((unit) => {
    const awarded = base.awardedByUnitKey.get(unit.key) ?? ZERO_CP;
    const ruleMaxForfeit = subCp(unit.rawEarnedCp, unit.earnedBeforeCapsCp);
    const capShortfall = subCp(unit.earnedBeforeCapsCp, awarded);
    const forfeitedCp = cp(ruleMaxForfeit + capShortfall);

    const at = (a: typeof base): number => a.awardedByUnitKey.get(unit.key) ?? 0;
    // Lifting a broader cap can make the optimal allocation redistribute, so a unit's marginal
    // relief is not guaranteed non-negative. Negatives are clamped and the unmatched remainder
    // is attributed to the outermost binding cap, which keeps the entries summing exactly.
    const groupDelta = Math.max(0, at(noGroups) - at(base));
    const categoryDelta = Math.max(0, at(noCategories) - at(noGroups));
    const sourceDelta = Math.max(0, at(noCaps) - at(noCategories));

    const saturatedGroups = unit.capGroups.filter((g) => base.saturatedCapGroups.has(g));
    const categorySaturated = base.saturatedCategoryCaps.has(unit.category);
    const sourceSaturated = base.saturatedSourceCaps.has(unit.source);

    const bindingCaps: { reason: ForfeitReasonCode; capKey: string }[] = [];
    if (forfeitedCp > 0) {
      if (ruleMaxForfeit > 0) bindingCaps.push({ reason: 'rule_max', capKey: `rule_max:${unit.ruleId}` });
      for (const group of saturatedGroups) bindingCaps.push({ reason: 'cap_group', capKey: group });
      if (categorySaturated) bindingCaps.push({ reason: 'category_cap', capKey: unit.category });
      if (sourceSaturated) bindingCaps.push({ reason: 'source_cap', capKey: unit.source });
    }

    const entries: ForfeitEntry[] = [];
    if (ruleMaxForfeit > 0) {
      entries.push({ reason: 'rule_max', capKey: `rule_max:${unit.ruleId}`, cp: ruleMaxForfeit });
    }
    if (unit.rawEarnedCp === 0 && unit.notes.some((n) => n.includes('states no point value'))) {
      entries.push({ reason: 'no_value_in_source', capKey: unit.ruleId, cp: ZERO_CP });
    }

    const groupKey = saturatedGroups[0] ?? unit.capGroups[0];
    let assigned = 0;
    if (groupDelta > 0 && groupKey !== undefined) {
      entries.push({ reason: 'cap_group', capKey: groupKey, cp: cp(groupDelta) });
      assigned += groupDelta;
    }
    if (categoryDelta > 0) {
      entries.push({ reason: 'category_cap', capKey: unit.category, cp: cp(categoryDelta) });
      assigned += categoryDelta;
    }
    if (sourceDelta > 0) {
      entries.push({ reason: 'source_cap', capKey: unit.source, cp: cp(sourceDelta) });
      assigned += sourceDelta;
    }

    const residual = capShortfall - assigned;
    if (residual > 0) {
      const fallback: { reason: ForfeitReasonCode; capKey: string } = sourceSaturated
        ? { reason: 'source_cap', capKey: unit.source }
        : categorySaturated
          ? { reason: 'category_cap', capKey: unit.category }
          : groupKey !== undefined
            ? { reason: 'cap_group', capKey: groupKey }
            : { reason: 'category_cap', capKey: unit.category };
      const existing = entries.find(
        (e) => e.reason === fallback.reason && e.capKey === fallback.capKey,
      );
      if (existing === undefined) entries.push({ ...fallback, cp: cp(residual) });
      else entries.splice(entries.indexOf(existing), 1, { ...existing, cp: cp(existing.cp + residual) });
    }

    return { unit, awardedCp: awarded, forfeitedCp, forfeitReason: entries, bindingCaps };
  });

  const awardedCp = cp(awards.reduce<number>((sum, a) => sum + a.awardedCp, 0));
  const earnedBeforeCapsCp = cp(units.reduce<number>((sum, u) => sum + u.earnedBeforeCapsCp, 0));

  const axis = (
    keyOf: (a: UnitAward) => readonly string[],
    limitOf: (key: string) => CentiPoints,
  ): AxisTotal[] => {
    const acc = new Map<string, { awarded: number; earned: number; forfeited: number }>();
    for (const award of awards) {
      for (const key of keyOf(award)) {
        const row = acc.get(key) ?? { awarded: 0, earned: 0, forfeited: 0 };
        row.awarded += award.awardedCp;
        row.earned += award.unit.earnedBeforeCapsCp;
        row.forfeited += award.forfeitedCp;
        acc.set(key, row);
      }
    }
    return [...acc.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .map(([key, row]) => ({
        key,
        awardedCp: cp(row.awarded),
        earnedBeforeCapsCp: cp(row.earned),
        limitCp: limitOf(key),
        forfeitedCp: cp(row.forfeited),
      }));
  };

  const byCategory = axis(
    (a) => [a.unit.category],
    (key) => table.categoryCaps.get(key as never) ?? ZERO_CP,
  );
  const bySource = axis(
    (a) => [a.unit.source],
    (key) => table.sourceCaps[key as keyof typeof table.sourceCaps],
  );
  const byCapGroup = axis(
    (a) => a.unit.capGroups,
    (key) => capGroupLimit(table, key),
  );

  const years = [...new Set(units.map((u) => u.academicYear))].sort((a, b) => a - b);
  const byYear: YearStatus[] = years.map((year) => {
    const inYear = awards.filter((a) => a.unit.academicYear === year);
    const earned = cp(inYear.reduce<number>((s, a) => s + a.unit.earnedBeforeCapsCp, 0));
    const awardedInYear = cp(inYear.reduce<number>((s, a) => s + a.awardedCp, 0));
    const basis = config.yearlyFloorBasis === 'awarded_after_caps' ? awardedInYear : earned;
    return {
      academicYear: year,
      earnedBeforeCapsCp: earned,
      awardedAfterCapsCp: awardedInYear,
      floorCp: table.yearlyFloorCp,
      status: basis >= table.yearlyFloorCp ? 'met' : 'short',
      evaluatedOn: config.yearlyFloorBasis,
    };
  });

  const feasibility = computeFeasibility(config, requiredCp);
  const warnings: ScoringWarning[] = [];
  if (!feasibility.reachable) {
    warnings.push({
      code: 'REQUIREMENT_UNREACHABLE_UNDER_POLICY',
      message: feasibility.explanation,
      detail: {
        maxAttainable: formatCp(feasibility.maxAttainableCp),
        required: formatCp(requiredCp),
        unmappedPolicy: config.unmappedPolicy,
      },
    });
  }
  for (const year of byYear) {
    if (year.status === 'short') {
      warnings.push({
        code: 'YEARLY_FLOOR_SHORT',
        message:
          `${year.academicYear}-${String(year.academicYear + 1).slice(-2)} is below ` +
          `the ${formatCp(year.floorCp)}-point yearly floor (rule 14). This is a separate dimension ` +
          `from the cumulative total and is never summed into it.`,
        detail: { academicYear: year.academicYear, basis: formatCp(cp(year[config.yearlyFloorBasis === 'awarded_after_caps' ? 'awardedAfterCapsCp' : 'earnedBeforeCapsCp'])) },
      });
    }
  }
  for (const award of awards) {
    for (const note of award.unit.notes) {
      if (note.includes('states no point value')) {
        warnings.push({
          code: 'AWAITING_OFFICIAL_VALUE',
          message: `${award.unit.ruleId}: ${note}`,
          detail: { ruleId: award.unit.ruleId },
        });
      }
    }
  }

  const auditHash = hashValue({
    catalogVersion: CATALOG_VERSION,
    configHash: configHash(config),
    requiredCp,
    awardedCp,
    units: awards.map((a) => ({
      key: a.unit.key,
      ruleId: a.unit.ruleId,
      category: a.unit.category,
      source: a.unit.source,
      capGroups: a.unit.capGroups,
      earned: a.unit.earnedBeforeCapsCp,
      raw: a.unit.rawEarnedCp,
      awarded: a.awardedCp,
      forfeited: a.forfeitedCp,
      reasons: a.forfeitReason.map((r) => [r.reason, r.capKey, r.cp]),
    })),
    byYear,
  });

  return {
    catalogVersion: CATALOG_VERSION,
    configHash: configHash(config),
    requiredCp,
    awardedCp,
    earnedBeforeCapsCp,
    units: awards,
    byCategory,
    bySource,
    byCapGroup,
    byYear,
    warnings,
    feasibility,
    auditHash,
  };
}

/** Sensitivity analysis. Pure, like score(): it writes nothing and may be called freely. */
export function whatIf(input: ScoreInput, overrides: Partial<ScoringConfig>): ScoreResult {
  const base = input.config ?? DEFAULT_SCORING_CONFIG;
  return score({ ...input, config: { ...base, ...overrides } });
}
