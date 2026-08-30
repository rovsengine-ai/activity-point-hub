import { describe, expect, it } from 'vitest';
import { UNBOUNDED_CP, allocate, cp, points } from '../src/index.js';
import type { CapTable } from '../src/caps.js';
import type { CategoryCode, ScorableUnit, SourceAxis } from '../src/index.js';
import { makeRng, randInt } from './helpers.js';

/**
 * The flow solver is claimed to be OPTIMAL, not merely better than greedy. This brute-forces
 * small instances and asserts the claim, and separately asserts the corpus is non-trivial —
 * if fewer than 5% of instances beat greedy, the generator is too easy and this test is
 * proving nothing.
 *
 * Every capacity and supply is a whole number of points, so the integral optimum is attained
 * at whole-point allocations and exhaustive search over them is exact.
 */

const CATEGORY_POOL: CategoryCode[] = ['nss_social', 'publications', 'qualifying_exams'];
const SOURCE_POOL: SourceAxis[] = ['college', 'ngo'];
const INSTANCE_COUNT = 500;

interface Instance {
  readonly units: ScorableUnit[];
  readonly table: CapTable;
}

function generate(rng: () => number): Instance {
  const categoryCount = randInt(rng, 2, 3);
  const categories = CATEGORY_POOL.slice(0, categoryCount);
  const unitCount = randInt(rng, 4, 8);
  const useGroup = rng() < 0.4;
  // A cap group must nest inside exactly one category, so it is pinned to the first one.
  const groupCategory = categories[0]!;
  const groupKey = 'oracle:group';

  const units: ScorableUnit[] = [];
  for (let i = 0; i < unitCount; i += 1) {
    const category = categories[randInt(rng, 0, categories.length - 1)]!;
    const source = SOURCE_POOL[randInt(rng, 0, SOURCE_POOL.length - 1)]!;
    const inGroup = useGroup && category === groupCategory && rng() < 0.7;
    units.push({
      key: `u${i}`,
      ruleId: `ORACLE.${i}`,
      category,
      academicYear: 2024,
      source,
      sourceProvenance: 'unmapped',
      capGroups: inGroup ? [groupKey] : [],
      claimIds: [],
      earnedBeforeCapsCp: points(randInt(rng, 1, 5)),
      rawEarnedCp: points(randInt(rng, 1, 5)),
      notes: [],
    });
  }

  const categoryCaps = new Map<CategoryCode, ReturnType<typeof cp>>();
  for (const category of categories) categoryCaps.set(category, points(randInt(rng, 1, 5)));
  const capGroupCaps = new Map<string, ReturnType<typeof cp>>();
  const capGroupCategory = new Map<string, CategoryCode>();
  if (useGroup) {
    capGroupCaps.set(groupKey, points(randInt(rng, 1, 4)));
    capGroupCategory.set(groupKey, groupCategory);
  }

  const table: CapTable = {
    categoryCaps,
    capGroupCaps,
    capGroupCategory,
    sourceCaps: {
      college: points(randInt(rng, 1, 8)),
      ngo: points(randInt(rng, 1, 8)),
      neutral: UNBOUNDED_CP,
    },
    yearlyFloorCp: points(30),
    caps: [],
  };
  return { units, table };
}

const limitOf = (table: CapTable, units: readonly ScorableUnit[]) => ({
  category: (key: CategoryCode) => table.categoryCaps.get(key) ?? UNBOUNDED_CP,
  group: (key: string) => table.capGroupCaps.get(key) ?? UNBOUNDED_CP,
  source: (key: SourceAxis) => table.sourceCaps[key],
  units,
});

/** Exhaustive search over whole-point allocations, pruned by remaining headroom. */
function bruteForce({ units, table }: Instance): number {
  const limits = limitOf(table, units);
  const categoryLeft = new Map<CategoryCode, number>();
  for (const [key, value] of table.categoryCaps) categoryLeft.set(key, value);
  const groupLeft = new Map<string, number>();
  for (const [key, value] of table.capGroupCaps) groupLeft.set(key, value);
  const sourceLeft: Record<string, number> = {
    college: limits.source('college'),
    ngo: limits.source('ngo'),
    neutral: limits.source('neutral'),
  };
  const suffix: number[] = new Array<number>(units.length + 1).fill(0);
  for (let i = units.length - 1; i >= 0; i -= 1) {
    suffix[i] = suffix[i + 1]! + units[i]!.earnedBeforeCapsCp;
  }

  let best = 0;
  const step = points(1);

  const walk = (index: number, total: number): void => {
    if (total + suffix[index]! <= best) return;
    if (index === units.length) {
      if (total > best) best = total;
      return;
    }
    const unit = units[index]!;
    const group = unit.capGroups[0];
    const headroom = Math.min(
      unit.earnedBeforeCapsCp,
      categoryLeft.get(unit.category) ?? Number.MAX_SAFE_INTEGER,
      group === undefined ? Number.MAX_SAFE_INTEGER : (groupLeft.get(group) ?? Number.MAX_SAFE_INTEGER),
      sourceLeft[unit.source]!,
    );
    for (let award = headroom - (headroom % step); award >= 0; award -= step) {
      categoryLeft.set(unit.category, (categoryLeft.get(unit.category) ?? 0) - award);
      if (group !== undefined) groupLeft.set(group, (groupLeft.get(group) ?? 0) - award);
      sourceLeft[unit.source]! -= award;
      walk(index + 1, total + award);
      categoryLeft.set(unit.category, (categoryLeft.get(unit.category) ?? 0) + award);
      if (group !== undefined) groupLeft.set(group, (groupLeft.get(group) ?? 0) + award);
      sourceLeft[unit.source]! += award;
    }
  };

  walk(0, 0);
  return best;
}

