// Client-side flows for Chase CSV imports, statement true-ups and bucket corrections.
// Designed so a future Plaid feed can call importRows() with the same row shape.
import { supabase } from "@/integrations/supabase/client";
import { currentPeriod, fullValue, getProduct, parseISO, toISO } from "./benefits";
import { labelKey, NOT_PERK, type LabelMemory, isChaseOffer, splitPoints, localDate, computeLines, creditKeyFor, matchCredits, type MatchInput, type MatchedCredit, dedupeKey, linesTotal, merchantKey, ruleBucket, txKind, LINES, bucketRate, estimatePoints, rateProduct, type Bucket, type CsvRow, type EstTx, type Lines, type LineKey } from "./points";
import type { Card } from "./family-data";
import { KNOWN_MERCHANTS } from "./known-merchants";
import { reconcileStatement, type Reconciliation } from "./reconciliation";
import { autoCreditAmounts, effectiveUsed } from "./credit-auto";
import { syncUnlocks } from "./spend-data";

export interface TxRow { id: string; card_id: string; date: string; post_date: string | null; merchant_raw: string; amount: number; category: string | null; tx_type: string | null; bucket: string | null; confidence: string | null; reason: string | null; categorized_by: string | null; needs_review: boolean; multiplier: number | null }

type Classifier = (args: { data: { items: { description: string; category: string }[]; examples: { merchant: string; bucket: string }[] } }) => Promise<{ results: { bucket: string; reason: string; confidence: string }[]; error: string | null }>;

export const toEst = (t: TxRow): EstTx => ({
  id: t.id, date: t.date, postDate: t.post_date ?? t.date, amount: Number(t.amount), kind: txKind(t.tx_type ?? ""),
  bucket: (t.bucket as Bucket) ?? null, creditKey: txKind(t.tx_type ?? "") === "credit" ? creditKeyFor(t.merchant_raw) : null,
});

export async function loadTx(cardId: string): Promise<TxRow[]> {
  const rows: TxRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from("transactions").select("*").eq("card_id", cardId).order("id").range(offset, offset + 999);
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as TxRow[]));
    if ((data?.length ?? 0) < 1000) return rows;
  }
}

export type Progress = (pct: number, label: string) => void;

