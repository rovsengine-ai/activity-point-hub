import { ZERO_CP, cp, isUnbounded } from './centipoints.js';
import type { CentiPoints } from './centipoints.js';
import { capGroupLimit } from './caps.js';
import type { CapTable } from './caps.js';
import { MinCostMaxFlow } from './flow.js';
import { SOURCE_AXES } from './types.js';
import type { CategoryCode, ForfeitReasonCode, ScorableUnit, SourceAxis } from './types.js';

/**
 * CONSTRAINT 2 — the two cap axes are two independent partitions and both bind at once.
 *
 * Capping by category and then by source (or the reverse) is ORDER-DEPENDENT: the same claim
 * set would score differently depending on which claim was logged first. That is unacceptable
 * in a system whose entire purpose is a defensible number.
 *
 * The network below makes both axes bind simultaneously:
 *
 *     SRC --sourceCap(s)--> S_s --earned(u)--> U_u --> [cap group chain] --> C_cat --catCap--> SINK
 *
 * The key property is that the SOURCE axis sits UPSTREAM of the units and the CATEGORY axis
 * sits DOWNSTREAM, so every unit lies on exactly one s-t path and has no routing choice at
 * all. Flow on that path is the unit's award, and the four arc families are exactly the four
 * constraint families. Integral capacities give an integral optimum, so max-flow is the true
 * optimum of the packing problem rather than a heuristic for it.
 *
 * This only works because cap groups NEST inside categories (laminar). That invariant is
 * asserted below rather than assumed — violating it silently would produce a wrong number
 * that still looked plausible.
 */

export interface Allocation {
  readonly awardedByUnitKey: ReadonlyMap<string, CentiPoints>;
  readonly totalCp: CentiPoints;
  readonly sourceAwardedCp: Readonly<Record<SourceAxis, CentiPoints>>;
  readonly saturatedSourceCaps: ReadonlySet<SourceAxis>;
  readonly saturatedCategoryCaps: ReadonlySet<CategoryCode>;
  readonly saturatedCapGroups: ReadonlySet<string>;
}

export interface AllocateOptions {
  readonly liftCapGroups?: boolean;
  readonly liftCategories?: boolean;
  readonly liftSources?: boolean;
}

export class NonLaminarCapStructureError extends Error {
  constructor(group: string, first: string, second: string) {
    super(
      `Cap group "${group}" is not laminar: units route it to both "${first}" and "${second}". ` +
        `Cap groups must nest inside exactly one category and one outer group — see network.ts.`,
    );
    this.name = 'NonLaminarCapStructureError';
  }
}

