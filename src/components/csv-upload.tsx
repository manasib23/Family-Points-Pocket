import { useState } from "react";
import { useHydrated } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { bigButton } from "@/components/page";
import { Progress as Bar } from "@/components/ui/progress";
import { getProduct, money as fmtMoney, niceDate } from "@/lib/benefits";
import { classifyMerchants } from "@/lib/classify.functions";
import { assignCredit, importRows, type MatchInput, type MatchedCredit } from "@/lib/activity";
import { firstUploadStartDate, parseChaseCsv } from "@/lib/points";
import type { Card, FamilyData } from "@/lib/family-data";
import { PlaidSync } from "@/components/plaid-sync";

export function CsvUpload({ card, d, onDone }: { card: Card; d: Pick<FamilyData, "familyId">; onDone: () => Promise<void> }) {
  const hydrated = useHydrated();
  const uploadStart = hydrated ? firstUploadStartDate(card.card_open_date) : null;
  const classify = useServerFn(classifyMerchants);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [found, setFound] = useState<{ matched: MatchedCredit[]; unmatched: MatchInput[] } | null>(null);
  const [prog, setProg] = useState<{ pct: number; label: string } | null>(null);
  const onProgress = (pct: number, label: string) => setProg({ pct, label });
  async function onFile(file: File) {
    setBusy(true); setResult(null); setFound(null);
    onProgress(5, "Reading your file…");
    try {
      const rows = parseChaseCsv(await file.text());
      const r = await importRows(card, d.familyId, rows, classify, onProgress);
      onProgress(100, "Done");
      setResult(`Added ${r.added} row${r.added === 1 ? "" : "s"} from Chase.`);
      setFound({ matched: r.found, unmatched: r.unmatched });
      if (r.aiError) toast.warning(r.aiError);
      await onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't read that file.");
    } finally { setBusy(false); setProg(null); }
  }
  return (
    <div className="space-y-4">
    <PlaidSync card={card} d={d} onDone={onDone} />
    <section className="tile space-y-3 p-5">
      <h2 className="flex items-center gap-2 text-2xl"><Upload className="size-6" /> 1. Card activity (CSV)</h2>
      <ol className="list-decimal space-y-1 pl-6 text-lg">
        <li>On a computer, sign in at chase.com and open this Sapphire card.</li>
        <li>Tap the download icon next to "Search" (Download account activity).</li>
        <li>Pick <b>Activity</b> and file type <b>Spreadsheet (CSV)</b>.{uploadStart && <> For your first upload, pick {niceDate(uploadStart)} to today. If Chase won't export it all at once, download it in two parts and upload both.</>}</li>
        <li>Upload the file here. Upload again anytime; repeats are skipped.</li>
      </ol>
      <label className={`${bigButton} flex cursor-pointer items-center justify-center bg-primary text-primary-foreground ${busy ? "opacity-60" : ""}`}>
        {busy ? "Reading…" : "Choose CSV file"}
        <input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
      </label>
      {prog && <UploadProgress {...prog} />}
      {result && <p className="rounded-2xl bg-good-soft p-4 text-lg">{result}</p>}
      {found && <CreditSummary card={card} familyId={d.familyId} found={found} onDone={onDone} />}
    </section>
    </div>
  );
}

export function UploadProgress({ pct, label }: { pct: number; label: string }) {
  return (
    <div className="space-y-2" role="status" aria-live="polite">
      <Bar value={pct} className="h-3" />
      <p className="text-lg text-muted-foreground">{label} {Math.round(pct)}%</p>
    </div>
  );
}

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
