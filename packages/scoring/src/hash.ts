/**
 * Dependency-free deterministic hashing. `packages/scoring` takes no dependencies, so this
 * is hand-rolled FNV-1a run at two offset bases to give 64 bits of hex.
 *
 * Not cryptographic. Its job is to make "same units + same catalog version => identical
 * audit output" a testable assertion, not to resist an adversary.
 */

/** Canonical JSON: object keys sorted at every depth, so key order cannot change a hash. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value instanceof Map) {
    const entries = [...value.entries()].map(([k, v]) => [String(k), v] as const);
    entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  if (value instanceof Set) return canonicalJson([...value].map(canonicalJson).sort());
  const keys = Object.keys(value as Record<string, unknown>).sort();
  const body = keys
    .map((k) => {
      const v = (value as Record<string, unknown>)[k];
      return v === undefined ? null : `${JSON.stringify(k)}:${canonicalJson(v)}`;
    })
    .filter((s): s is string => s !== null)
    .join(',');
  return `{${body}}`;
}

function fnv1a(input: string, offsetBasis: number): number {
  let h = offsetBasis >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const toHex8 = (n: number): string => n.toString(16).padStart(8, '0');

export function hashString(input: string): string {
  return `${toHex8(fnv1a(input, 0x811c9dc5))}${toHex8(fnv1a(input, 0x7ee3a1c9))}`;
}

export const hashValue = (value: unknown): string => hashString(canonicalJson(value));
