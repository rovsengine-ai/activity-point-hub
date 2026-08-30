import { UNBOUNDED_CP } from './centipoints.js';
import type { CentiPoints } from './centipoints.js';
import type { ScoringConfig } from './config.js';
import {
  CAP_GROUP_LIMITS,
  CATEGORIES,
  CATEGORY_CAP_CP,
  COLLEGE_SOURCE_CAP_CP,
  FEST_CAP_CP,
  GLOBAL_CITATION,
  NGO_SOURCE_CAP_CP,
  OTHER_FEST_KEY,
  RULES,
  YEARLY_FLOOR_CP,
} from './rules.js';
import type { Cap, CategoryCode, Rule, SourceAxis } from './types.js';

export const SHARED_FEST_GROUP = 'fest:ALL';
export const festGroupKey = (festKey: string): string => `fest:${festKey}`;
export const ruleGroupKey = (ruleId: string): string => `rule:${ruleId}`;

export interface CapTable {
  readonly categoryCaps: ReadonlyMap<CategoryCode, CentiPoints>;
  readonly capGroupCaps: ReadonlyMap<string, CentiPoints>;
  readonly sourceCaps: Readonly<Record<SourceAxis, CentiPoints>>;
  readonly yearlyFloorCp: CentiPoints;
  /** Which category each cap group nests inside. The flow network depends on this being total. */
  readonly capGroupCategory: ReadonlyMap<string, CategoryCode>;
  /** Flat rendering for /rulebook. */
  readonly caps: readonly Cap[];
}

/**
 * The two category exceptions run in OPPOSITE directions and are easy to conflate:
 * `fests` is looser (no category cap at all, two independent 20s underneath it) while
 * `dept_seminar` is tighter (a 5 nested inside leadership_service's 20).
 */
