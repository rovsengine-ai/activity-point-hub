import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCORING_CONFIG,
  REQUIRED_CP_BY_ENTRY_TYPE,
  computeFeasibility,
  formatCp,
  points,
  score,
  withConfig,
} from '../src/index.js';
import type { EntryType, UnmappedPolicy } from '../src/index.js';
import { makeClaim, makeStudent } from './helpers.js';

const POLICIES: UnmappedPolicy[] = ['default_college', 'default_neutral', 'student_declared'];
const ENTRY_TYPES: EntryType[] = ['regular', 'lateral'];

describe('feasibility', () => {
  it('for every policy and entry type, either the requirement is attainable or the warning fires', () => {
    for (const unmappedPolicy of POLICIES) {
      for (const entryType of ENTRY_TYPES) {
        const config = withConfig({ unmappedPolicy });
        const requiredCp = REQUIRED_CP_BY_ENTRY_TYPE[entryType];
        const feasibility = computeFeasibility(config, requiredCp);
        const result = score({ student: makeStudent(entryType), claims: [], config });
        const warned = result.warnings.some(
          (w) => w.code === 'REQUIREMENT_UNREACHABLE_UNDER_POLICY',
        );
        // Never both silent.
        expect(feasibility.maxAttainableCp >= requiredCp || warned).toBe(true);
        expect(warned).toBe(!feasibility.reachable);
      }
    }
  });

  it('reproduces the finding: default_college puts the ceiling at 80 and blocks regular entry', () => {
    const config = withConfig({ unmappedPolicy: 'default_college' });
    const regular = computeFeasibility(config, REQUIRED_CP_BY_ENTRY_TYPE.regular);
    expect(regular.perSourceCeilingCp.ngo).toBe(points(20));
    expect(regular.perSourceCeilingCp.college).toBe(points(60));
    expect(regular.maxAttainableCp).toBe(points(80));
    expect(regular.reachable).toBe(false);

    const lateral = computeFeasibility(config, REQUIRED_CP_BY_ENTRY_TYPE.lateral);
    expect(lateral.reachable).toBe(true);
  });

  it('says the right thing: the gap is in the handout, not in the student', () => {
    const config = withConfig({ unmappedPolicy: 'default_college' });
    const { explanation } = computeFeasibility(config, REQUIRED_CP_BY_ENTRY_TYPE.regular);
    expect(explanation).toContain("handout's source split is incomplete");
    expect(explanation).toContain('not a fact about the student');
    expect(explanation).not.toContain('40 NGO points are mandatory');
  });

  it('the default policy keeps the requirement reachable for both entry types', () => {
    expect(DEFAULT_SCORING_CONFIG.unmappedPolicy).toBe('default_neutral');
    for (const entryType of ENTRY_TYPES) {
      const feasibility = computeFeasibility(
        DEFAULT_SCORING_CONFIG,
        REQUIRED_CP_BY_ENTRY_TYPE[entryType],
      );
      expect(feasibility.reachable).toBe(true);
    }
  });

  it('raising the NGO ceiling via Q14 per_row makes default_college feasible again', () => {
    const config = withConfig({
      unmappedPolicy: 'default_college',
      sectionCapMode: { ...DEFAULT_SCORING_CONFIG.sectionCapMode, outreach_teaching: 'per_row' },
    });
    const feasibility = computeFeasibility(config, REQUIRED_CP_BY_ENTRY_TYPE.regular);
    expect(feasibility.perSourceCeilingCp.ngo).toBe(points(40));
    expect(formatCp(feasibility.maxAttainableCp)).toBe('100.00');
    expect(feasibility.reachable).toBe(true);
  });

  it('reports the feasibility table for every policy and entry type (checkpoint evidence)', () => {
    const rows: string[] = [];
    for (const unmappedPolicy of POLICIES) {
      for (const entryType of ENTRY_TYPES) {
        const requiredCp = REQUIRED_CP_BY_ENTRY_TYPE[entryType];
        const f = computeFeasibility(withConfig({ unmappedPolicy }), requiredCp);
        rows.push(
          `  ${unmappedPolicy.padEnd(17)} ${entryType.padEnd(8)} ` +
            `college=${formatCp(f.perSourceCeilingCp.college).padStart(6)} ` +
            `ngo=${formatCp(f.perSourceCeilingCp.ngo).padStart(6)} ` +
            `neutral=${formatCp(f.perSourceCeilingCp.neutral).padStart(7)} ` +
            `max=${formatCp(f.maxAttainableCp).padStart(7)} ` +
            `required=${formatCp(requiredCp).padStart(7)} ` +
            `-> ${f.reachable ? 'REACHABLE' : 'REQUIREMENT_UNREACHABLE_UNDER_POLICY'}`,
        );
      }
    }
    console.log(['', '  FEASIBILITY — computeFeasibility() over the live cap structure', ...rows].join('\n'));
    expect(rows).toHaveLength(POLICIES.length * ENTRY_TYPES.length);
  });

  it('the policy toggle changes the answer without touching the claims', () => {
    const claims = [
      makeClaim({ ruleId: 'PUB.PATENT', tier: 'granted', academicYear: 2024 }),
      makeClaim({ ruleId: 'EXAM.GOOD_NATIONAL_RANK', academicYear: 2024 }),
    ];
    const neutral = score({ student: makeStudent(), claims });
    const college = score({
      student: makeStudent(),
      claims,
      config: withConfig({ unmappedPolicy: 'default_college' }),
    });
    expect(neutral.bySource.map((s) => s.key)).toEqual(['neutral']);
    expect(college.bySource.map((s) => s.key)).toEqual(['college']);
    expect(college.awardedCp).toBe(neutral.awardedCp);
  });
});
