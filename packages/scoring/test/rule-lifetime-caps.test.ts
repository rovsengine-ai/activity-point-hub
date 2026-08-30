import { describe, expect, it } from 'vitest';
import { points, score } from '../src/index.js';
import { makeClaim, makeStudent } from './helpers.js';

/**
 * Scorable units are keyed per academic year, so a per-unit ruleMaxCp cannot bind across years.
 * Class Rep is the canary: its printed value is 5 per year with a printed lifetime maximum of 20.
 */
describe('rule-scoped lifetime cap groups', () => {
  const sixYears = [2019, 2020, 2021, 2022, 2023, 2024].map((year) =>
    makeClaim({ ruleId: 'LEAD.CLASS_REP', academicYear: year }),
  );
  const result = score({ student: makeStudent(), claims: sixYears });

  it('awards the printed lifetime maximum, not the annual value times the number of years', () => {
    const classRep = result.units.filter((u) => u.unit.ruleId === 'LEAD.CLASS_REP');
    expect(classRep).toHaveLength(6);
    const awarded = classRep.reduce<number>((sum, u) => sum + u.awardedCp, 0);
    expect(awarded).toBe(points(20));
  });

  it('values each year at the printed 5, catching a ruleMaxCp mistakenly set to the lifetime 20', () => {
    for (const unit of result.units.filter((u) => u.unit.ruleId === 'LEAD.CLASS_REP')) {
      expect(unit.unit.earnedBeforeCapsCp).toBe(points(5));
    }
  });

  it('exposes the lifetime cap group with its printed limit', () => {
    const group = result.byCapGroup.find((g) => g.key === 'rule:LEAD.CLASS_REP');
    expect(group?.limitCp).toBe(points(20));
    expect(group?.awardedCp).toBe(points(20));
    expect(group?.earnedBeforeCapsCp).toBe(points(30));
  });

  it('caps an outreach rule across years at its printed 20 rather than 20 per year', () => {
    const outreach = score({
      student: makeStudent(),
      claims: [2021, 2022, 2023].map((year) =>
        makeClaim({ ruleId: 'OUTREACH.FREE_VIDYA_ONLINE', academicYear: year }),
      ),
    });
    expect(outreach.earnedBeforeCapsCp).toBe(points(60));
    expect(outreach.awardedCp).toBe(points(20));
  });
});