export async function importRows(card: Card, familyId: string, rows: CsvRow[], classify: Classifier, onProgress: Progress = () => {}) {
  onProgress(15, "Checking for purchases already uploaded…");
  const existing = await loadTx(card.id);
  const seen = new Set(existing.map((r) => (r as TxRow & { dedupe_key?: string | null }).dedupe_key));
  const fresh: CsvRow[] = [];
  // Identical purchases on the same day are real (two coffees): number repeats so they aren't dropped.
  const keys: string[] = [];
  const counts = new Map<string, number>();
  for (const r of rows) {
    const base = dedupeKey(r);
    const n = (counts.get(base) ?? 0) + 1; counts.set(base, n);
    const k = n === 1 ? base : `${base}#${n}`;
    if (!seen.has(k)) { seen.add(k); fresh.push(r); keys.push(k); }
  }

  const { data: mem } = await supabase.from("merchant_memory").select("merchant_key,bucket").eq("family_id", familyId);
  const memory = new Map((mem ?? []).map((m) => [m.merchant_key, m.bucket]));

  type Cls = { bucket: string | null; confidence: string | null; reason: string | null; by: string };
  const cls: Cls[] = fresh.map((r) => {
    const kind = txKind(r.type);
    if (isChaseOffer(r.description)) return { bucket: "zero", confidence: "High", reason: "Chase Offer cash back", by: "rule" };
    if (kind === "ignore" || kind === "credit") return { bucket: "zero", confidence: "High", reason: kind === "credit" ? "Statement credit" : "Payment or fee", by: "rule" };
    const known = KNOWN_MERCHANTS[merchantKey(r.description)];
    if (known) return { bucket: known, confidence: "High", reason: "Known merchant", by: "known" };
    const m = memory.get(merchantKey(r.description));
    if (m) return { bucket: m, confidence: "High", reason: "Remembered from before", by: "memory" };
    const rb = ruleBucket(r.description);
    if (rb) return { bucket: rb.bucket, confidence: rb.confidence, reason: rb.reason, by: "rule" };
    return { bucket: null, confidence: null, reason: null, by: "ai" };
  });

  // One AI call for unknown merchants (deduped by merchant name).
  const unknown = [...new Map(fresh.flatMap((r, i) => cls[i]?.bucket === null ? [[merchantKey(r.description), i] as const] : [])).values()];
  let aiError: string | null = null;
  onProgress(35, "Sorting purchases into categories…");
  if (unknown.length) {
    const examples = [...Object.entries(KNOWN_MERCHANTS), ...[...memory.entries()].filter(([key]) => KNOWN_MERCHANTS[key] === undefined)].slice(0, 60).map(([merchant, bucket]) => ({ merchant, bucket }));
    const byKey = new Map<string, { bucket: string; reason: string; confidence: string }>();
    const BATCH = 25, batches = Math.ceil(unknown.length / BATCH);
    let pct = 35;
    const label = "Sorting purchases into categories…";
    for (let b = 0; b < batches; b++) {
      const target = 35 + ((b + 1) / batches) * 45;
      // Creep forward while waiting so the bar never looks frozen, but never past this batch's target.
      const timer = setInterval(() => { if (pct + 1 < target) { pct += 1; onProgress(pct, label); } }, 1500);
      try {
        const slice = unknown.slice(b * BATCH, (b + 1) * BATCH);
        const res = await classify({ data: { items: slice.flatMap((i) => { const r = fresh[i]; return r ? [{ description: r.description, category: r.category }] : []; }), examples } });
        if (res.error) aiError = res.error;
        slice.forEach((i, n) => { const r = fresh[i]; const result = res.results[n]; if (r && result) byKey.set(merchantKey(r.description), result); });
      } finally { clearInterval(timer); }
      pct = target; onProgress(pct, label);
    }
    fresh.forEach((r, i) => {
      if (cls[i]?.bucket !== null) return;
      const a = byKey.get(merchantKey(r.description));
      cls[i] = { bucket: a?.bucket ?? "other", confidence: a?.confidence ?? "Low", reason: a?.reason ?? "Best guess", by: "ai" };
    });
  }

  const insert = fresh.flatMap((r, i) => {
    const category = cls[i]; const key = keys[i];
    if (!category || !key) return [];
    return [{
    card_id: card.id, date: r.transactionDate, post_date: r.postDate, merchant_raw: r.description, amount: r.amount, category: r.category || null,
    tx_type: r.type, bucket: category.bucket, confidence: category.confidence, reason: category.reason, categorized_by: category.by,
    multiplier: bucketRate((category.bucket ?? "other") as Bucket, card.product), confirmed: category.by === "memory" || category.by === "known", dedupe_key: key,
  }]; });
  onProgress(65, "Saving purchases…");
  for (let i = 0; i < insert.length; i += 200) {
    const { error } = await supabase.from("transactions").insert(insert.slice(i, i + 200));
    if (error) throw error;
  }

  onProgress(82, "Matching Chase credits and updating points…");
  const credits = await syncCredits(card);
  const estimate = await refreshEstimate(card);
  // Summary of credit lines in this file (new ones only, so re-uploads don't double count).
  const found = matchCredits(fresh.map((r) => ({ date: r.transactionDate || r.postDate, description: r.description, amount: r.amount, type: r.type })), await loadLabelMemory());
  return { added: fresh.length, skipped: rows.length - fresh.length, unsure: cls.filter((c) => c.confidence === "Low").length, credits, aiError, estimate, existing: existing.length, found: found.matched, unmatched: found.unmatched };
}

/** Recalculate auto_amount from scratch (can go up or down); never touches manual_amount. */
/** Family's remembered credit labels (RLS limits rows to the caller's family). */
export async function loadLabelMemory(): Promise<LabelMemory> {
  const { data } = await supabase.from("credit_label_memory").select("label_key,credit_key");
  return new Map((data ?? []).map((m) => [m.label_key, m.credit_key]));
}

