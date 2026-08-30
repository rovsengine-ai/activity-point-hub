import { REQUIRED_CP_BY_ENTRY_TYPE, points } from '../src/index.js';
import type { Claim, ClaimStatus, EntryType, Student } from '../src/index.js';

let counter = 0;

export function makeStudent(entryType: EntryType = 'regular'): Student {
  return { id: 'stu-1', entryType, requiredCp: REQUIRED_CP_BY_ENTRY_TYPE[entryType] };
}

export function makeClaim(partial: Partial<Claim> & Pick<Claim, 'ruleId'>): Claim {
  counter += 1;
  const base = {
    id: partial.id ?? `claim-${counter}`,
    academicYear: partial.academicYear ?? 2024,
    status: (partial.status ?? 'approved') as ClaimStatus,
  };
  return { ...partial, ...base } as Claim;
}

export const pts = points;

/** Deterministic LCG so "random" fixtures are reproducible in CI. */
export function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export const randInt = (rng: () => number, min: number, max: number): number =>
  min + Math.floor(rng() * (max - min + 1));
