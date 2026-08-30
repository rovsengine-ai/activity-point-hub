import { describe, expect, it } from 'vitest';
import { score } from '../src/index.js';
import { makeClaim, makeRng, makeStudent } from './helpers.js';

/**
 * The reason CONSTRAINT 2 exists. Sequential capping — category caps then source caps, or the
 * reverse — makes a student's total depend on which claim they happened to log first.
 */
describe('order independence', () => {
  const claims = [
    makeClaim({ ruleId: 'FEST.CORE_COMMITTEE', festKey: 'PHASESHIFT', academicYear: 2022 }),
    makeClaim({ ruleId: 'FEST.SENIOR_COORDINATOR', festKey: 'UTSAV', academicYear: 2022 }),
    makeClaim({ ruleId: 'FEST.VOLUNTEER', festKey: 'HACKMOD', academicYear: 2023 }),
    makeClaim({ ruleId: 'PROF.CHAIR_SEC_TREAS', academicYear: 2022 }),
    makeClaim({ ruleId: 'PROF.EC_MEMBER', academicYear: 2023 }),
    makeClaim({ ruleId: 'OUTREACH.GOVT_SCHOOL_TEACHING', academicYear: 2022 }),
    makeClaim({ ruleId: 'OUTREACH.NGO_NATIONAL_EVENT', tier: 'winner', academicYear: 2023 }),
    makeClaim({ ruleId: 'NSS.BLOOD_DONATION', academicYear: 2023 }),
    makeClaim({ ruleId: 'NSS.BLOOD_DONATION', academicYear: 2023 }),
    makeClaim({ ruleId: 'PUB.PATENT', tier: 'granted', academicYear: 2024 }),
    makeClaim({ ruleId: 'HEALTH.WALKATHON', units: 12, academicYear: 2024 }),
    makeClaim({ ruleId: 'SPONSOR.RAISED', amount: 125_400, academicYear: 2024 }),
    makeClaim({ ruleId: 'LEAD.CLASS_REP', academicYear: 2022 }),
    makeClaim({ ruleId: 'LEAD.CLASS_REP', academicYear: 2023 }),
    makeClaim({ ruleId: 'LEAD.DEPT_SEMINAR', academicYear: 2023 }),
  ];

  it('200 random insertion orders produce identical totals and identical per-year status', () => {
    const reference = score({ student: makeStudent(), claims });
    const referenceYears = reference.byYear.map((y) => `${y.academicYear}:${y.status}`).join(',');
    const rng = makeRng(20260830);

    for (let trial = 0; trial < 200; trial += 1) {
      const shuffled = [...claims];
      for (let i = shuffled.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        const a = shuffled[i]!;
        const b = shuffled[j]!;
        shuffled[i] = b;
        shuffled[j] = a;
      }
      const result = score({ student: makeStudent(), claims: shuffled });
      expect(result.awardedCp).toBe(reference.awardedCp);
      expect(result.auditHash).toBe(reference.auditHash);
      expect(result.byYear.map((y) => `${y.academicYear}:${y.status}`).join(',')).toBe(referenceYears);
    }
  });
});
