// Pure: automatic credit usage per (credit_key, period_start) from matched credit lines.
import { currentPeriod, fullValue, getProduct, parseISO, toISO } from "./benefits";
import { creditKeyFor, txKind, type LabelMemory } from "./points";
import { unlockWindows, type SpendUnlock } from "./spend-unlocks";

export interface CreditLine { date: string; merchant_raw: string; amount: number | string; tx_type: string | null }

export function autoCreditAmounts(card: { product: string; card_open_date: string }, txs: CreditLine[], memory?: LabelMemory, unlocks: SpendUnlock[] = []) {
  const rules = getProduct(card.product).credits;
  const sums = new Map<string, { key: string; start: string; amount: number }>();
  for (const t of [...txs].sort((a, b) => a.date.localeCompare(b.date))) {
    if (txKind(t.tx_type ?? "") !== "credit") continue;
    const rule = rules.find((r) => r.key === creditKeyFor(t.merchant_raw, memory));
    if (!rule) continue; // e.g. "southwest" until its rule exists
    if (rule.reset === "spend_unlock") {
      let remaining = Math.abs(Number(t.amount));
      for (const w of unlockWindows(unlocks).filter((w) => w.start <= t.date && w.end >= t.date)) {
        const id = `${rule.key}|${w.start}`;
        const cur = sums.get(id) ?? { key: rule.key, start: w.start, amount: 0 };
        const applied = Math.min(remaining, Math.max(0, rule.amount - cur.amount));
        if (applied > 0) { cur.amount = Math.round((cur.amount + applied) * 100) / 100; sums.set(id, cur); remaining = Math.round((remaining - applied) * 100) / 100; }
        if (remaining <= 0) break;
      }
      continue;
    }
    const start = toISO(currentPeriod(rule.reset, card.card_open_date, parseISO(t.date), rule.expiresOn).start);
    const id = `${rule.key}|${start}`;
    const cur = sums.get(id) ?? { key: rule.key, start, amount: 0 };
    cur.amount += Math.abs(Number(t.amount));
    sums.set(id, cur);
  }
  for (const s of sums.values()) {
    const rule = rules.find((r) => r.key === s.key);
    if (!rule) continue;
    s.amount = Math.min(fullValue(rule), Math.round(s.amount * 100) / 100);
  }
  return sums;
}

/** What the app shows: a hand-entered value wins, else the automatic one. */
export const effectiveUsed = (u: { manual_amount: number | string | null; auto_amount: number | string }) =>
  u.manual_amount != null ? Number(u.manual_amount) : Number(u.auto_amount);