export async function syncCredits(card: Card) {
  const txs = await loadTx(card.id);
  const unlocks = await syncUnlocks(card, txs);
  const sums = autoCreditAmounts(card, txs, await loadLabelMemory(), unlocks);
  const { data: usage } = await supabase.from("credit_usage").select("*").eq("card_id", card.id);
  const rows = new Map<string, { key: string; start: string; amount: number }>();
  for (const u of usage ?? []) rows.set(`${u.credit_key}|${u.period_start}`, { key: u.credit_key, start: u.period_start, amount: 0 });
  for (const [id, s] of sums) rows.set(id, s);
  if (!rows.size) return 0;
  const { data: auth } = await supabase.auth.getUser();
  let n = 0;
  if (!auth.user) throw new Error("Please sign in again.");
  for (const [id, s] of rows) {
    const prev = usage?.find((u) => `${u.credit_key}|${u.period_start}` === id);
    if (prev && Number(prev.auto_amount) === s.amount) continue;
    const manual = prev?.manual_amount ?? null;
    const { error } = await supabase.from("credit_usage").upsert(
      { card_id: card.id, credit_key: s.key, period_start: s.start, auto_amount: s.amount, amount_used: manual != null ? Number(manual) : s.amount, marked_by: auth.user.id, updated_at: new Date().toISOString() },
      { onConflict: "card_id,credit_key,period_start" },
    );
    if (error) throw error;
    n++;
  }
  return n;
}

/** Last true-up (statement or typed balance) plus estimated points for anything posted since. */
export async function refreshEstimate(card: Card) {
  const [{ data: st }, { data: snaps }] = await Promise.all([
    supabase.from("statements").select("*").eq("card_id", card.id).order("period_end", { ascending: false }).limit(1),
    supabase.from("points_snapshots").select("*").eq("card_id", card.id).eq("is_estimate", false).order("recorded_at", { ascending: false }).limit(1),
  ]);
  const stmt = st?.[0];
  const snap = snaps?.[0];
  const snapDate = snap ? snap.as_of_date ?? localDate(snap.recorded_at) : "0000-00-00";
  let base = 0, since = "0000-00-00";
  if (stmt?.new_balance != null && (!snap || snap.source === "statement" || snapDate <= stmt.period_end)) { base = stmt.new_balance; since = stmt.period_end; }
  else if (snap) { base = snap.balance; since = snapDate; }
  const txs = (await loadTx(card.id)).map(toEst).filter((t) => t.postDate > since);
  if (!txs.length) return null;
  const est = estimatePoints(txs, card.product);
  const balance = base + est;
  const { error } = await supabase.from("points_snapshots").insert({ card_id: card.id, balance, is_estimate: true, source: "csv" });
  if (error) throw error;
  return { balance, est };
}

export interface StatementInput { periodStart: string; periodEnd: string; lines: Lines; total: number; newBalance: number | null }

