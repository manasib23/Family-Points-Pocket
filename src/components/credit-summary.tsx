import { useState } from "react";
import { toast } from "sonner";
import { getProduct, money as fmtMoney, niceDate } from "@/lib/benefits";
import { assignCredit, type MatchInput, type MatchedCredit } from "@/lib/activity";
import type { Card } from "@/lib/family-data";

export function CreditSummary({ card, familyId, found, onDone }: { card: Card; familyId: string; found: { matched: MatchedCredit[]; unmatched: MatchInput[] }; onDone: () => Promise<void> }) {
  const rules = getProduct(card.product).credits.filter((r) => r.amount > 0);
  const name = (k: string) => rules.find((r) => r.key === k)?.name ?? k;
  const [left, setLeft] = useState(found.unmatched);
  async function assign(i: number, key: string) {
    const line = left[i]!;
    try { await assignCredit(card, familyId, key, line); toast.success(key === "not_perk" ? "Got it. We'll skip lines like this." : `Added to ${name(key)}`); setLeft((l) => l.filter((_, j) => j !== i)); await onDone(); }
    catch { toast.error("Couldn't save. Please try again."); }
  }
  const m = found.matched;
  return (
    <div className="space-y-3 rounded-2xl border border-border p-4">
      <p className="text-lg font-bold">
        {m.length ? `Found ${m.length} new credit${m.length === 1 ? "" : "s"}: ${m.map((x) => `${name(x.key)} ${fmtMoney(x.amount)}`).join(", ")}` : "No new Chase credits found in this file."}
      </p>
      {left.length > 0 && (
        <div className="space-y-2">
          <p className="text-lg">We found a credit we don't recognize. Which one is it?</p>
          {left.map((u, i) => (
            <div key={`${u.date}${u.description}${i}`} className="space-y-1">
              <p className="text-base">{niceDate(u.date)} · {u.description} · {fmtMoney(u.amount)}</p>
              <select className="h-12 w-full rounded-xl border border-input bg-card px-3 text-lg" defaultValue="" onChange={(e) => e.target.value && assign(i, e.target.value)}>
                <option value="">Choose a credit…</option>
                {rules.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
                <option value="not_perk">Not a card perk</option>
              </select>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