/** The WRONG algorithm: cap sequentially in insertion order. Kept only as a foil. */
function greedy({ units, table }: Instance): number {
  const categoryLeft = new Map<CategoryCode, number>();
  for (const [key, value] of table.categoryCaps) categoryLeft.set(key, value);
  const groupLeft = new Map<string, number>();
  for (const [key, value] of table.capGroupCaps) groupLeft.set(key, value);
  const sourceLeft: Record<string, number> = {
    college: table.sourceCaps.college,
    ngo: table.sourceCaps.ngo,
    neutral: table.sourceCaps.neutral,
  };
  let total = 0;
  for (const unit of units) {
    const group = unit.capGroups[0];
    const award = Math.min(
      unit.earnedBeforeCapsCp,
      categoryLeft.get(unit.category) ?? Number.MAX_SAFE_INTEGER,
      group === undefined ? Number.MAX_SAFE_INTEGER : (groupLeft.get(group) ?? Number.MAX_SAFE_INTEGER),
      sourceLeft[unit.source]!,
    );
    categoryLeft.set(unit.category, (categoryLeft.get(unit.category) ?? 0) - award);
    if (group !== undefined) groupLeft.set(group, (groupLeft.get(group) ?? 0) - award);
    sourceLeft[unit.source]! -= award;
    total += award;
  }
  return total;
}

describe('optimality oracle', () => {
  it(`matches brute force on ${INSTANCE_COUNT} fixed-seed instances, on a non-trivial corpus`, () => {
    const rng = makeRng(0x5eed_2026);
    let beatsGreedy = 0;
    const mismatches: string[] = [];

    for (let i = 0; i < INSTANCE_COUNT; i += 1) {
      const instance = generate(rng);
      const optimal = bruteForce(instance);
      const solved = allocate(instance.units, instance.table).totalCp;
      if (solved !== optimal) {
        mismatches.push(
          `instance ${i}: solver ${solved} vs brute force ${optimal} — ` +
            JSON.stringify(
              instance.units.map((u) => [u.category, u.source, u.capGroups, u.earnedBeforeCapsCp]),
            ),
        );
      }
      if (optimal > greedy(instance)) beatsGreedy += 1;
    }

    expect(mismatches).toEqual([]);
    // If this fails the generator has become too easy and the test above proves nothing.
    const margin = beatsGreedy / INSTANCE_COUNT;
    console.log(
      `  optimality corpus: ${INSTANCE_COUNT} instances, solver matched brute force on all of them; ` +
        `${beatsGreedy} (${(margin * 100).toFixed(1)}%) had optimal > greedy`,
    );
    expect(margin).toBeGreaterThanOrEqual(0.05);
  });

  it('the greedy foil is genuinely wrong, so the margin above means something', () => {
    // Greedy fills B first, burning the whole NGO allowance on a unit that also exhausts
    // category 1 — and C, which could have used the same NGO points, gets nothing.
    const unit = (
      key: string,
      category: CategoryCode,
      source: SourceAxis,
    ): ScorableUnit => ({
      key,
      ruleId: `ORACLE.${key}`,
      category,
      academicYear: 2024,
      source,
      sourceProvenance: 'unmapped',
      capGroups: [],
      claimIds: [],
      earnedBeforeCapsCp: points(5),
      rawEarnedCp: points(5),
      notes: [],
    });
    const instance: Instance = {
      units: [
        unit('B', 'nss_social', 'ngo'),
        unit('A', 'nss_social', 'college'),
        unit('C', 'publications', 'ngo'),
      ],
      table: {
        categoryCaps: new Map([
          ['nss_social' as CategoryCode, points(5)],
          ['publications' as CategoryCode, points(5)],
        ]),
        capGroupCaps: new Map(),
        capGroupCategory: new Map(),
        sourceCaps: { college: points(10), ngo: points(5), neutral: UNBOUNDED_CP },
        yearlyFloorCp: points(30),
        caps: [],
      },
    };
    expect(greedy(instance)).toBe(points(5));
    expect(bruteForce(instance)).toBe(points(10));
    expect(allocate(instance.units, instance.table).totalCp).toBe(points(10));
  });
});