export function buildCapTable(config: ScoringConfig): CapTable {
  const categoryCaps = new Map<CategoryCode, CentiPoints>();
  const capGroupCaps = new Map<string, CentiPoints>();
  const capGroupCategory = new Map<string, CategoryCode>();
  const caps: Cap[] = [];

  for (const category of CATEGORIES) {
    // The fests exception is explicit in the source and is not a config question. per_row is
    // additionally refused for `fests`: a rule:<ID> group would CROSS the fest:<NAME> groups
    // rather than nest inside them, and a non-laminar structure is not expressible as a flow.
    const perRow = category.code !== 'fests' && config.sectionCapMode[category.code] === 'per_row';
    const unbounded = category.code === 'fests' || perRow;
    const limit = unbounded ? UNBOUNDED_CP : CATEGORY_CAP_CP;
    categoryCaps.set(category.code, limit);
    caps.push({
      scope: 'category',
      key: category.code,
      kind: 'max',
      limitCp: limit,
      window: 'lifetime',
      citation:
        category.code === 'fests'
          ? `${category.citation} — "maximum points for these categories are 20 per fest", so no category-level cap`
          : category.citation,
    });

    if (perRow) {
      for (const rule of RULES) {
        if (rule.category !== category.code) continue;
        const key = ruleGroupKey(rule.id);
        if (!capGroupCaps.has(key)) {
          capGroupCaps.set(key, CATEGORY_CAP_CP);
          capGroupCategory.set(key, rule.category);
          caps.push({
            scope: 'cap_group',
            key,
            kind: 'max',
            limitCp: CATEGORY_CAP_CP,
            window: 'lifetime',
            citation: `${rule.citation} — per-row cap, active because sectionCapMode.${category.code} is per_row`,
          });
        }
      }
    }
  }

  // Printed rule maxima and the one sub-20 ceiling in the document.
  for (const [key, limit] of CAP_GROUP_LIMITS) {
    const owner = RULES.find((r) => r.capGroups.includes(key));
    if (!owner) throw new Error(`Cap group ${key} has a limit but no rule claims it`);
    capGroupCaps.set(key, limit);
    capGroupCategory.set(key, owner.category);
    caps.push({
      scope: 'cap_group',
      key,
      kind: 'max',
      limitCp: limit,
      window: 'lifetime',
      citation: owner.citation,
    });
  }

  // Fest cap groups.
  if (config.festCapMode === 'shared') {
    capGroupCaps.set(SHARED_FEST_GROUP, FEST_CAP_CP);
    capGroupCategory.set(SHARED_FEST_GROUP, 'fests');
    caps.push({
      scope: 'cap_group',
      key: SHARED_FEST_GROUP,
      kind: 'max',
      limitCp: FEST_CAP_CP,
      window: 'lifetime',
      citation: 'festCapMode = shared — all fests draw on one 20',
    });
  } else {
    for (const fest of ['PHASESHIFT', 'UTSAV', OTHER_FEST_KEY]) {
      const key = festGroupKey(fest);
      capGroupCaps.set(key, FEST_CAP_CP);
      capGroupCategory.set(key, 'fests');
      caps.push({
        scope: 'cap_group',
        key,
        kind: 'max',
        limitCp: FEST_CAP_CP,
        window: 'lifetime',
        citation: 'Table 3 caption — "maximum points for these categories are 20 per fest"',
      });
    }
  }

  const sourceCaps: Record<SourceAxis, CentiPoints> = {
    college: COLLEGE_SOURCE_CAP_CP,
    ngo: NGO_SOURCE_CAP_CP,
    neutral: config.neutralSourceCapCp,
  };
  caps.push(
    {
      scope: 'source',
      key: 'college',
      kind: 'max',
      limitCp: sourceCaps.college,
      window: 'lifetime',
      citation: GLOBAL_CITATION,
    },
    {
      scope: 'source',
      key: 'ngo',
      kind: 'max',
      limitCp: sourceCaps.ngo,
      window: 'lifetime',
      citation: GLOBAL_CITATION,
    },
    {
      scope: 'source',
      key: 'neutral',
      kind: 'max',
      limitCp: sourceCaps.neutral,
      window: 'lifetime',
      citation: 'No printed ceiling — the unmapped bucket exists because rule 13 gives no mapping',
    },
    {
      scope: 'global',
      key: 'yearly_floor',
      kind: 'min',
      limitCp: YEARLY_FLOOR_CP,
      window: 'academic_year',
      citation: GLOBAL_CITATION,
    },
  );

  return { categoryCaps, capGroupCaps, sourceCaps, yearlyFloorCp: YEARLY_FLOOR_CP, capGroupCategory, caps };
}

/** Cap groups created on demand (a third fest under thirdFestPolicy=own_group) still need a ceiling. */
export function capGroupLimit(table: CapTable, key: string): CentiPoints {
  const known = table.capGroupCaps.get(key);
  if (known !== undefined) return known;
  if (key.startsWith('fest:')) return FEST_CAP_CP;
  if (key.startsWith('rule:')) return CATEGORY_CAP_CP;
  return UNBOUNDED_CP;
}

export function capGroupCategoryOf(table: CapTable, key: string, fallback: CategoryCode): CategoryCode {
  return table.capGroupCategory.get(key) ?? fallback;
}

/**
 * Which cap groups a unit passes through, innermost first. Config-dependent, so it cannot
 * live as a static array on the Rule.
 */
export function resolveCapGroups(rule: Rule, config: ScoringConfig, festKey: string | undefined): string[] {
  const groups: string[] = [];
  for (const declared of rule.capGroups) {
    if (declared === 'fest:$FEST') {
      if (config.festCapMode === 'shared') {
        groups.push(SHARED_FEST_GROUP);
      } else {
        const named = festKey ?? OTHER_FEST_KEY;
        const registryFest = named === 'PHASESHIFT' || named === 'UTSAV';
        const bucket =
          registryFest || config.thirdFestPolicy === 'own_group' ? named : OTHER_FEST_KEY;
        groups.push(festGroupKey(bucket));
      }
    } else {
      groups.push(declared);
    }
  }
  if (rule.category !== 'fests' && config.sectionCapMode[rule.category] === 'per_row') {
    const key = ruleGroupKey(rule.id);
    if (!groups.includes(key)) groups.push(key);
  }
  return groups;
}
