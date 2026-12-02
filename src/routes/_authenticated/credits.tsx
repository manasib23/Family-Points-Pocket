import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { HelpCircle, SlidersHorizontal, Upload, X } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { SpendUnlocks } from "@/components/spend-unlocks";
import { InfoDot } from "@/components/info-dot";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { WithFamily, bigButton, bigInput } from "@/components/page";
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

const DAY = 86_400_000;
const lastDay = (end: Date) => new Date(end.getTime() - DAY);
const monthDay = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const HELP_KEY = "creditsHelpHidden";

function resetText(rule: CreditRule, end: Date) {
  if (rule.reset === "spend_unlock") return `Ends ${niceDate(lastDay(end))}`;
  if (rule.reset === "one_time") return rule.expiresOn ? `Ends ${monthDay(new Date(`${rule.expiresOn}T00:00:00Z`))}` : "One time";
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
    <div className="px-5 pb-6 md:px-4">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 pt-8">
        <h1 className="text-3xl">Credits</h1>
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Whose credits">
          {[{ id: "all", label: "Everyone" }, ...peopleWithCards.map((m) => ({ id: m.id, label: firstName(m.name) }))].map((p) => (
            <button key={p.id} role="tab" aria-selected={person === p.id} onClick={() => setPerson(p.id)}
              className={`h-10 shrink-0 rounded-full px-4 font-semibold ${person === p.id ? "bg-primary text-primary-foreground" : "border border-input bg-card"}`}>
              {p.label}
            </button>
          ))}
          <button onClick={() => setCustomize(true)} aria-label="Show or hide credits" title="Show or hide credits" className="relative flex size-10 items-center justify-center rounded-full border border-input bg-card text-primary">
            <SlidersHorizontal className="size-5" />
            {d.hidden.size > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">{d.hidden.size}</span>}
          </button>
          <button onClick={() => setHelp(true)} aria-label="How this works" title="How this works" className="flex size-10 items-center justify-center rounded-full border border-input bg-card text-primary">
            <HelpCircle className="size-5" />
          </button>
        </div>
      </div>

      <div className="space-y-6">
        {help && (
          <div className="relative rounded-xl border border-primary/15 bg-secondary p-5">
            <button onClick={hideHelp} aria-label="Hide how this works" className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full"><X className="size-5" /></button>
            <h2 className="text-lg">How this works</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-snug">
              <li>Chase credits update automatically when you upload a Chase statement (CSV or PDF). Upload each month to stay current.</li>
              <li>DoorDash and Lyft credits live in those apps, so check there and mark them Used. These reset on the 1st.</li>
              <li>Turn-on perks just need to be activated once in the Chase app, then marked On here.</li>
              <li>Click any Chase credit amount to fix it by hand.</li>
            </ul>
          </div>
        )}

        <LastUpdated cards={cards} d={d} />

        {sections.chase.length > 0 && (
          <CreditTable title="Chase credits" note="Updated from your statements" rows={sections.chase} cards={cards} d={d}
            cell={(c) => <ProgressCell cell={c} d={d} onEdit={() => setSel(c)} />} />
        )}
        <SpendUnlocks cards={cards} d={d} onEdit={setSel} />
        {sections.app.length > 0 && (
          <CreditTable title="Monthly app credits" note="Check in the partner's app, then mark Used" rows={sections.app} cards={cards} d={d}
            cell={(c) => <ToggleCell cell={c} d={d} kind="app" />} />
        )}
        {sections.perk.length > 0 && (
          <CreditTable title="Turn-on perks" note="Activate once in the Chase app, then mark On" rows={sections.perk} cards={cards} d={d}
            cell={(c) => <ToggleCell cell={c} d={d} kind="perk" />} />
        )}
      </div>
      <UsageDialog sel={sel} d={d} onClose={() => setSel(null)} />
      <CustomizeDialog open={customize} d={d} onClose={() => setCustomize(false)} />
    </div>
  );
}

const STALE_DAYS = 35;

/** Who's up to date: last Chase upload per card, with the Upload button right beside it. */
function LastUpdated({ cards, d }: { cards: Card[]; d: FamilyData }) {
  const now = Date.now();
  return (
    <div className="tile flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3.5">
      <span className="font-semibold">Last updated from Chase</span>
      {cards.map((c) => {
        const up = d.lastUpload.get(c.id);
        const stale = !up || now - new Date(up).getTime() > STALE_DAYS * DAY;
        return (
          <span key={c.id} className={`inline-flex items-center gap-1.5 text-[15px] ${stale ? "text-warn" : "text-muted-foreground"}`}>
            <span className={`size-2 rounded-full ${stale ? "bg-[#d98e04]" : "bg-good"}`} aria-hidden />
            <b className="font-semibold text-foreground">{cardLabel(c, d)}</b> {up ? monthDay(new Date(up)) : "never"}
          </span>
        );
      })}
      <Link to="/activity" className="ml-auto inline-flex h-10 items-center gap-2 rounded-lg bg-[#1f5fbf] px-4 font-semibold text-white">
        <Upload className="size-5" /> Upload statement
      </Link>
    </div>
  );
}

