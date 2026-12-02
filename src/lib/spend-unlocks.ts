import { getProduct, parseISO, type CreditRule } from "./benefits";

export interface SpendTx { date: string; amount: number | string; tx_type: string | null }
export interface SpendUnlock { card_id: string; year: number; unlocked_on: string | null; source: string }
export interface UnlockWindow { year: number; start: string; end: string }
export function yearlySpend(txs: SpendTx[], year: number) {
  let cents = 0;
  let unlockedOn: string | null = null;
  const sales = txs.filter((t) => t.tx_type?.toLowerCase() === "sale" && t.date.slice(0, 4) === String(year)).sort((a, b) => a.date.localeCompare(b.date));
  for (const t of sales) {
    cents += Math.round(Math.abs(Number(t.amount)) * 100);
    if (cents >= 7500000 && unlockedOn === null) unlockedOn = t.date;
  }
  return { total: cents / 100, unlockedOn };
}
export function spendStatus(txs: SpendTx[], year: number, unlocks: SpendUnlock[], today: string) {
  const spend = yearlySpend(txs, year);
  const confirmed = unlocks.find((u) => u.year === year && u.source === "user");
  const close = today.slice(0, 7) === `${year}-12` && spend.total >= 70000 && spend.total <= 76000;
  const status = confirmed ? "unlocked" : close ? "close_call" : spend.total >= 75000 ? "unlocked" : "in_progress";
  return { ...spend, unlockedOn: confirmed ? confirmed.unlocked_on : spend.unlockedOn, status, daysLeft: Math.max(0, Math.ceil((parseISO(`${year + 1}-01-01`).getTime() - parseISO(today).getTime()) / 86400000)) };
}
export function resolveUnlocks(cardId: string, txs: SpendTx[], stored: SpendUnlock[], today: string): SpendUnlock[] {
  const years = new Set(txs.map((t) => Number(t.date.slice(0, 4))));
  const result = stored.filter((u) => u.source === "user");
  for (const year of years) {
    if (result.some((u) => u.year === year)) continue;
    const s = spendStatus(txs, year, stored, today);
    if (s.status === "unlocked" && s.unlockedOn) result.push({ card_id: cardId, year, unlocked_on: s.unlockedOn, source: "calculated" });
  }
  return result.sort((a, b) => a.year - b.year);
}
export function unlockWindows(unlocks: SpendUnlock[]): UnlockWindow[] {
  return unlocks.map((u) => ({ year: u.year, start: u.unlocked_on ?? `${u.year}-01-01`, end: `${u.year + 1}-12-31` })).sort((a, b) => a.year - b.year);
}
export function expandedCredits(product: string, unlocks: SpendUnlock[], today: string): CreditRule[] {
  const windows = unlockWindows(unlocks).filter((w) => w.start <= today && w.end >= today);
  return getProduct(product).credits.flatMap((r) => {
    if (r.key === "ihg" && windows.length) return [];
    if (r.reset !== "spend_unlock") return [r];
    return windows.map((w) => ({ ...r, windowStart: w.start, expiresOn: w.end, unlockYear: w.year }));
  });
}
export type SouthwestAnswer = "through_this" | "next_in_use" | "next_locked" | "not_sure";
/** Years to save as user-confirmed unlocks from the Chase Benefits Southwest card picker. */
export function southwestUnlockYears(answers: SouthwestAnswer[], today: string): number[] {
  const thisYear = Number(today.slice(0, 4));
  const years: number[] = [];
  if (answers.includes("through_this")) years.push(thisYear - 1);
  if (answers.includes("next_in_use")) years.push(thisYear);
  return years;
}
