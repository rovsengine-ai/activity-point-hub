import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REQUIRED_CP_BY_ENTRY_TYPE, points, score } from '../src/index.js';
import { makeClaim, makeStudent } from './helpers.js';

/** Strip comments and string/template literals so prose about "100 points" is not a false positive. */
function stripCommentsAndStrings(source: string): string {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const two = source.slice(i, i + 2);
    if (two === '//') {
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (two === '/*') {
      i += 2;
      while (i < source.length && source.slice(i, i + 2) !== '*/') i += 1;
      i += 2;
      continue;
    }
    const ch = source[i]!;
    if (ch === '"' || ch === "'" || ch === '`') {
      i += 1;
      while (i < source.length && source[i] !== ch) {
        if (source[i] === '\\') i += 1;
        i += 1;
      }
      i += 1;
      out += '""';
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

describe('entry type', () => {
  const claims = [
    makeClaim({ ruleId: 'PUB.PATENT', tier: 'granted', academicYear: 2024 }),
    makeClaim({ ruleId: 'EXAM.GOOD_NATIONAL_RANK', academicYear: 2023 }),
  ];

  it('carries the requirement per user rather than as a constant', () => {
    expect(score({ student: makeStudent('regular'), claims }).requiredCp).toBe(points(100));
    expect(score({ student: makeStudent('lateral'), claims }).requiredCp).toBe(points(75));
    expect(REQUIRED_CP_BY_ENTRY_TYPE.regular).not.toBe(REQUIRED_CP_BY_ENTRY_TYPE.lateral);
  });

  it('scores identically for both entry types — only the target differs', () => {
    expect(score({ student: makeStudent('regular'), claims }).awardedCp).toBe(
      score({ student: makeStudent('lateral'), claims }).awardedCp,
    );
  });

  it('contains no literal 100 anywhere in the scorer', () => {
    // rules.ts is the verbatim catalog and centipoints.ts owns the points<->cp conversion;
    // everything else computing a score must read requiredCp from the student.
    const exempt = new Set(['rules.ts', 'centipoints.ts']);
    const dir = fileURLToPath(new URL('../src/', import.meta.url));
    const offenders: string[] = [];
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.ts') || exempt.has(file)) continue;
      const code = stripCommentsAndStrings(readFileSync(join(dir, file), 'utf8'));
      code.split('\n').forEach((line, index) => {
        if (/(?<![\w.])100(?![\w.])/.test(line)) offenders.push(`${file}:${index + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
