import { RESERVE_BUCKETS, LINES, computeLines, merchantKey, type Bucket, type EstTx, type Lines } from "./points";

export interface ReconTx extends EstTx {
  id: string;
  merchant: string;
  categorizedBy: string | null;
}

export type Reconciliation =
  | { kind: "skipped"; lines: Lines }
  | { kind: "matched"; lines: Lines }
  | { kind: "off"; lines: Lines }
  | { kind: "learned"; lines: Lines; merchant: string; merchantKey: string; bucket: Bucket; ids: string[] };

export const linesMatch = (estimated: Lines, chase: Lines) =>
  LINES.every((line) => Number.isFinite(chase[line]) && Math.abs(estimated[line] - chase[line]) <= 1);

/** Try a single whole-merchant move; only an unambiguous solution can be learned. */
export function reconcileStatement(txs: ReconTx[], chase: Lines): Reconciliation {
  const original = computeLines(txs);
  if (linesMatch(original, chase)) return { kind: "matched", lines: original };

  const merchants = new Map<string, ReconTx[]>();
  for (const tx of txs) {
    if (tx.kind !== "sale" && tx.kind !== "return") continue;
    const key = merchantKey(tx.merchant);
    if (!key) continue;
    const group = merchants.get(key) ?? [];
    group.push(tx);
    merchants.set(key, group);
  }
  let solution: Extract<Reconciliation, { kind: "learned" }> | null = null;
  for (const [key, group] of merchants) {
    // A merchant with any manual, known, remembered or rule-based purchase is protected.
    if (group.some((tx) => tx.categorizedBy !== "ai")) continue;
    const first = group[0];
    if (!first) continue;
    const ids = group.map((tx) => tx.id);
    const affected = new Set(ids);
    // Reserve-only: the newer buckets are 1x like "other", so trying them would only create false ambiguity.
    for (const bucket of RESERVE_BUCKETS) {
      if (group.every((tx) => tx.bucket === bucket)) continue;
      const moved = txs.map((tx) => affected.has(tx.id) ? { ...tx, bucket } : tx);
      const lines = computeLines(moved);
      if (!linesMatch(lines, chase)) continue;
      // Multiple merchant/bucket solutions are ambiguous: do not apply either.
      if (solution) return { kind: "off", lines: original };
      solution = { kind: "learned", lines, merchant: first.merchant, merchantKey: key, bucket, ids };
    }
  }
  return solution ?? { kind: "off", lines: original };
}
