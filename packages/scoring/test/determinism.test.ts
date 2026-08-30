import { describe, expect, it } from 'vitest';
import { CATALOG_VERSION, score } from '../src/index.js';
import { makeClaim, makeStudent } from './helpers.js';

const claims = [
  makeClaim({ ruleId: 'FEST.CORE_COMMITTEE', festKey: 'PHASESHIFT', academicYear: 2023 }),
  makeClaim({ ruleId: 'FEST.VOLUNTEER', festKey: 'UTSAV', academicYear: 2024 }),
  makeClaim({ ruleId: 'NSS.BLOOD_DONATION', academicYear: 2024 }),
  makeClaim({ ruleId: 'NSS.BLOOD_DONATION', academicYear: 2024 }),
  makeClaim({ ruleId: 'PUB.WOS_SCOPUS_JOURNAL', tier: 'published', academicYear: 2024 }),
  makeClaim({ ruleId: 'SPONSOR.RAISED', amount: 25050, academicYear: 2024 }),
  makeClaim({ ruleId: 'OUTREACH.GOVT_SCHOOL_TEACHING', academicYear: 2023 }),
];

describe('determinism', () => {
  it('same units and same catalog version produce an identical total and audit hash', () => {
    const a = score({ student: makeStudent(), claims });
    const b = score({ student: makeStudent(), claims });
    expect(b.awardedCp).toBe(a.awardedCp);
    expect(b.auditHash).toBe(a.auditHash);
    expect(a.catalogVersion).toBe(CATALOG_VERSION);
  });

  it('the audit hash changes when an input changes', () => {
    const a = score({ student: makeStudent(), claims });
    const b = score({
      student: makeStudent(),
      claims: [...claims, makeClaim({ ruleId: 'EXAM.QUALIFIED', academicYear: 2024 })],
    });
    expect(b.auditHash).not.toBe(a.auditHash);
  });

  it('every reported quantity is an integer number of centiPoints', () => {
    const result = score({ student: makeStudent(), claims });
    expect(Number.isInteger(result.awardedCp)).toBe(true);
    expect(Number.isInteger(result.earnedBeforeCapsCp)).toBe(true);
    for (const unit of result.units) {
      expect(Number.isInteger(unit.awardedCp)).toBe(true);
      expect(Number.isInteger(unit.forfeitedCp)).toBe(true);
      for (const entry of unit.forfeitReason) expect(Number.isInteger(entry.cp)).toBe(true);
    }
  });
});
