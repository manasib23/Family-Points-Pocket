import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Landmark } from "lucide-react";
import { bigButton } from "@/components/page";
import { CreditSummary } from "@/components/credit-summary";
import { UploadProgress } from "@/components/upload-progress";
import { niceDate } from "@/lib/benefits";
import { classifyMerchants } from "@/lib/classify.functions";
import { importRows, type MatchInput, type MatchedCredit } from "@/lib/activity";
import { getPlaidAccounts, getPlaidRows, type PlaidAccount } from "@/lib/plaid";
import type { CsvRow } from "@/lib/points";
import type { Card, FamilyData } from "@/lib/family-data";

export function PlaidSync({ card, d, onDone }: { card: Card; d: Pick<FamilyData, "familyId">; onDone: () => Promise<void> }) {
  const classify = useServerFn(classifyMerchants);
  const [busy, setBusy] = useState(false);
  const [accounts, setAccounts] = useState<PlaidAccount[] | null>(null);
  const [accountId, setAccountId] = useState("");
  const [rows, setRows] = useState<CsvRow[] | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [found, setFound] = useState<{ matched: MatchedCredit[]; unmatched: MatchInput[] } | null>(null);
  const [prog, setProg] = useState<{ pct: number; label: string } | null>(null);
  const onProgress = (pct: number, label: string) => setProg({ pct, label });

  async function run<T>(fn: () => Promise<T>, fallback: string): Promise<T | undefined> {
    setBusy(true);
    try { return await fn(); }
    catch (e) { toast.error(e instanceof Error ? e.message : fallback); return undefined; }
    finally { setBusy(false); setProg(null); }
  }

  async function findAccounts() {
    setResult(null); setFound(null); setRows(null);
    const list = await run(getPlaidAccounts, "Couldn't load your accounts.");
    if (!list) return;
    setAccounts(list);
    setAccountId(list.length === 1 ? list[0]!.account_id : "");
    if (list.length === 0) toast.info("No accounts found. Connect Chase first.");
  }

  async function load(id: string) {
    setAccountId(id); setRows(null); setResult(null); setFound(null);
    if (!id) return;
    const r = await run(() => getPlaidRows(id), "Couldn't load transactions.");
    if (r) setRows(r);
  }

  async function doImport() {
    if (!rows) return;
    await run(async () => {
      setResult(null); setFound(null);
      onProgress(5, "Starting…");
      const r = await importRows(card, d.familyId, rows, classify, onProgress);
      onProgress(100, "Done");
      setResult(`Added ${r.added} row${r.added === 1 ? "" : "s"} from Chase.`);
      setFound({ matched: r.found, unmatched: r.unmatched });
      if (r.aiError) toast.warning(r.aiError);
      await onDone();
    }, "Couldn't import those transactions.");
  }

  const dates = rows?.map((r) => r.postDate).sort() ?? [];
  return (
    <section className="tile space-y-3 p-5">
      <h2 className="flex items-center gap-2 text-2xl"><Landmark className="size-6" /> Sync from Chase</h2>
      <p className="text-lg">Import posted transactions straight from your connected Chase account. Repeats are skipped.</p>
      <button type="button" disabled={busy} onClick={findAccounts} className={`${bigButton} border border-input bg-card text-primary`}>
        {busy && !accounts ? "Looking…" : "Find my accounts"}
      </button>
      {accounts && accounts.length > 0 && (
        <select className="h-12 w-full rounded-xl border border-input bg-card px-3 text-lg" value={accountId} disabled={busy} onChange={(e) => load(e.target.value)}>
          <option value="">Choose an account…</option>
          {accounts.map((a) => <option key={a.account_id} value={a.account_id}>{a.name}{a.mask ? ` ••${a.mask}` : ""}</option>)}
        </select>
      )}
      {rows && (
        <p className="text-lg">
          {rows.length === 0 ? "No posted transactions found." : `${rows.length} posted transaction${rows.length === 1 ? "" : "s"}, ${niceDate(dates[0]!)} to ${niceDate(dates[dates.length - 1]!)}.`}
        </p>
      )}
      {rows && rows.length > 0 && (
        <button type="button" disabled={busy} onClick={doImport} className={`${bigButton} bg-primary text-primary-foreground`}>
          {busy ? "Importing…" : "Import transactions"}
        </button>
      )}
      {prog && <UploadProgress {...prog} />}
      {result && <p className="rounded-2xl bg-good-soft p-4 text-lg">{result}</p>}
      {found && <CreditSummary card={card} familyId={d.familyId} found={found} onDone={onDone} />}
    </section>
  );
}
