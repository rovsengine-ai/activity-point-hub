import type { ScoreResult } from './types.js';
import type { CentiPoints } from './centipoints.js';

/**
 * The ONLY write path in the scoring engine.
 *
 * score(), whatIf(), the unmappedPolicy toggle and computeFeasibility() are all pure and may
 * be called as often as the UI likes. commitScoringRun() is reachable from exactly one code
 * path — claim mutation — and nothing else in this package calls it.
 *
 * The engine does not know what a database is; a caller supplies the writer.
 */

export interface ScoringRunRow {
  readonly ownerId: string;
  readonly catalogVersion: string;
  readonly configHash: string;
  readonly awardedCp: CentiPoints;
  readonly requiredCp: CentiPoints;
  readonly auditHash: string;
  readonly triggeredBy: 'claim_mutation';
}

export interface ScoringRunWriter {
  insert(row: ScoringRunRow): void;
}

export function commitScoringRun(
  ownerId: string,
  result: ScoreResult,
  writer: ScoringRunWriter,
): ScoringRunRow {
  const row: ScoringRunRow = {
    ownerId,
    catalogVersion: result.catalogVersion,
    configHash: result.configHash,
    awardedCp: result.awardedCp,
    requiredCp: result.requiredCp,
    auditHash: result.auditHash,
    triggeredBy: 'claim_mutation',
  };
  writer.insert(row);
  return row;
}

/** Test double: counts writes so purity can be asserted rather than assumed. */
export function createCountingWriter(): ScoringRunWriter & { readonly rows: ScoringRunRow[] } {
  const rows: ScoringRunRow[] = [];
  return {
    rows,
    insert(row) {
      rows.push(row);
    },
  };
}
