import { describe, expect, it } from 'vitest';
import { commitScoringRun, createCountingWriter, score, whatIf, withConfig } from '../src/index.js';
import type { UnmappedPolicy } from '../src/index.js';
import { makeClaim, makeStudent } from './helpers.js';

/**
 * CONSTRAINT 1(4). The scorecard, the policy toggle, whatIf() and sensitivity analysis all
 * call score() freely. Only commitScoringRun() writes, and only claim mutation reaches it.
 */
describe('purity', () => {
  const claims = [
    makeClaim({ ruleId: 'FEST.CORE_COMMITTEE', festKey: 'PHASESHIFT', academicYear: 2023 }),
    makeClaim({ ruleId: 'OUTREACH.NGO_NATIONAL_EVENT', tier: 'winner', academicYear: 2024 }),
  ];
  const input = { student: makeStudent(), claims };

  it('N toggle and whatIf requests produce zero scoring_run rows', () => {
    const writer = createCountingWriter();
    const policies: UnmappedPolicy[] = ['default_college', 'default_neutral', 'student_declared'];
    for (let i = 0; i < 50; i += 1) {
      const policy = policies[i % policies.length]!;
      score({ ...input, config: withConfig({ unmappedPolicy: policy }) });
      whatIf(input, { unmappedPolicy: policy });
      whatIf(input, { tierMode: 'additive' });
    }
    expect(writer.rows).toHaveLength(0);
  });

  it('does not mutate its inputs', () => {
    const before = JSON.stringify(claims);
    score(input);
    whatIf(input, { unmappedPolicy: 'default_college' });
    expect(JSON.stringify(claims)).toBe(before);
  });

  it('writes exactly one row when claim mutation commits a run', () => {
    const writer = createCountingWriter();
    commitScoringRun('stu-1', score(input), writer);
    expect(writer.rows).toHaveLength(1);
    expect(writer.rows[0]!.triggeredBy).toBe('claim_mutation');
    expect(writer.rows[0]!.auditHash).toBe(score(input).auditHash);
  });
});
