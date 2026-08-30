import { describe, expect, it } from 'vitest';
import { points, score } from '../src/index.js';
import { makeClaim, makeStudent } from './helpers.js';

/**
 * The two category exceptions run in opposite directions. dept_seminar is the TIGHTER one:
 * a 5 nested inside leadership_service's 20 — the only ceiling in the document below 20.
 */
describe('nested caps', () => {
  it('binds dept_seminar’s 5 inside leadership_service’s 20', () => {
    const result = score({
      student: makeStudent(),
      claims: [2021, 2022, 2023].map((year) =>
        makeClaim({ ruleId: 'LEAD.DEPT_SEMINAR', academicYear: year }),
      ),
    });
    expect(result.earnedBeforeCapsCp).toBe(points(15));
    expect(result.awardedCp).toBe(points(5));
    const group = result.byCapGroup.find((g) => g.key === 'dept_seminar');
    expect(group?.limitCp).toBe(points(5));
    expect(group?.awardedCp).toBe(points(5));
  });

  it('still lets the surrounding category reach its own 20 through other rules', () => {
    const result = score({
      student: makeStudent(),
      claims: [
        makeClaim({ ruleId: 'LEAD.DEPT_SEMINAR', academicYear: 2021 }),
        makeClaim({ ruleId: 'LEAD.DEPT_SEMINAR', academicYear: 2022 }),
        makeClaim({
          ruleId: 'LEAD.CLUB_COORDINATOR',
          tier: 'main_coordinator',
          eventCount: 12,
          academicYear: 2022,
        }),
      ],
    });
    const category = result.byCategory.find((c) => c.key === 'leadership_service');
    expect(category?.awardedCp).toBe(points(20));
    expect(result.awardedCp).toBe(points(20));
  });

  it('does not award LEAD.CLUB_COORDINATOR when the 10-event precondition is unmet', () => {
    const result = score({
      student: makeStudent(),
      claims: [
        makeClaim({
          ruleId: 'LEAD.CLUB_COORDINATOR',
          tier: 'main_coordinator',
          eventCount: 3,
          academicYear: 2022,
        }),
      ],
    });
    expect(result.awardedCp).toBe(points(0));
  });
});