export function allocate(
  units: readonly ScorableUnit[],
  table: CapTable,
  options: AllocateOptions = {},
): Allocation {
  const supplyTotal = units.reduce<number>((sum, u) => sum + u.earnedBeforeCapsCp, 0);
  // A finite stand-in for "unbounded": big enough never to bind, small enough to add safely.
  const BIG = supplyTotal + 1;
  const bound = (limit: CentiPoints, lifted: boolean | undefined): number =>
    lifted === true || isUnbounded(limit) ? BIG : Math.min(limit, BIG);

  const usedSources = [...new Set(units.map((u) => u.source))].sort();
  const usedCategories = [...new Set(units.map((u) => u.category))].sort();
  const usedGroups = [...new Set(units.flatMap((u) => u.capGroups))].sort();

  let next = 2;
  const SRC = 0;
  const SINK = 1;
  const sourceNode = new Map<SourceAxis, number>(usedSources.map((s) => [s, next++]));
  const unitNode = new Map<string, number>(units.map((u) => [u.key, next++]));
  const groupNode = new Map<string, number>(usedGroups.map((g) => [g, next++]));
  const categoryNode = new Map<CategoryCode, number>(usedCategories.map((c) => [c, next++]));

  const mcmf = new MinCostMaxFlow(next);

  const sourceEdge = new Map<SourceAxis, number>();
  for (const source of usedSources) {
    sourceEdge.set(
      source,
      mcmf.addEdge(SRC, sourceNode.get(source)!, bound(table.sourceCaps[source], options.liftSources), 0),
    );
  }

  const unitEdge = new Map<string, number>();
  units.forEach((unit, index) => {
    // Cost = a stable rank, so ties among equally-optimal allocations resolve the same way
    // every run. It never changes the TOTAL, only which claim is credited when caps bite.
    unitEdge.set(
      unit.key,
      mcmf.addEdge(sourceNode.get(unit.source)!, unitNode.get(unit.key)!, unit.earnedBeforeCapsCp, index),
    );
  });

  // Laminarity check: every cap group must have exactly one successor across all its units.
  const groupSuccessor = new Map<string, string>();
  const successorOf = (unit: ScorableUnit, position: number): string =>
    position + 1 < unit.capGroups.length ? `group:${unit.capGroups[position + 1]!}` : `category:${unit.category}`;

  for (const unit of units) {
    unit.capGroups.forEach((group, position) => {
      const successor = successorOf(unit, position);
      const seen = groupSuccessor.get(group);
      if (seen === undefined) groupSuccessor.set(group, successor);
      else if (seen !== successor) throw new NonLaminarCapStructureError(group, seen, successor);
    });
  }

  const groupEdge = new Map<string, number>();
  for (const group of usedGroups) {
    const successor = groupSuccessor.get(group)!;
    const target = successor.startsWith('group:')
      ? groupNode.get(successor.slice('group:'.length))!
      : categoryNode.get(successor.slice('category:'.length) as CategoryCode)!;
    groupEdge.set(
      group,
      mcmf.addEdge(groupNode.get(group)!, target, bound(capGroupLimit(table, group), options.liftCapGroups), 0),
    );
  }

  for (const unit of units) {
    const first = unit.capGroups[0];
    const target =
      first === undefined ? categoryNode.get(unit.category)! : groupNode.get(first)!;
    mcmf.addEdge(unitNode.get(unit.key)!, target, BIG, 0);
  }

  const categoryEdge = new Map<CategoryCode, number>();
  for (const category of usedCategories) {
    categoryEdge.set(
      category,
      mcmf.addEdge(
        categoryNode.get(category)!,
        SINK,
        bound(table.categoryCaps.get(category)!, options.liftCategories),
        0,
      ),
    );
  }

  mcmf.solve(SRC, SINK);

  const awardedByUnitKey = new Map<string, CentiPoints>();
  const sourceAwardedCp: Record<SourceAxis, CentiPoints> = {
    college: ZERO_CP,
    ngo: ZERO_CP,
    neutral: ZERO_CP,
  };
  let totalCp = 0;
  for (const unit of units) {
    const awarded = cp(mcmf.flowOn(unitEdge.get(unit.key)!));
    awardedByUnitKey.set(unit.key, awarded);
    sourceAwardedCp[unit.source] = cp(sourceAwardedCp[unit.source] + awarded);
    totalCp += awarded;
  }

  const saturatedSourceCaps = new Set<SourceAxis>();
  for (const axis of SOURCE_AXES) {
    const edge = sourceEdge.get(axis);
    if (edge !== undefined && mcmf.residualOn(edge) === 0) saturatedSourceCaps.add(axis);
  }
  const saturatedCategoryCaps = new Set<CategoryCode>();
  for (const [category, edge] of categoryEdge) {
    if (mcmf.residualOn(edge) === 0) saturatedCategoryCaps.add(category);
  }
  const saturatedCapGroups = new Set<string>();
  for (const [group, edge] of groupEdge) {
    if (mcmf.residualOn(edge) === 0) saturatedCapGroups.add(group);
  }

  return {
    awardedByUnitKey,
    totalCp: cp(totalCp),
    sourceAwardedCp,
    saturatedSourceCaps,
    saturatedCategoryCaps,
    saturatedCapGroups,
  };
}

export const FORFEIT_ORDER: readonly ForfeitReasonCode[] = [
  'rule_max',
  'cap_group',
  'category_cap',
  'source_cap',
];
