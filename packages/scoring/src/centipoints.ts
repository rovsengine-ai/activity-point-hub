/**
 * CONSTRAINT 3 — all point arithmetic is integer centiPoints. No floats, ever.
 *
 * 1 point = 100 cp. The brand exists so that a bare `number` cannot be passed where
 * cp is expected: a float that sneaks in is a compile error at the boundary and a
 * throw at the constructor, rather than a total that differs by a hundredth between
 * two renders of the same page.
 */

declare const cpBrand: unique symbol;

export type CentiPoints = number & { readonly [cpBrand]: true };

export class NonIntegralCentiPointsError extends Error {
  constructor(value: number) {
    super(
      `centiPoints must be a finite integer; received ${value}. ` +
        `Point arithmetic is integer-only — see CONSTRAINT 3.`,
    );
    this.name = 'NonIntegralCentiPointsError';
  }
}

/** Construct cp from an integer count of centiPoints. Throws on any non-integer. */
export function cp(value: number): CentiPoints {
  if (!Number.isInteger(value)) throw new NonIntegralCentiPointsError(value);
  return value as CentiPoints;
}

/**
 * Construct cp from whole or half points as written in the handout.
 * `points(2.5)` is exact (250 cp); `points(0.001)` throws rather than silently rounding.
 */
export function points(value: number): CentiPoints {
  const scaled = Math.round(value * 100);
  if (Math.abs(value * 100 - scaled) > 1e-9) throw new NonIntegralCentiPointsError(value * 100);
  return cp(scaled);
}

export const ZERO_CP: CentiPoints = cp(0);

/** Unbounded ceiling. Deliberately not Infinity: it must survive JSON and integer arithmetic. */
export const UNBOUNDED_CP: CentiPoints = cp(Number.MAX_SAFE_INTEGER);

export const isUnbounded = (v: CentiPoints): boolean => v === UNBOUNDED_CP;

export const addCp = (...vs: readonly CentiPoints[]): CentiPoints =>
  cp(vs.reduce<number>((a, b) => a + b, 0));

export const subCp = (a: CentiPoints, b: CentiPoints): CentiPoints => cp(a - b);

export const minCp = (a: CentiPoints, b: CentiPoints): CentiPoints => cp(Math.min(a, b));

export const maxCp = (a: CentiPoints, b: CentiPoints): CentiPoints => cp(Math.max(a, b));

export const clampCp = (v: CentiPoints, ceiling: CentiPoints): CentiPoints => minCp(v, ceiling);

/**
 * Integer division with floor, for rate-based awards.
 * Sponsorship pays exactly 1 cp per INR 100 and remainders below INR 100 floor —
 * INR 25,050 is 250 cp, not 250.5 and not 251.
 */
export function rateCp(amount: number, divisor: number): CentiPoints {
  if (!Number.isFinite(amount) || amount < 0) throw new NonIntegralCentiPointsError(amount);
  if (!Number.isInteger(divisor) || divisor <= 0) throw new NonIntegralCentiPointsError(divisor);
  return cp(Math.floor(amount / divisor));
}

/** Render boundary — the ONLY place cp becomes a decimal string. */
export const formatCp = (v: CentiPoints): string =>
  isUnbounded(v) ? '∞' : (v / 100).toFixed(2);
