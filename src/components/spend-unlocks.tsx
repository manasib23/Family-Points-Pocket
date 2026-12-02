import { useState, type ReactNode } from "react";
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
import { InfoDot } from "./info-dot";

const DOLLAR_KEYS = ["southwest", "shops"];
const STATUS_KEYS = ["hyatt_explorist", "ihg_diamond", "swa_alist"];
const goodThrough = (end: string) => `Dec 31, ${end.slice(0, 4)}`;

export function SpendUnlocks({ cards, d, onEdit }: { cards: Card[]; d: FamilyData; onEdit: (cell: { card: Card; rule: CreditRule }) => void }) {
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

  const shown = (key: string) => reserve.filter((c) => !isHidden(d, c.id, key));
  type Line = { id: string; name: string; sub: string; value: string; cell: (card: Card) => ReactNode };
  const lines: Line[] = [];

  // Progress toward $75K this year, per card.
  lines.push({
    id: "progress", name: `$75K spend in ${currentYear}`, sub: "Purchases count. Returns don't lower your progress.", value: "",
    cell: (card) => {
      const data = d.spend.get(card.id);
      const s = spendStatus(data?.txs ?? [], currentYear, data?.stored ?? [], today);
      if (s.status === "unlocked") return <span className="text-sm font-bold text-good">Unlocked ✓</span>;
      if (s.status === "close_call") return <div className="space-y-1.5">
        <span className="block text-sm font-semibold text-warn">Too close to call</span>
        <button disabled={busy === card.id} onClick={() => confirmThisYear(card)} className="h-9 rounded-md bg-[#ebeef4] px-3 text-sm font-semibold text-[#3a4a66] disabled:opacity-60">Chase shows unlocked</button>
      </div>;
      return <div>
        <span className="flex items-center gap-1.5 text-sm font-medium"><Lock className="size-3.5 shrink-0" aria-hidden /> {money(Math.floor(s.total))} / $75,000</span>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#e6eaf0]" role="progressbar" aria-label={`${cardLabel(card, d)} yearly spend`} aria-valuemin={0} aria-valuemax={75000} aria-valuenow={Math.min(75000, s.total)}>
          <div className="h-full rounded-full bg-good" style={{ width: `${Math.min(100, s.total / 750)}%` }} />
        </div>
        <span className="mt-1 block text-xs text-muted-foreground">{s.daysLeft} day{s.daysLeft === 1 ? "" : "s"} left · <button className="text-primary underline" onClick={() => { setSelected(card); setYear(String(currentYear)); setDate(""); }}>Confirm from Chase</button></span>
      </div>;
    },
  });

  // Dollar credits: one row per credit per unlock year.
  for (const key of DOLLAR_KEYS) {
    const cardsForKey = shown(key);
    if (!cardsForKey.length) continue;
    const base = baseRules.find((r) => r.key === key)!;
    const years = [...new Set(cardsForKey.flatMap((c) => rulesFor(c, key).map((r) => r.unlockYear!)))].sort();
    for (const y of years) lines.push({
      id: `${key}:${y}`, name: `${base.name} · ${y} unlock`, sub: `Good through Dec 31, ${y + 1}`, value: money(base.amount),
      cell: (card) => {
        const rule = rulesFor(card, key).find((r) => r.unlockYear === y);
        if (!rule || isHidden(d, card.id, key)) return <Locked card={card} keyName={key} year={y} />;
        const st = creditState(card, rule, d.usage);
        const full = fullValue(rule);
        const u = usageStatus(st.used, full);
        return <button type="button" onClick={() => onEdit({ card, rule })} title="Click to edit" className="block w-full rounded-md text-left hover:bg-muted/60">
          <span className={`text-sm ${u === "used" ? "font-bold text-good" : u === "partial" ? "font-medium" : "text-muted-foreground"}`}>{usedMoney(st.used)} / {money(full)}</span>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#e6eaf0]" role="progressbar" aria-valuenow={st.used} aria-valuemax={full}>
            <div className="h-full rounded-full bg-good" style={{ width: `${Math.min(100, (st.used / full) * 100)}%` }} />
          </div>
        </button>;
      },
    });
    if (!years.length) lines.push({ id: key, name: base.name, sub: "Unlocks after $75K spend", value: money(base.amount), cell: (card) => <Locked card={card} keyName={key} /> });
  }

  // Status perks: same On / Activate buttons as Turn-on perks.
  for (const key of STATUS_KEYS) {
    if (!shown(key).length) continue;
    const base = baseRules.find((r) => r.key === key)!;
    lines.push({
      id: key, name: base.name, sub: "Activate once in the Chase app", value: "",
      cell: (card) => {
        const rule = rulesFor(card, key).at(-1);
        if (!rule || isHidden(d, card.id, key)) return <Locked card={card} keyName={key} />;
        const on = creditState(card, rule, d.usage).left <= 0;
        return <button disabled={busy === card.id + rule.key} onClick={() => toggle(card, rule, !on)} aria-pressed={on} title={`Good through ${goodThrough(rule.expiresOn ?? `${rule.unlockYear! + 1}-12-31`)}`}
          className={`h-9 rounded-md px-3 text-sm font-semibold disabled:opacity-60 ${on ? "bg-good-soft text-good" : "bg-[#ebeef4] text-[#3a4a66]"}`}>
          {on ? "On ✓" : "Activate"}
        </button>;
      },
    });
  }

  function Locked({ card, keyName, year }: { card: Card; keyName: string; year?: number }) {
    if (isHidden(d, card.id, keyName)) return <span className="text-muted-foreground">—</span>;
    // A past spend year can't be earned any more.
    if (year !== undefined && year < currentYear)
      return <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">Not earned <InfoDot text={`This came from spending $75K in ${year}. If Chase shows you have it, use Confirm from Chase.`} /></span>;
    const text = `Unlocks after ${cardLabel(card, d)} spends $75K on this card in a calendar year. See the progress row above.`;
    return <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">Locked <InfoDot text={text} /></span>;
  }

  const cols = `minmax(220px, 2fr) repeat(${reserve.length}, minmax(130px, 1fr)) 80px`;
  return <section className="space-y-2.5">
    <div>
      <h2 className="text-xl">$75K spend perks</h2>
      <p className="text-[15px] text-muted-foreground">Spend $75K on one Reserve in a calendar year. Each unlock lasts through the next year.</p>
    </div>
    <div className="tile overflow-x-auto md:overflow-visible">
      <div style={{ minWidth: 220 + reserve.length * 130 + 80 + 48 }}>
        <div className="grid items-center gap-3 rounded-t-2xl border-b bg-[#f7f9fb] px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground" style={{ gridTemplateColumns: cols }}>
          <span>Credit</span>
          {reserve.map((c) => <span key={c.id} className="truncate">{cardLabel(c, d)}</span>)}
          <span className="text-right">Value</span>
        </div>
        {lines.map((line) => (
          <div key={line.id} className="grid items-center gap-3 border-b px-5 py-3.5 last:border-b-0" style={{ gridTemplateColumns: cols }}>
            <div className="min-w-0">
              <p className="font-semibold leading-snug">{line.name}</p>
              <p className="text-sm text-muted-foreground">{line.sub}</p>
            </div>
            {reserve.map((c) => <div key={c.id} className="min-w-0 pr-2">{line.cell(c)}</div>)}
            <span className="text-right font-bold">{line.value}</span>
          </div>
        ))}
      </div>
    </div>
    <Dialog open={selected !== null} onOpenChange={(open) => { if (!open && !busy) setSelected(null); }}><DialogContent><DialogHeader><DialogTitle>Confirm your Chase unlock</DialogTitle></DialogHeader>
      <label className="text-lg">Spend year<input aria-label="Spend year" type="number" min={2000} max={currentYear} className={bigInput} value={year} onChange={(e) => { setYear(e.target.value); setDate(""); }} /></label>
      <label className="text-lg">Unlocked on (optional)<input aria-label="Unlocked on" type="date" min={`${year}-01-01`} max={Number(year) === currentYear ? today : `${year}-12-31`} className={bigInput} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <p className="text-base text-muted-foreground">Confirm only if Chase shows the perks unlocked. If you don't know the date, we'll use January 1 of that year.</p>
      <Button disabled={busy === "dialog"} className="min-h-14 text-lg" onClick={confirm}>{busy === "dialog" ? "Saving…" : "Chase shows this unlocked"}</Button>
    </DialogContent></Dialog>
  </section>;
}
