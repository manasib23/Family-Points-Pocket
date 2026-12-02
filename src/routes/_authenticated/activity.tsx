import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ArrowLeft, FileText, Upload } from "lucide-react";
import { PageHeader, WithFamily, bigButton, bigInput } from "@/components/page";
import { cardLabel, useRefreshFamily, type Card, type FamilyData } from "@/lib/family-data";
import { niceDate } from "@/lib/benefits";
import { classifyMerchants } from "@/lib/classify.functions";
import { Progress as Bar } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import type { Reconciliation } from "@/lib/reconciliation";
import { loadPointsSplit, assignCredit, correctBucket, importRows, loadTx, saveStatement, type MatchInput, type MatchedCredit, type TxRow } from "@/lib/activity";
import { getProduct, money as fmtMoney } from "@/lib/benefits";
import { localDate, BUCKETS, BUCKET_LABEL, LINES, LINE_LABEL, firstUploadStartDate, linesTotal, parseChaseCsv, parseStatementText, parsePdfCredits, type Bucket, type Lines } from "@/lib/points";

export const Route = createFileRoute("/_authenticated/activity")({
  head: () => ({ meta: [{ title: "Upload Chase activity — Family Card Perks" }, { name: "description", content: "Upload Chase activity and statements to estimate points and track credits." }, { property: "og:title", content: "Upload Chase activity — Family Card Perks" }, { property: "og:description", content: "Upload Chase activity and statements to estimate points and track credits." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <WithFamily>{(d) => <ActivityScreen d={d} />}</WithFamily>,
});

function ActivityScreen({ d }: { d: FamilyData }) {
  const [cardId, setCardId] = useState(d.cards[0]?.id ?? "");
  const card = d.cards.find((c) => c.id === cardId);
  return (
    <>
      <Link to="/home" className="flex items-center gap-2 px-5 pt-6 text-lg text-primary"><ArrowLeft className="size-5" /> Back to Home</Link>
      <PageHeader title="Upload Chase activity" subtitle="We estimate points and spot used credits for you" />
      <div className="space-y-5 px-5">
        <label className="block">
          <span className="mb-2 block text-lg font-bold">Whose card?</span>
          <select className={bigInput} value={cardId} onChange={(e) => setCardId(e.target.value)}>
            {d.cards.map((c) => <option key={c.id} value={c.id}>{cardLabel(c, d)}</option>)}
          </select>
        </label>
        {card && <CardActivity key={card.id} card={card} d={d} />}
      </div>
    </>
  );
}

function CardActivity({ card, d }: { card: Card; d: FamilyData }) {
  const qc = useQueryClient();
  const refreshFamily = useRefreshFamily();
  const tx = useQuery({ queryKey: ["tx", card.id], queryFn: () => loadTx(card.id) });
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ["tx", card.id] }); await refreshFamily(); };
  const snap = d.latest.get(card.id);
  const last = d.lastStatement.get(card.id);
  const split = useQuery({ queryKey: ["points-split-card", card.id, snap?.recorded_at ?? ""], queryFn: () => loadPointsSplit(card, localDate()) }).data;
  return (
    <>
      <div className="rounded-3xl bg-primary p-5 text-primary-foreground shadow-soft">
        <p className="text-3xl font-bold">{split ? `${split.available.toLocaleString()} pts available` : "No points yet"}</p>
        {split && <p className="text-lg opacity-90">~{split.pending.toLocaleString()} pending</p>}
        <p className="text-lg opacity-90">{split?.estimated ? "estimated" : "confirmed"}{last ? ` · last true-up ${niceDate(last.period_end)}` : " · no statement uploaded yet"}</p>
        {last && <p className="mt-2 text-lg opacity-90">Last cycle's estimate was off by {Math.abs(last.chase_total - last.estimated_total).toLocaleString()} pts ({pct(last.estimated_total, last.chase_total)}).</p>}
      </div>
      <CsvUpload card={card} d={d} onDone={refresh} />
      <PdfUpload card={card} d={d} onDone={refresh} />
      <TxList card={card} d={d} rows={tx.data ?? []} loading={tx.isLoading} onDone={refresh} />
    </>
  );
}

const pct = (est: number, real: number) => (real === 0 ? "—" : `${((Math.abs(real - est) / Math.abs(real)) * 100).toFixed(1)}%`);

function CsvUpload({ card, d, onDone }: { card: Card; d: FamilyData; onDone: () => Promise<void> }) {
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
  );
}

function UploadProgress({ pct, label }: { pct: number; label: string }) {
  return (
    <div className="space-y-2" role="status" aria-live="polite">
      <Bar value={pct} className="h-3" />
      <p className="text-lg text-muted-foreground">{label} {Math.round(pct)}%</p>
    </div>
  );
}

async function pdfText(file: File) {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  let out = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    out += content.items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : "")).join("") + "\n";
  }
  return out;
}

