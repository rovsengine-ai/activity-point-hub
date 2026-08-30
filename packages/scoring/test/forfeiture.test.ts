import { describe, expect, it } from 'vitest';
import { points, score } from '../src/index.js';
import { makeClaim, makeStudent } from './helpers.js';

/**
 * forfeitReason is a LIST of {reason, cp} entries that sum to the total forfeited, so
 * rule_max and category_cap can both appear with their own amounts.
 */
describe('forfeiture attribution', () => {
  const claims = [
    // Fills the publications category to its 20 on its own.
    makeClaim({ ruleId: 'PUB.OTHER_PUBLISHED', academicYear: 2024, id: 'op-1' }),
    makeClaim({ ruleId: 'PUB.OTHER_PUBLISHED', academicYear: 2024, id: 'op-2' }),
    makeClaim({ ruleId: 'PUB.OTHER_PUBLISHED', academicYear: 2024, id: 'op-3' }),
    makeClaim({ ruleId: 'PUB.OTHER_PUBLISHED', academicYear: 2024, id: 'op-4' }),
    // Two 20-point claims against one rule in one year: 40 raw, clamped to the printed 20,
    // and then the category has nothing left to give it.
    makeClaim({ ruleId: 'PUB.PROJECT_TO_PAPER', academicYear: 2024, id: 'pp-1' }),
    makeClaim({ ruleId: 'PUB.PROJECT_TO_PAPER', academicYear: 2024, id: 'pp-2' }),
  ];

  const result = score({ student: makeStudent(), claims });

  it('reports rule_max and category_cap with separate amounts that sum to the forfeited total', () => {
    const unit = result.units.find((u) => u.unit.ruleId === 'PUB.PROJECT_TO_PAPER');
    expect(unit).toBeDefined();
    expect(unit!.unit.rawEarnedCp).toBe(points(40));
    expect(unit!.unit.earnedBeforeCapsCp).toBe(points(20));
    expect(unit!.awardedCp).toBe(points(0));
    expect(unit!.forfeitedCp).toBe(points(40));

    const reasons = unit!.forfeitReason.map((r) => r.reason);
    expect(reasons).toContain('rule_max');
    expect(reasons).toContain('category_cap');
    const ruleMax = unit!.forfeitReason.find((r) => r.reason === 'rule_max');
    expect(ruleMax?.cp).toBe(points(20));
  });

  it('every unit’s forfeitReason entries sum exactly to its forfeitedCp', () => {
    for (const unit of result.units) {
      const total = unit.forfeitReason.reduce<number>((sum, r) => sum + r.cp, 0);
      expect(total).toBe(unit.forfeitedCp);
    }
  });
});