/** One section as a table: a row per credit, a column per card (person). */
function CreditTable({ title, note, rows, cards, d, cell }: { title: string; note: string; rows: Row[]; cards: Card[]; d: FamilyData; cell: (c: Cell) => ReactNode }) {
  const cols = `minmax(220px, 2fr) repeat(${cards.length}, minmax(130px, 1fr)) 80px`;
  return (
    <section className="space-y-2.5">
      <div>
        <h2 className="text-xl">{title}</h2>
        <p className="text-[15px] text-muted-foreground">{note}</p>
      </div>
      <div className="tile overflow-x-auto md:overflow-visible">
        <div style={{ minWidth: 220 + cards.length * 130 + 80 + 48 }}>
          <div className="grid items-center gap-3 rounded-t-2xl border-b bg-[#f7f9fb] px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground" style={{ gridTemplateColumns: cols }}>
            <span>Credit</span>
            {cards.map((c) => <span key={c.id} className="truncate">{cardLabel(c, d)}</span>)}
            <span className="text-right">Value</span>
          </div>
          {rows.map((row) => (
            <div key={row.key} className="grid items-center gap-3 border-b px-5 py-3.5 last:border-b-0" style={{ gridTemplateColumns: cols }}>
              <div className="min-w-0">
                <p className="font-semibold leading-snug">{row.rule.name}{row.rule.unlockYear === undefined ? "" : ` · ${row.rule.unlockYear} unlock`}</p>
                <p className="text-sm text-muted-foreground">
                  {subLabel(row.rule)}{row.rule.reset === "half_year" ? " (Jan–Jun, Jul–Dec)" : ""}
                </p>
              </div>
              {cards.map((c) => {
                const hit = row.cells.find((x) => x.card.id === c.id);
                return <div key={c.id} className="min-w-0 pr-2">{hit ? cell(hit) : isHidden(d, c.id, row.rule.key) ? <span className="text-muted-foreground">—</span> : <InfoDot text={blankReason(row.rule, c, d)} />}</div>;
              })}
              <span className="text-right font-bold">{row.rule.amount > 0 ? `${money(row.rule.amount)}${row.rule.reset === "monthly" ? "/mo" : ""}` : ""}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Gray line under a credit's name. A one-time credit ending Dec 31 is a calendar-year-only perk (e.g. "2026 only"). */
function subLabel(rule: CreditRule) {
  if (rule.reset !== "one_time" || !rule.expiresOn) return RESET_LABEL[rule.reset];
  if (rule.expiresOn.endsWith("-12-31")) return `${rule.expiresOn.slice(0, 4)} only`;
  return `One time · ends ${niceDate(rule.expiresOn)}`;
}

/** Why a person has no cell for a credit row. */
function blankReason(rule: CreditRule, card: Card, d: FamilyData) {
  const who = cardLabel(card, d);
  if (rule.key === "ihg" && cardCredits(card, d).some((r) => r.key === "ihg_diamond"))
    return `${who} has IHG One Rewards Diamond Elite from the $75K unlock, which replaces Platinum Elite. Find it under $75K spend perks.`;
  if (!getProduct(card.product).credits.some((r) => r.key === rule.key)) return `Not included with ${who}'s ${getProduct(card.product).name}.`;
  return `Not available for ${who} right now.`;
}

/** "$90 / $300" with a green bar; click to fix the amount by hand. */
function ProgressCell({ cell, d, onEdit }: { cell: Cell; d: FamilyData; onEdit: () => void }) {
  const s = creditState(cell.card, cell.rule, d.usage);
  const full = fullValue(cell.rule);
  const st = usageStatus(s.used, full);
  const pct = Math.min(100, (s.used / full) * 100);
  return (
    <button type="button" onClick={onEdit} title={`${resetText(cell.rule, s.end)} · click to edit`} className="block w-full rounded-md text-left hover:bg-muted/60">
      <span className={`text-sm ${st === "used" ? "font-bold text-good" : st === "partial" ? "font-medium" : "text-muted-foreground"}`}>
        {usedMoney(s.used)} / {money(full)}
      </span>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#e6eaf0]" role="progressbar" aria-valuenow={s.used} aria-valuemax={full} aria-label={`${cardLabel(cell.card, d)} ${cell.rule.name}`}>
        <div className="h-full rounded-full bg-good" style={{ width: `${pct}%` }} />
      </div>
      <span className="mt-1 block text-xs text-muted-foreground">{resetText(cell.rule, s.end)}</span>
    </button>
  );
}

/** Used / On toggles for partner-app credits and turn-on perks. */
function ToggleCell({ cell, d, kind }: { cell: Cell; d: FamilyData; kind: "app" | "perk" }) {
  const refresh = useRefreshFamily();
  const [busy, setBusy] = useState(false);
  const s = creditState(cell.card, cell.rule, d.usage);
  const on = s.left <= 0;
  async function toggle() {
    setBusy(true);
    try { await saveUsage(cell.card.id, cell.rule.key, s.periodStart, on ? 0 : kind === "perk" ? 1 : fullValue(cell.rule)); await refresh(); }
    catch { toast.error("Couldn't save. Please try again."); }
    finally { setBusy(false); }
  }
  const label = kind === "perk" ? (on ? "On ✓" : "Activate") : (on ? "Used ✓" : "Not yet");
  return (
    <button type="button" disabled={busy} onClick={toggle} aria-pressed={on}
      className={`h-9 rounded-md px-3 text-sm font-semibold disabled:opacity-60 ${on ? "bg-good-soft text-good" : "bg-[#ebeef4] text-[#3a4a66]"}`}>
      {label}
    </button>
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
