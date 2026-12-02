import { useState } from "react";
import { toast } from "sonner";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { cardCredits, cardLabel, creditState, isHidden, saveUsage, useRefreshFamily, type Card, type FamilyData } from "@/lib/family-data";
import { fullValue, getProduct, money, usageStatus, usedMoney, type CreditRule } from "@/lib/benefits";
import { localDate } from "@/lib/points";
import { spendStatus } from "@/lib/spend-unlocks";
import { syncCredits } from "@/lib/activity";
import { bigInput } from "./page";

const barColor = { used: "bg-good", partial: "bg-good", unused: "bg-muted-foreground/30" };
const textColor = { used: "text-good", partial: "text-foreground", unused: "text-muted-foreground" };
const DOLLAR_KEYS = ["southwest", "shops"];
const STATUS_KEYS = ["hyatt_explorist", "ihg_diamond", "swa_alist"];
const goodThrough = (end: string) => `Dec 31, ${end.slice(0, 4)}`;

export function SpendUnlocks({ cards, d }: { cards: Card[]; d: FamilyData }) {
  const today = localDate();
  const currentYear = Number(today.slice(0, 4));
  const [selected, setSelected] = useState<Card | null>(null);
  const [year, setYear] = useState(String(currentYear));
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const refresh = useRefreshFamily();
  const reserve = cards.filter((c) => getProduct(c.product).id === "sapphire_reserve");
  const baseRules = getProduct("sapphire_reserve").credits;
  const rulesFor = (card: Card, key: string) => cardCredits(card, d, today).filter((r) => r.key === key && r.unlockYear !== undefined).sort((a, b) => a.unlockYear! - b.unlockYear!);

  async function confirmThisYear(card: Card) {
    setBusy(card.id);
    try {
      const r = await supabase.from("spend_unlocks").upsert({ card_id: card.id, year: currentYear, unlocked_on: null, source: "user" }, { onConflict: "card_id,year" });
      if (r.error) throw r.error;
      await syncCredits(card);
      await refresh();
      toast.success("Unlock confirmed");
    } catch { toast.error("Couldn't save. Please try again."); }
    finally { setBusy(null); }
  }
  async function confirm() {
    if (!selected) return;
    const y = Number(year);
    if (!Number.isInteger(y) || y < 2000 || y > currentYear || (date && (Number(date.slice(0, 4)) !== y || date > today))) return void toast.error("Choose a past or current year and a date in that year.");
    setBusy("dialog");
    try {
      const result = await supabase.from("spend_unlocks").upsert({ card_id: selected.id, year: y, unlocked_on: date || null, source: "user" }, { onConflict: "card_id,year" });
      if (result.error) throw result.error;
      await syncCredits(selected);
      await refresh();
      setSelected(null);
      toast.success("Unlock confirmed");
    } catch { toast.error("Couldn't save. Please try again."); }
    finally { setBusy(null); }
  }
  async function toggle(card: Card, rule: CreditRule, on: boolean) {
    const s = creditState(card, rule, d.usage);
    setBusy(card.id + rule.key);
    try { await saveUsage(card.id, rule.key, s.periodStart, on ? 1 : 0); await refresh(); }
    catch { toast.error("Couldn't save. Please try again."); }
    finally { setBusy(null); }
  }
  if (!reserve.length) return null;

  const statusRows = STATUS_KEYS.map((key) => ({
    rule: baseRules.find((r) => r.key === key)!,
    cells: reserve.filter((c) => !isHidden(d, c.id, key)).map((card) => ({ card, rule: rulesFor(card, key).at(-1) })).filter((c): c is { card: Card; rule: CreditRule } => !!c.rule),
  })).filter((r) => r.cells.length);

  return <section className="space-y-4">
    <div>
      <h2 className="text-2xl">$75K spend perks</h2>
      <p className="text-base text-muted-foreground">Spend $75K on one Reserve in a calendar year. Each unlock lasts through the next year.</p>
    </div>
    {DOLLAR_KEYS.map((key) => {
      const base = baseRules.find((r) => r.key === key)!;
      const shown = reserve.filter((c) => !isHidden(d, c.id, key));
      if (!shown.length) return null;
      return <div key={key} className="tile p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-xl">{base.name}</h3>
          <span className="text-lg font-bold">{money(base.amount)}</span>
        </div>
        <div className={`mt-3 grid gap-3 ${shown.length > 1 ? "sm:grid-cols-2" : ""}`}>
          {shown.map((card) => {
            const data = d.spend.get(card.id);
            const s = spendStatus(data?.txs ?? [], currentYear, data?.stored ?? [], today);
            const windows = rulesFor(card, key);
            return <div key={card.id} className="space-y-2 rounded-2xl border border-border p-3">
              <span className="text-lg font-bold">{cardLabel(card, d)}</span>
              {windows.map((rule) => {
                const st = creditState(card, rule, d.usage);
                const full = fullValue(rule);
                const u = usageStatus(st.used, full);
                return <div key={rule.unlockYear}>
                  <p className={`text-lg font-bold ${textColor[u]}`}>Earned {rule.unlockYear} · through {rule.unlockYear! + 1} — {usedMoney(st.used)} of {money(full)} used</p>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={st.used} aria-valuemax={full}>
                    <div className={`h-full ${barColor[u]}`} style={{ width: `${Math.max(u === "unused" ? 100 : 0, Math.min(100, (st.used / full) * 100))}%`, opacity: u === "unused" ? 0.35 : 1 }} />
                  </div>
                  <p className="mt-1 text-base">Good through {goodThrough(rule.expiresOn ?? `${rule.unlockYear! + 1}-12-31`)}</p>
                </div>;
              })}
              {s.status === "in_progress" && <div>
                <p className="flex items-center gap-2 text-lg font-bold"><Lock className="size-5 shrink-0" /> {money(Math.floor(s.total))} of $75,000 spent in {currentYear}</p>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`${cardLabel(card, d)} yearly spend`} aria-valuemin={0} aria-valuemax={75000} aria-valuenow={Math.min(75000, s.total)}><div className="h-full bg-primary" style={{ width: `${Math.min(100, s.total / 750)}%` }} /></div>
                <p className="mt-1 text-base">{money(Math.ceil(75000 - s.total))} to go · {s.daysLeft} day{s.daysLeft === 1 ? "" : "s"} left</p>
                <p className="text-sm text-muted-foreground">Purchases count toward $75K. Returns don't lower your progress.</p>
              </div>}
              {s.status === "close_call" && <div className="space-y-2 rounded-xl bg-warn-soft p-3">
                <p className="text-base font-bold text-warn">Too close to call. Check the Southwest credit on your Chase Benefits page.</p>
                <Button disabled={busy === card.id} className="min-h-12 w-full whitespace-normal text-lg" onClick={() => confirmThisYear(card)}>Chase shows I unlocked it</Button>
              </div>}
              {key === "southwest" && <button className="text-base text-primary underline" onClick={() => { setSelected(card); setYear(String(currentYear)); setDate(""); }}>Confirm an unlock from Chase</button>}
            </div>;
          })}
        </div>
      </div>;
    })}
    {statusRows.map((row) => <div key={row.rule.key} className="tile p-4">
      <h3 className="text-xl">{row.rule.name}</h3>
      <ul className="mt-2 divide-y divide-border">
        {row.cells.map(({ card, rule }) => {
          const on = creditState(card, rule, d.usage).left <= 0;
          return <li key={card.id} className="flex min-h-14 items-center justify-between gap-3 py-1">
            <span className="min-w-0"><span className="block text-lg">{cardLabel(card, d)}</span><span className="block text-sm text-muted-foreground">Good through {goodThrough(rule.expiresOn ?? `${rule.unlockYear! + 1}-12-31`)}</span></span>
            <button disabled={busy === card.id + rule.key} onClick={() => toggle(card, rule, !on)} aria-pressed={on}
              className={`h-12 min-w-32 shrink-0 rounded-xl border-2 px-4 text-lg font-bold ${on ? "border-good/30 bg-good-soft text-good" : "border-warn/30 bg-warn-soft text-warn"}`}>
              {on ? "On ✓" : "Turn on"}
            </button>
          </li>;
        })}
      </ul>
    </div>)}
    <Dialog open={selected !== null} onOpenChange={(open) => { if (!open && !busy) setSelected(null); }}><DialogContent><DialogHeader><DialogTitle>Confirm your Chase unlock</DialogTitle></DialogHeader>
      <label className="text-lg">Spend year<input aria-label="Spend year" type="number" min={2000} max={currentYear} className={bigInput} value={year} onChange={(e) => { setYear(e.target.value); setDate(""); }} /></label>
      <label className="text-lg">Unlocked on (optional)<input aria-label="Unlocked on" type="date" min={`${year}-01-01`} max={Number(year) === currentYear ? today : `${year}-12-31`} className={bigInput} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <p className="text-base text-muted-foreground">Confirm only if Chase shows the perks unlocked. If you don't know the date, we'll use January 1 of that year.</p>
      <Button disabled={busy === "dialog"} className="min-h-14 text-lg" onClick={confirm}>{busy === "dialog" ? "Saving…" : "Chase shows this unlocked"}</Button>
    </DialogContent></Dialog>
  </section>;
}
