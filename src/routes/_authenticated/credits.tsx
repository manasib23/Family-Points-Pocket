import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, HelpCircle, SlidersHorizontal, Upload, X } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { SpendUnlocks } from "@/components/spend-unlocks";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader, WithFamily, bigButton, bigInput } from "@/components/page";
import { cardCredits, isHidden, cardLabel, firstName, creditState, saveUsage, resetUsage, useRefreshFamily, type Card, type FamilyData } from "@/lib/family-data";
import { creditSection, fullValue, getProduct, isAvailable, todayUTC, RESET_LABEL, money, usedMoney, niceDate, usageStatus, type CreditRule, type CreditSection } from "@/lib/benefits";

export const Route = createFileRoute("/_authenticated/credits")({
  head: () => ({
    meta: [
      { title: "Credits — Family Card Perks" },
      { name: "description", content: "Chase credits, monthly app credits and turn-on perks for each person." },
      { property: "og:title", content: "Credits — Family Card Perks" },
      { property: "og:description", content: "Chase credits, monthly app credits and turn-on perks for each person." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <WithFamily>{(d) => <CreditsScreen d={d} />}</WithFamily>,
});

type Cell = { card: Card; rule: CreditRule };
type Row = { key: string; rule: CreditRule; cells: Cell[] };

const barColor = { used: "bg-good", partial: "bg-warn", unused: "bg-bad" };
const textColor = { used: "text-good", partial: "text-warn", unused: "text-bad" };
const DAY = 86_400_000;
const lastDay = (end: Date) => new Date(end.getTime() - DAY);
const monthDay = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const HELP_KEY = "creditsHelpHidden";

function resetText(rule: CreditRule, end: Date) {
  if (rule.reset === "spend_unlock") return `Ends ${niceDate(lastDay(end))}`;
  if (rule.reset === "one_time") return rule.expiresOn ? `Ends ${niceDate(rule.expiresOn)}` : "One time";
  return `Resets ${monthDay(lastDay(end))}`;
}

function CreditsScreen({ d }: { d: FamilyData }) {
  const [sel, setSel] = useState<Cell | null>(null);
  const [customize, setCustomize] = useState(false);
  const [person, setPerson] = useState<string>("all");
  const [help, setHelp] = useState(false);
  useEffect(() => { setHelp(localStorage.getItem(HELP_KEY) !== "1"); }, []);
  const hideHelp = () => { localStorage.setItem(HELP_KEY, "1"); setHelp(false); };

  const today = todayUTC();
  const peopleWithCards = d.members.filter((m) => d.cards.some((c) => c.member_id === m.id));
  const cards = person === "all" ? d.cards : d.cards.filter((c) => c.member_id === person);
  const sections: Record<CreditSection, Row[]> = { chase: [], app: [], perk: [] };
  for (const card of cards)
    for (const rule of cardCredits(card, d)) {
      if (rule.reset === "spend_unlock" || !isAvailable(rule, today) || isHidden(d, card.id, rule.key)) continue;
      const list = sections[creditSection(rule)];
      const key = rule.key + (rule.unlockYear === undefined ? "" : `:${rule.unlockYear}`);
      let row = list.find((r) => r.key === key);
      if (!row) list.push((row = { key, rule, cells: [] }));
      row.cells.push({ card, rule });
    }

  return (
    <>
      <div className="flex items-start justify-between pr-5">
        <PageHeader title="Credits" subtitle="What each person has used" />
        <button onClick={() => setHelp(true)} aria-label="How this works" className="mt-8 flex size-12 items-center justify-center rounded-full text-primary">
          <HelpCircle className="size-8" />
        </button>
      </div>
      <div className="space-y-4 px-5 pb-4">
        {help && (
          <div className="relative rounded-3xl border border-primary/20 bg-secondary p-5">
            <button onClick={hideHelp} aria-label="Hide how this works" className="absolute right-3 top-3 flex size-10 items-center justify-center rounded-full"><X className="size-6" /></button>
            <h2 className="text-xl">How this works</h2>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-lg leading-snug">
              <li>Chase credits update automatically when you upload a Chase statement (CSV or PDF). Upload each month to stay current.</li>
              <li>DoorDash and Lyft credits live in those apps, so check there and tap Used. These reset on the 1st.</li>
              <li>Turn-on perks just need to be activated once in the Chase app, then checked off here.</li>
              <li>Points on the Home page are estimates. Update them whenever you check Chase.</li>
            </ul>
          </div>
        )}
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Whose credits">
          {[{ id: "all", label: "Everyone" }, ...peopleWithCards.map((m) => ({ id: m.id, label: firstName(m.name) }))].map((p) => (
            <button key={p.id} role="tab" aria-selected={person === p.id} onClick={() => setPerson(p.id)}
              className={`h-12 shrink-0 rounded-full px-5 text-lg font-bold ${person === p.id ? "bg-primary text-primary-foreground" : "border border-input bg-card text-foreground"}`}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Link to="/activity" className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-primary text-lg font-bold text-primary-foreground">
            <Upload className="size-5" /> Upload statement
          </Link>
          <button onClick={() => setCustomize(true)} className="flex h-14 items-center justify-center gap-2 rounded-2xl border-2 border-primary/30 bg-card text-lg font-bold text-primary">
            <SlidersHorizontal className="size-5" /> Show/hide{d.hidden.size > 0 ? ` (${d.hidden.size})` : ""}
          </button>
        </div>
      </div>

      <div className="space-y-8 px-5">
        {sections.chase.length > 0 && (
          <section className="space-y-4">
            <SectionHead title="Chase credits" note="Updated automatically from your statements" />
            {sections.chase.map((row) => <ChaseTile key={row.key} row={row} d={d} wide={person === "all"} onEdit={setSel} />)}
          </section>
        )}
        <SpendUnlocks cards={cards} d={d} />
        {sections.app.length > 0 && (
          <section className="space-y-3">
            <SectionHead title="Monthly app credits" note="Check in the partner's app, then tap Used" />
            {sections.app.map((row) => <AppRow key={row.key} row={row} d={d} />)}
          </section>
        )}
        {sections.perk.length > 0 && <PerkSection rows={sections.perk} d={d} />}
      </div>
      <UsageDialog sel={sel} d={d} onClose={() => setSel(null)} />
      <CustomizeDialog open={customize} d={d} onClose={() => setCustomize(false)} />
    </>
  );
}

function SectionHead({ title, note }: { title: string; note: string }) {
  return (
    <div>
      <h2 className="text-2xl">{title}</h2>
      <p className="text-base text-muted-foreground">{note}</p>
    </div>
  );
}

function ChaseTile({ row, d, wide, onEdit }: { row: Row; d: FamilyData; wide: boolean; onEdit: (c: Cell) => void }) {
  const r0 = row.rule;
  return (
    <div className="tile p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xl">{r0.name}{r0.unlockYear === undefined ? "" : ` · ${r0.unlockYear} unlock`}</h3>
        <span className="text-lg font-bold">{money(r0.amount)}</span>
      </div>
      <p className="text-base text-muted-foreground">
        {RESET_LABEL[r0.reset]}{r0.reset === "half_year" ? " (Jan–Jun, Jul–Dec)" : ""}
      </p>
      <div className={`mt-3 grid gap-3 ${wide && row.cells.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
        {row.cells.map((cell) => {
          const s = creditState(cell.card, cell.rule, d.usage);
          const full = fullValue(cell.rule);
          const st = usageStatus(s.used, full);
          const up = d.lastUpload.get(cell.card.id);
          return (
            <div key={cell.card.id} className="rounded-2xl border border-border p-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold">{cardLabel(cell.card, d)}</span>
                <button onClick={() => onEdit(cell)} className="text-base text-primary underline">Edit</button>
              </div>
              <p className={`text-lg font-bold ${textColor[st]}`}>{usedMoney(s.used)} of {money(full)} used</p>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={s.used} aria-valuemax={full}>
                <div className={`h-full ${barColor[st]}`} style={{ width: `${Math.max(st === "unused" ? 100 : 0, Math.min(100, (s.used / full) * 100))}%`, opacity: st === "unused" ? 0.35 : 1 }} />
              </div>
              <p className="mt-1 text-base">{resetText(cell.rule, s.end)}</p>
              <p className="text-sm text-muted-foreground">{up ? `Updated from statement · ${niceDate(up)}` : "Upload a statement to track this"}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const APP_TAG: Record<string, string> = { doordash: "Check in DoorDash app", lyft: "Check in Lyft app (Promos)" };

function AppRow({ row, d }: { row: Row; d: FamilyData }) {
  const refresh = useRefreshFamily();
  const [busy, setBusy] = useState<string | null>(null);
  const first = creditState(row.cells[0]!.card, row.rule, d.usage);
  async function toggle(cell: Cell, used: boolean) {
    const s = creditState(cell.card, cell.rule, d.usage);
    setBusy(cell.card.id);
    try { await saveUsage(cell.card.id, cell.rule.key, s.periodStart, used ? fullValue(cell.rule) : 0); await refresh(); }
    catch { toast.error("Couldn't save. Please try again."); }
    finally { setBusy(null); }
  }
  return (
    <div className="tile p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-xl">{row.rule.name} · {money(row.rule.amount)}/mo</h3>
        <span className="text-base text-muted-foreground">{first.daysLeft} day{first.daysLeft === 1 ? "" : "s"} left</span>
      </div>
      <span className="mt-1 inline-block rounded-full bg-secondary px-3 py-0.5 text-sm font-bold text-secondary-foreground">{APP_TAG[row.key] ?? "Check in the partner app"}</span>
      {row.key === "doordash" && <p className="mt-1 text-sm text-muted-foreground">Also includes 2 × $10 grocery/essentials promos each month (not tracked here). Requires DashPass.</p>}
      <ul className="mt-2 divide-y divide-border">
        {row.cells.map((cell) => {
          const used = creditState(cell.card, cell.rule, d.usage).left <= 0;
          return (
            <li key={cell.card.id} className="flex min-h-14 items-center justify-between gap-3 py-1">
              <span className="text-lg">{cardLabel(cell.card, d)}</span>
              <button disabled={busy === cell.card.id} onClick={() => toggle(cell, !used)} aria-pressed={used}
                className={`h-12 min-w-28 rounded-xl border-2 px-4 text-lg font-bold ${used ? "border-good/30 bg-good-soft text-good" : "border-bad/30 bg-bad-soft text-bad"}`}>
                {used ? "Used ✓" : "Not yet"}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PerkSection({ rows, d }: { rows: Row[]; d: FamilyData }) {
  const refresh = useRefreshFamily();
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const isOn = (c: Cell) => creditState(c.card, c.rule, d.usage).left <= 0;
  const allOn = rows.every((r) => r.cells.every(isOn));
  async function toggle(cell: Cell, on: boolean) {
    const s = creditState(cell.card, cell.rule, d.usage);
    setBusy(cell.card.id + cell.rule.key);
    try { await saveUsage(cell.card.id, cell.rule.key, s.periodStart, on ? 1 : 0); await refresh(); }
    catch { toast.error("Couldn't save. Please try again."); }
    finally { setBusy(null); }
  }
  if (allOn && !open)
    return (
      <button onClick={() => setOpen(true)} className="flex min-h-14 w-full items-center gap-2 rounded-2xl bg-good-soft px-4 text-lg font-bold text-good">
        <CheckCircle2 className="size-6" /> All perks turned on ✓
      </button>
    );
  return (
    <section className="space-y-3">
      <SectionHead title="Turn on once" note="Nothing to use up — just activate in the Chase app" />
      {rows.map((row) => (
        <div key={row.key} className="tile p-4">
          <h3 className="text-xl">{row.rule.name}{row.rule.unlockYear === undefined ? "" : ` · ${row.rule.unlockYear} unlock`}</h3>
          {row.rule.expiresOn && <p className="text-base text-muted-foreground">Ends {niceDate(row.rule.expiresOn)}</p>}
          <ul className="mt-2 divide-y divide-border">
            {row.cells.map((cell) => {
              const on = isOn(cell);
              return (
                <li key={cell.card.id} className="flex min-h-14 items-center justify-between gap-3 py-1">
                  <span className="text-lg">{cardLabel(cell.card, d)}</span>
                  <button disabled={busy === cell.card.id + cell.rule.key} onClick={() => toggle(cell, !on)} aria-pressed={on}
                    className={`h-12 min-w-32 rounded-xl border-2 px-4 text-lg font-bold ${on ? "border-good/30 bg-good-soft text-good" : "border-warn/30 bg-warn-soft text-warn"}`}>
                    {on ? "On ✓" : "Not on yet"}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

function UsageDialog({ sel, d, onClose }: { sel: { card: Card; rule: CreditRule } | null; d: FamilyData; onClose: () => void }) {
  const [partial, setPartial] = useState(false);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshFamily();
  const s = sel ? creditState(sel.card, sel.rule, d.usage) : null;

  async function save(value: number) {
    if (!sel || !s) return;
    setBusy(true);
    try {
      await saveUsage(sel.card.id, sel.rule.key, s.periodStart, Math.min(value, fullValue(sel.rule)));
      toast.success("Saved");
      await refresh();
      close();
    } catch {
      toast.error("Couldn't save. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function reset() {
    if (!sel || !s) return;
    setBusy(true);
    try { await resetUsage(sel.card.id, sel.rule.key, s.periodStart); toast.success("Back to automatic"); await refresh(); close(); }
    catch { toast.error("Couldn't save. Please try again."); }
    finally { setBusy(false); }
  }
  const manual = sel && s ? d.usage.find((u) => u.card_id === sel.card.id && u.credit_key === sel.rule.key && u.period_start === s.periodStart)?.manual_amount ?? null : null;
  function close() {
    setPartial(false);
    setAmount("");
    onClose();
  }

  return (
    <Dialog open={!!sel} onOpenChange={(o) => !o && close()}>
      <DialogContent className="rounded-3xl">
        {sel && s && (
          <>
            <DialogHeader>
              <DialogTitle className="text-2xl">{cardLabel(sel.card, d)}'s {sel.rule.name} credit</DialogTitle>
            </DialogHeader>
            <p className="text-lg">{sel.rule.howTo}</p>
            <p className="text-lg text-muted-foreground">
              {sel.rule.amount ? `${usedMoney(s.used)} of ${money(sel.rule.amount)} used. ` : ""}
              {resetText(sel.rule, s.end)}
            </p>
            {!partial ? (
              <div className="space-y-3">
                <button disabled={busy} onClick={() => save(fullValue(sel.rule))} className={`${bigButton} bg-good text-primary-foreground`}>
                  {sel.rule.amount ? `Used it — all ${money(sel.rule.amount)}` : "Used it / turned on"}
                </button>
                {sel.rule.amount > 0 && <button disabled={busy} onClick={() => setPartial(true)} className={`${bigButton} bg-warn-soft text-foreground`}>
                  Used part of it
                </button>}
                <button disabled={busy} onClick={() => save(0)} className={`${bigButton} bg-muted text-foreground`}>
                  Not used yet
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <label className="block text-lg font-bold">How many dollars were used?</label>
                <input className={bigInput} inputMode="decimal" placeholder="$" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
                <button
                  disabled={busy}
                  onClick={() => {
                    const n = parseFloat(amount.replace(/[^0-9.]/g, ""));
                    if (isNaN(n)) return void toast.error("Please type a number.");
                    save(n);
                  }}
                  className={`${bigButton} bg-primary text-primary-foreground`}
                >
                  Save
                </button>
              </div>
            )}
            {manual != null && (
              <button disabled={busy} onClick={reset} className="mx-auto block min-h-12 text-base font-bold text-primary underline">
                Reset to automatic
              </button>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CustomizeDialog({ open, d, onClose }: { open: boolean; d: FamilyData; onClose: () => void }) {
  const refresh = useRefreshFamily();
  const [busy, setBusy] = useState<string | null>(null);
  async function toggle(card: Card, key: string, show: boolean) {
    setBusy(card.id + key);
    const { error } = show
      ? await supabase.from("hidden_perks").delete().eq("card_id", card.id).eq("credit_key", key)
      : await supabase.from("hidden_perks").insert({ card_id: card.id, credit_key: key });
    setBusy(null);
    if (error) return void toast.error("Couldn't save. Please try again.");
    await refresh();
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto rounded-3xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">Choose which perks to show</DialogTitle>
        </DialogHeader>
        <p className="text-lg text-muted-foreground">Turn off perks you never use. They'll disappear from Credits, Home and Worth it?.</p>
        <div className="space-y-6">
          {d.cards.map((card) => (
            <div key={card.id}>
              <h3 className="text-xl font-bold">{cardLabel(card, d)} <span className="text-base font-normal text-muted-foreground">· {getProduct(card.product).name}</span></h3>
              <ul className="mt-2 divide-y divide-border">
                {getProduct(card.product).credits.map((rule) => {
                  const shown = !isHidden(d, card.id, rule.key);
                  return (
                    <li key={rule.key}>
                      <div className="flex min-h-14 items-center justify-between gap-3 py-2 text-lg">
                        <span>{rule.name}{rule.amount ? ` · ${money(rule.amount)}` : ""}</span>
                        <Switch checked={shown} disabled={busy === card.id + rule.key} onCheckedChange={(v) => toggle(card, rule.key, v)} aria-label={`Show ${rule.name}`} className="scale-125" />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        <button onClick={onClose} className={`${bigButton} bg-primary text-primary-foreground`}>Done</button>
      </DialogContent>
    </Dialog>
  );
}