export async function saveStatement(card: Card, s: StatementInput, familyId: string) {
  const txs = (await loadTx(card.id)).filter((t) => { const d = t.post_date ?? t.date; return d >= s.periodStart && d <= s.periodEnd; });
  // Preferred has no six-line statement summary to compare against yet, so it skips reconciliation.
  const zeroLines = Object.fromEntries(LINES.map((k) => [k, 0])) as Lines;
  const recon: Reconciliation = rateProduct(card.product) === "sapphire_preferred"
    ? { kind: "skipped", lines: zeroLines }
    : reconcileStatement(txs.map((tx) => ({ ...toEst(tx), id: tx.id, merchant: tx.merchant_raw, categorizedBy: tx.categorized_by })), s.lines);
  if (recon.kind === "learned") {
    const { error } = await supabase.from("transactions").update({ bucket: recon.bucket, multiplier: bucketRate(recon.bucket, card.product), categorized_by: "recon", reason: "Learned from your statement", confidence: "High", confirmed: true }).eq("card_id", card.id).in("id", recon.ids);
    if (error) throw error;
    const { error: memoryError } = await supabase.from("merchant_memory").upsert({ family_id: familyId, merchant_key: recon.merchantKey, bucket: recon.bucket, updated_at: new Date().toISOString() }, { onConflict: "family_id,merchant_key" });
    if (memoryError) throw memoryError;
  }
  if (recon.kind !== "off" && recon.kind !== "skipped" && txs.length) {
    const { error } = await supabase.from("transactions").update({ confirmed: true }).eq("card_id", card.id).in("id", txs.map((tx) => tx.id));
    if (error) throw error;
  }
  const est = recon.lines;
  const estTotal = recon.kind === "skipped" ? estimatePoints(txs.map(toEst), card.product) : linesTotal(est);
  const { error } = await supabase.from("statements").upsert({
    card_id: card.id, period_start: s.periodStart, period_end: s.periodEnd, chase_buckets: s.lines, estimated_buckets: est,
    chase_total: s.total, estimated_total: estTotal, new_balance: s.newBalance,
  }, { onConflict: "card_id,period_end" });
  if (error) throw error;
  if (s.newBalance != null) {
    const { error: e2 } = await supabase.from("points_snapshots").insert({ card_id: card.id, balance: s.newBalance, is_estimate: false, source: "statement" });
    if (e2) throw e2;
  }
  await refreshEstimate(card);
  return { est, estTotal, txCount: txs.length, recon };
}

export async function correctBucket(card: Card, familyId: string, tx: TxRow, bucket: Bucket) {
  const { error } = await supabase.from("transactions").update({ bucket, multiplier: bucketRate(bucket, card.product), confidence: "High", reason: "Corrected by you", categorized_by: "manual", confirmed: true, needs_review: false }).eq("id", tx.id);
  if (error) throw error;
  await supabase.from("merchant_memory").upsert({ family_id: familyId, merchant_key: merchantKey(tx.merchant_raw), bucket, updated_at: new Date().toISOString() }, { onConflict: "family_id,merchant_key" });
  await refreshEstimate(card);
}

export const lineDiff = (chase: Partial<Lines>, est: Partial<Lines>, k: LineKey) => (chase[k] ?? 0) - (est[k] ?? 0);

export type { MatchInput, MatchedCredit };

/** Answer "which credit is this?": remember the label for the family, then recount so older lines match too. */
export async function assignCredit(card: Card, familyId: string, key: string, line: MatchInput) {
  if (key !== NOT_PERK && !getProduct(card.product).credits.some((r) => r.key === key)) throw new Error("Unknown credit");
  const { error } = await supabase.from("credit_label_memory").upsert(
    { family_id: familyId, label_key: labelKey(line.description), credit_key: key, updated_at: new Date().toISOString() },
    { onConflict: "family_id,label_key" },
  );
  if (error) throw error;
  if (key !== NOT_PERK) await syncCredits(card);
}

const pointsDate = (d: string) => Number(d.slice(8, 10));

/** Available vs pending for display only; totals elsewhere still use available + pending. */
export async function loadPointsSplit(card: Card, today: string) {
  const [{ data: st }, { data: snaps }] = await Promise.all([
    supabase.from("statements").select("period_end,new_balance").eq("card_id", card.id).order("period_end", { ascending: false }).limit(1),
    supabase.from("points_snapshots").select("*").eq("card_id", card.id).eq("is_estimate", false).order("recorded_at", { ascending: false }).limit(1),
  ]);
  const stmt = st?.[0]; const snap = snaps?.[0];
  const snapDate = snap ? snap.as_of_date ?? localDate(snap.recorded_at) : null;
  const closeDay = pointsDate(stmt?.period_end ?? card.card_open_date);
  let base;
  if (stmt?.new_balance != null && (!snapDate || snap?.source === "statement" || snapDate <= stmt.period_end)) base = { available: stmt.new_balance, pending: 0, asOf: stmt.period_end, fromStatement: true };
  else if (snap && snapDate) base = { available: snap.available ?? snap.balance, pending: snap.available != null ? snap.pending ?? 0 : 0, asOf: snapDate, fromStatement: false };
  else return null;
  const txs = (await loadTx(card.id)).map(toEst);
  return splitPoints(base, txs, closeDay, today, card.product);
}
