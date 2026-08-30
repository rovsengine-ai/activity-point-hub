import { describe, expect, it } from 'vitest';
import { points, resolveClubCoordinatorRule, score, withConfig } from '../src/index.js';
import { makeClaim, makeStudent } from './helpers.js';

describe('fest caps', () => {
  it('caps PHASESHIFT and UTSAV at 20 each, independently', () => {
    const result = score({
      student: makeStudent(),
      claims: [
        makeClaim({ ruleId: 'FEST.CORE_COMMITTEE', festKey: 'PHASESHIFT', academicYear: 2022 }),
        makeClaim({ ruleId: 'FEST.SENIOR_COORDINATOR', festKey: 'PHASESHIFT', academicYear: 2023 }),
        makeClaim({ ruleId: 'FEST.CORE_COMMITTEE', festKey: 'UTSAV', academicYear: 2022 }),
        makeClaim({ ruleId: 'FEST.VOLUNTEER', festKey: 'UTSAV', academicYear: 2023 }),
      ],
    });
    expect(result.byCapGroup.find((g) => g.key === 'fest:PHASESHIFT')?.awardedCp).toBe(points(20));
    expect(result.byCapGroup.find((g) => g.key === 'fest:UTSAV')?.awardedCp).toBe(points(20));
    expect(result.awardedCp).toBe(points(40));
    // `fests` deliberately carries NO category cap — that is the looser of the two exceptions.
    expect(result.byCategory.find((c) => c.key === 'fests')?.awardedCp).toBe(points(40));
  });

  it('makes a third and fourth fest share fest:OTHER under the default policy', () => {
    const result = score({
      student: makeStudent(),
      claims: [
        makeClaim({ ruleId: 'FEST.CORE_COMMITTEE', festKey: 'HACKMOD', academicYear: 2022 }),
        makeClaim({ ruleId: 'FEST.CORE_COMMITTEE', festKey: 'CODEFEST', academicYear: 2022 }),
      ],
    });
    expect(result.awardedCp).toBe(points(20));
    expect(result.byCapGroup.find((g) => g.key === 'fest:OTHER')?.awardedCp).toBe(points(20));
  });

  it('gives a third fest its own group when thirdFestPolicy is own_group', () => {
    const result = score({
      student: makeStudent(),
      claims: [
        makeClaim({ ruleId: 'FEST.CORE_COMMITTEE', festKey: 'HACKMOD', academicYear: 2022 }),
        makeClaim({ ruleId: 'FEST.CORE_COMMITTEE', festKey: 'CODEFEST', academicYear: 2022 }),
      ],
      config: withConfig({ thirdFestPolicy: 'own_group' }),
    });
    expect(result.awardedCp).toBe(points(40));
  });

  it('disambiguates FEST.CLUB_COORDINATOR from LEAD.CLUB_COORDINATOR deterministically', () => {
    expect(resolveClubCoordinatorRule({ eventName: 'PHASESHIFT 2024', eventCount: 14 })).toBe(
      'FEST.CLUB_COORDINATOR',
    );
    expect(resolveClubCoordinatorRule({ eventName: 'Robotics Club', eventCount: 14 })).toBe(
      'LEAD.CLUB_COORDINATOR',
    );
    expect(resolveClubCoordinatorRule({ eventName: 'Robotics Club', eventCount: 4 })).toBe(
      'FEST.CLUB_COORDINATOR',
    );
  });
});
