import { useState } from "react";
import { useHydrated } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { bigButton } from "@/components/page";
import { niceDate } from "@/lib/benefits";
import { classifyMerchants } from "@/lib/classify.functions";
import { importRows, type MatchInput, type MatchedCredit } from "@/lib/activity";
import { firstUploadStartDate, parseChaseCsv } from "@/lib/points";
import type { Card, FamilyData } from "@/lib/family-data";
import { PlaidSync } from "@/components/plaid-sync";
import { CreditSummary } from "@/components/credit-summary";
import { UploadProgress } from "@/components/upload-progress";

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
