import { describe, expect, it } from 'vitest';
import { points, score } from '../src/index.js';
import { makeClaim, makeStudent } from './helpers.js';

/**
 * Both axes bind at once. Two fest buckets take 40 of the 60-point college allowance and the
 * professional_bodies category is oversubscribed at the same time, so the college source cap
 * saturates at exactly 60 while that category saturates at exactly 20.
 */
describe('both cap axes at once', () => {
  const claims = [
    makeClaim({ ruleId: 'FEST.CORE_COMMITTEE', festKey: 'PHASESHIFT', academicYear: 2022 }),
    makeClaim({ ruleId: 'FEST.CORE_COMMITTEE', festKey: 'UTSAV', academicYear: 2022 }),
    makeClaim({ ruleId: 'PROF.CHAIR_SEC_TREAS', academicYear: 2022 }),
    makeClaim({ ruleId: 'PROF.JOINT_SEC_VICE_CHAIR', academicYear: 2023 }),
    makeClaim({ ruleId: 'PROF.EC_MEMBER', academicYear: 2023 }),
  ];

  const result = score({ student: makeStudent(), claims });

  it('saturates the college source cap and the professional_bodies category cap together', () => {
    expect(result.awardedCp).toBe(points(60));
    const college = result.bySource.find((s) => s.key === 'college');
    expect(college?.awardedCp).toBe(points(60));
    expect(college?.limitCp).toBe(points(60));
    const prof = result.byCategory.find((c) => c.key === 'professional_bodies');
    expect(prof?.awardedCp).toBe(points(20));
    expect(prof?.limitCp).toBe(points(20));
  });

  it('a unit capped by category AND source reports both cap keys', () => {
    const capped = result.units.filter(
      (u) => u.unit.category === 'professional_bodies' && u.forfeitedCp > 0,
    );
    expect(capped.length).toBeGreaterThan(0);
    for (const unit of capped) {
      const keys = unit.bindingCaps.map((c) => `${c.reason}:${c.capKey}`);
      expect(keys).toContain('category_cap:professional_bodies');
      expect(keys).toContain('source_cap:college');
    }
  });
});