type Form = { periodStart: string; periodEnd: string; lines: Record<string, string>; total: string; newBalance: string };

function PdfUpload({ card, d, onDone }: { card: Card; d: FamilyData; onDone: () => Promise<void> }) {
  const classify = useServerFn(classifyMerchants);
  const [found, setFound] = useState<{ matched: MatchedCredit[]; unmatched: MatchInput[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [res, setRes] = useState<{ chase: Lines; est: Lines; total: number; estTotal: number; recon: Reconciliation; balanceCorrected: boolean } | null>(null);
  const [prog, setProg] = useState<{ pct: number; label: string } | null>(null);
  const onProgress = (pct: number, label: string) => setProg({ pct, label });
  async function onFile(file: File) {
    setBusy(true); setRes(null); setFound(null);
    onProgress(5, "Reading your statement…");
    try {
      const text = await pdfText(file);
      onProgress(30, "Finding points and credits…");
      const p = parseStatementText(text);
      const creditRows = parsePdfCredits(text, p.periodEnd ?? null);
      if (creditRows.length) {
        const r = await importRows(card, d.familyId, creditRows, classify, (p, l) => onProgress(30 + p * 0.6, l));
        setFound({ matched: r.found, unmatched: r.unmatched });
        await onDone();
      } else setFound({ matched: [], unmatched: [] });
      setForm({
        periodStart: p.periodStart ?? "", periodEnd: p.periodEnd ?? "",
        lines: Object.fromEntries(LINES.map((k) => [k, p.lines[k]?.toString() ?? ""])),
        total: p.total?.toString() ?? "", newBalance: p.newBalance?.toString() ?? "",
      });
      if (!p.total) toast.message("We couldn't read every number. Please fill in the blanks from the statement.");
    } catch {
      toast.error("Couldn't read that PDF. You can still type the numbers in.");
      setForm({ periodStart: "", periodEnd: "", lines: Object.fromEntries(LINES.map((k) => [k, ""])), total: "", newBalance: "" });
    } finally { setBusy(false); setProg(null); }
  }
  async function save() {
    if (!form) return;
    if (!form.periodStart || !form.periodEnd) return void toast.error("Please fill in the billing period dates.");
    const lines = Object.fromEntries(LINES.map((k) => [k, parseInt(form.lines[k]?.replace(/[^0-9-]/g, "") || "0", 10)])) as Lines;
    const total = parseInt(form.total.replace(/[^0-9-]/g, ""), 10);
    const newBalance = form.newBalance ? parseInt(form.newBalance.replace(/[^0-9]/g, ""), 10) : null;
    setBusy(true);
    try {
      const r = await saveStatement(card, { periodStart: form.periodStart, periodEnd: form.periodEnd, lines, total: isNaN(total) ? linesTotal(lines) : total, newBalance }, d.familyId);
      setRes({ chase: lines, est: r.est, total: isNaN(total) ? linesTotal(lines) : total, estTotal: r.estTotal, recon: r.recon, balanceCorrected: newBalance !== null });
      setForm(null);
      await onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save.");
    } finally { setBusy(false); }
  }
  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));
  return (
    <section className="tile space-y-3 p-5">
      <h2 className="flex items-center gap-2 text-2xl"><FileText className="size-6" /> 2. Monthly statement (PDF)</h2>
      <p className="text-lg">After a statement closes (around the 24th), download it from chase.com → <b>Statements & documents</b> and upload it here. We'll check our estimate against Chase and set the real points balance. Upload the CSV for that month first.</p>
      <label className={`${bigButton} flex cursor-pointer items-center justify-center bg-primary text-primary-foreground ${busy ? "opacity-60" : ""}`}>
        {busy ? "Reading…" : "Choose statement PDF"}
        <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
      </label>
      {prog && <UploadProgress {...prog} />}
      {found && <CreditSummary card={card} familyId={d.familyId} found={found} onDone={onDone} />}
      {form && (
        <div className="space-y-3 rounded-2xl border border-border p-4">
          <p className="text-lg font-bold">Please check these numbers match your statement:</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-base">From<input type="date" className={bigInput} value={form.periodStart} onChange={(e) => set({ periodStart: e.target.value })} /></label>
            <label className="block text-base">To<input type="date" className={bigInput} value={form.periodEnd} onChange={(e) => set({ periodEnd: e.target.value })} /></label>
          </div>
          {LINES.map((k) => (
            <label key={k} className="flex items-center justify-between gap-3 text-lg">
              {LINE_LABEL[k]}
              <input inputMode="numeric" className="h-12 w-32 rounded-xl border border-input bg-card px-3 text-right text-lg" value={form.lines[k]} onChange={(e) => set({ lines: { ...form.lines, [k]: e.target.value } })} />
            </label>
          ))}
          <label className="flex items-center justify-between gap-3 text-lg font-bold">Total points earned
            <input inputMode="numeric" className="h-12 w-32 rounded-xl border border-input bg-card px-3 text-right text-lg" value={form.total} onChange={(e) => set({ total: e.target.value })} />
          </label>
          <label className="flex items-center justify-between gap-3 text-lg font-bold">New points balance
            <input inputMode="numeric" className="h-12 w-32 rounded-xl border border-input bg-card px-3 text-right text-lg" value={form.newBalance} onChange={(e) => set({ newBalance: e.target.value })} />
          </label>
          <Button disabled={busy} onClick={save} className={bigButton}>Save and compare</Button>
        </div>
      )}
      {res && (
        <div className="space-y-2 rounded-2xl bg-secondary p-4">
          <p className="text-lg">
            {res.recon.kind === "matched" ? "Matched Chase exactly"
              : res.recon.kind === "learned" ? `Learned 1 merchant: ${res.recon.merchant} is ${BUCKET_LABEL[res.recon.bucket]}`
              : `Off by ${Math.abs(res.total - res.estTotal).toLocaleString()} points this month${res.balanceCorrected ? ", balance corrected to Chase's number" : ", no Chase balance provided"}`}
          </p>
          <table className="w-full text-lg">
            <thead><tr className="text-left text-base text-muted-foreground"><th>Line</th><th className="text-right">Ours</th><th className="text-right">Chase</th></tr></thead>
            <tbody>
              {LINES.map((k) => (
                <tr key={k} className={res.est[k] !== res.chase[k] ? "font-bold text-warn" : ""}>
                  <td>{LINE_LABEL[k]}</td><td className="text-right">{res.est[k].toLocaleString()}</td><td className="text-right">{res.chase[k].toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function TxList({ card, d, rows, loading, onDone }: { card: Card; d: FamilyData; rows: TxRow[]; loading: boolean; onDone: () => Promise<void> }) {
  const purchases = rows.filter((r) => ["Sale", "Return"].includes(r.tx_type ?? ""));
  const list = purchases.slice(0, 200);
  async function change(r: TxRow, b: Bucket) {
    try { await correctBucket(card, d.familyId, r, b); toast.success("Saved — we'll remember this place"); await onDone(); }
    catch { toast.error("Couldn't save. Please try again."); }
  }
  const [open, setOpen] = useState(false);
  if (loading || !purchases.length) return null;
  if (!open) return <button onClick={() => setOpen(true)} className="block w-full py-3 text-center text-lg text-primary underline">See how we counted</button>;
  return (
    <section className="tile space-y-3 p-5">
      <h2 className="text-2xl">All purchases ({purchases.length})</h2>
      <ul className="divide-y divide-border">
        {list.map((r) => (
          <li key={r.id} className="space-y-1 py-3">
            <div className="flex justify-between gap-2 text-lg">
              <span className="font-bold">{r.merchant_raw}</span>
              <span>${Math.abs(Number(r.amount)).toFixed(2)}{Number(r.amount) > 0 ? " back" : ""}</span>
            </div>
            <p className="text-base text-muted-foreground">{niceDate(r.post_date ?? r.date)} · {r.reason}</p>
            <select aria-label={`Category for ${r.merchant_raw}`} className="h-12 w-full rounded-xl border border-input bg-card px-3 text-lg" value={r.bucket ?? "other"} onChange={(e) => change(r, e.target.value as Bucket)}>
              {BUCKETS.map((b) => <option key={b} value={b}>{BUCKET_LABEL[b]}</option>)}
            </select>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CreditSummary({ card, familyId, found, onDone }: { card: Card; familyId: string; found: { matched: MatchedCredit[]; unmatched: MatchInput[] }; onDone: () => Promise<void> }) {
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
