import { describe, expect, it } from 'vitest';
import { NonIntegralCentiPointsError, points, rateCp, score } from '../src/index.js';
import { makeClaim, makeStudent } from './helpers.js';

/** INR 25,000 = 2.5 points is exactly 1 cp per INR 100. Remainders floor; nothing is a float. */
describe('sponsorship rate and flooring', () => {
  it('pays exactly 1 centiPoint per INR 100', () => {
    expect(rateCp(25_000, 100)).toBe(points(2.5));
  });

  it('floors remainders below INR 100 rather than rounding up', () => {
    const result = score({
      student: makeStudent(),
      claims: [makeClaim({ ruleId: 'SPONSOR.RAISED', amount: 25_050, academicYear: 2024 })],
    });
    expect(result.awardedCp).toBe(points(2.5));
    expect(result.awardedCp).toBe(250);
  });

  it('clamps INR 500,000 to the printed rule maximum', () => {
    const result = score({
      student: makeStudent(),
      claims: [makeClaim({ ruleId: 'SPONSOR.RAISED', amount: 500_000, academicYear: 2024 })],
    });
    const unit = result.units[0]!;
    expect(unit.unit.rawEarnedCp).toBe(points(50));
    expect(unit.unit.earnedBeforeCapsCp).toBe(points(20));
    expect(result.awardedCp).toBe(points(20));
    expect(unit.forfeitReason.some((r) => r.reason === 'rule_max')).toBe(true);
  });

  it('holds the lifetime cap across years', () => {
    const result = score({
      student: makeStudent(),
      claims: [
        makeClaim({ ruleId: 'SPONSOR.RAISED', amount: 200_000, academicYear: 2023 }),
        makeClaim({ ruleId: 'SPONSOR.RAISED', amount: 200_000, academicYear: 2024 }),
      ],
    });
    expect(result.awardedCp).toBe(points(20));
  });

  it('refuses to construct a non-integral centiPoint value', () => {
    expect(() => points(0.001)).toThrow(NonIntegralCentiPointsError);
  });
});
