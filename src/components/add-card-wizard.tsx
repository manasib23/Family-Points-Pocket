import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { bigButton, bigInput } from "@/components/page";
import { PointsFields } from "@/components/points-fields";
import { ScreenshotReader } from "@/components/screenshot-reader";
import { CsvUpload } from "@/components/csv-upload";
import { SpendQuestion } from "@/components/spend-question";
import { supabase } from "@/integrations/supabase/client";
import { CARD_PRODUCTS, DEFAULT_PRODUCT, getProduct } from "@/lib/benefits";
import { useRefreshFamily, type Card, type FamilyData } from "@/lib/family-data";
import { manualPointsSnapshot } from "@/lib/points";
import { saveSpendAnswers } from "@/lib/spend-data";
import type { SpendAnswer } from "@/lib/spend-unlocks";
import { syncCredits } from "@/lib/activity";

type Step = "product" | "fee" | "points" | "renewal" | "spend" | "upload";
const TITLES: Record<Step, string> = { product: "Which card?", fee: "Yearly fee", points: "Current points", renewal: "Card renewal date", spend: "Which credits are unlocked?", upload: "Upload your Chase activity" };

/** Add a card one step at a time: fee, points, renewal date, $75K perks (Reserve only), then CSV upload.
 *  The card saves when "Add card" is tapped; the upload step comes after because it needs the saved card. */

export function AddCardWizard({ memberId, d, onDone, onCancel, cancelLabel = "Cancel" }: { memberId: string; d: Pick<FamilyData, "familyId">; onDone: () => void; onCancel?: () => void; cancelLabel?: string }) {
    const [productId, setProductId] = useState(DEFAULT_PRODUCT.id);
  const product = getProduct(productId);
  const steps: Step[] = product.id === "sapphire_reserve" ? ["product", "fee", "points", "renewal", "spend", "upload"] : ["product", "fee", "points", "renewal", "upload"];
  const [i, setI] = useState(0);
  const [fee, setFee] = useState(String(product.defaultFee));
  const [available, setAvailable] = useState("");
  const [pending, setPending] = useState("0");
  const [openDate, setOpenDate] = useState("");
  const [picked, setPicked] = useState<SpendAnswer[]>([]);
  const [busy, setBusy] = useState(false);
  // Remember what already saved so a retry after a failure can't add the card or points twice.
  const [saved, setSaved] = useState<{ card: Card | null; points: boolean }>({ card: null, points: false });
  const refresh = useRefreshFamily();
  const id = useId();
  const step = steps[i]!;
  // "Add card" sits on the step just before upload.
  const saveStep = i === steps.length - 2;
  const [uploaded, setUploaded] = useState(false);
  const locked = busy || saved.card !== null;

  /** Returns an error message for the current step, or null when it's OK to move on. */
  function check(s: Step): string | null {
    if (s === "fee") {
      const n = Number(fee);
      return !fee.trim() || !Number.isFinite(n) || n < 0 ? "Please enter a valid yearly fee." : null;
    }
    if (s === "points") {
      try { manualPointsSnapshot("", available, pending); return null; }
      catch (e) { return e instanceof Error ? e.message : "Please check your points."; }
    }
    if (s === "renewal") return openDate ? null : "Please pick the renewal date.";
    if (s === "spend") return picked.length ? null : "Please pick at least one option.";
    return null;
  }

  function next() {
    const err = check(step);
    if (err) return void toast.error(err);
    if (saveStep) void addCard();
    else setI(i + 1);
  }

  async function addCard() {
    if (busy) return;
    setBusy(true);
    try {
      let card = saved.card;
      if (!card) {
        const { data, error } = await supabase.from("cards").insert({ member_id: memberId, product: product.id, card_open_date: openDate, annual_fee: Number(fee) }).select("*").single();
        if (error || !data) throw error ?? new Error("Couldn't add the card.");
        card = { ...(data as Card), annual_fee: Number(data.annual_fee) };
        setSaved((s) => ({ ...s, card }));
      }
      if (!saved.points) {
        const { error } = await supabase.from("points_snapshots").insert({ ...manualPointsSnapshot(card.id, available, pending) });
        if (error) throw error;
        setSaved((s) => ({ ...s, points: true }));
      }
      if (steps.includes("spend")) {
        await saveSpendAnswers(card.id, picked);
        await syncCredits(card);
      }
      await refresh();
      toast.success("Card added");
      setI(steps.indexOf("upload"));
    } catch {
      toast.error("Couldn't finish saving. Please tap Add card again.");
    } finally { setBusy(false); }
  }

  return (
    <div className="mt-4 space-y-4">
      <div>
        <p className="text-base text-muted-foreground">{product.name} · Step {i + 1} of {steps.length}</p>
        <div className="mt-2 flex gap-1" aria-hidden>
          {steps.map((s, n) => <div key={s} className={`h-2 flex-1 rounded-full ${n <= i ? "bg-primary" : "bg-muted"}`} />)}
        </div>
      </div>
      <h3 className="text-xl font-bold">{TITLES[step]}</h3>
      {step === "product" && (
        <div className="space-y-3">
          <p className="text-base text-muted-foreground">Pick the Chase card you're adding.</p>
          {Object.values(CARD_PRODUCTS).map((p) => {
            const on = p.id === productId;
            return (
              <button key={p.id} type="button" aria-pressed={on} disabled={locked}
                onClick={() => { setProductId(p.id); setFee(String(p.defaultFee)); }}
                className={`flex w-full items-center gap-4 rounded-2xl p-4 text-left disabled:opacity-60 ${on ? "border-2 border-primary bg-primary/5" : "border-[1.5px] border-input bg-card"}`}>
                <span className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-primary" : "border-muted-foreground/40"}`}>{on && <span className="size-3 rounded-full bg-primary" />}</span>
                <span><span className="block text-lg font-bold">{p.name}</span><span className="block text-base text-muted-foreground">${p.defaultFee} a year</span></span>
              </button>
            );
          })}
        </div>
      )}
      {step === "fee" && (
        <div className="space-y-1">
          <label htmlFor={`${id}-fee`} className="block text-lg font-bold">Yearly fee ($)</label>
          <p className="text-base text-muted-foreground">The annual fee Chase charges for this card.</p>
          <input id={`${id}-fee`} inputMode="numeric" className={bigInput} value={fee} onChange={(e) => setFee(e.target.value)} disabled={locked} />
        </div>
      )}

      {step === "points" && (
        <div className="space-y-3">
          <p className="text-base text-muted-foreground">Open the Chase Rewards page in the Chase app or chase.com.</p>
          <ScreenshotReader kind="points" disabled={busy || saved.points} onRead={(r) => {
            if (r.kind !== "points") return;
            if (r.available === null && r.pending === null) return void toast.error("Couldn't find your points. Please type them in.");
            if (r.available !== null) setAvailable(String(r.available));
            setPending(String(r.pending ?? 0));
            toast.success("Filled in from your screenshot. Please double-check.");
          }} />
          <PointsFields available={available} pending={pending} onAvailable={setAvailable} onPending={setPending} disabled={busy || saved.points} />
        </div>
      )}

      {step === "renewal" && (
        <div className="space-y-3">
          <p className="text-base text-muted-foreground">In the Chase app or chase.com, go to Benefits and find the travel credit renewal date.</p>
          <ScreenshotReader kind="renewal" disabled={locked} onRead={(r) => {
            if (r.kind !== "renewal") return;
            if (!r.date) return void toast.error("Couldn't find a renewal date. Please pick it below.");
            setOpenDate(r.date);
            toast.success("Filled in from your screenshot. Please double-check.");
          }} />
          <label htmlFor={`${id}-renewal`} className="block text-lg font-bold">Renewal date</label>
          <input id={`${id}-renewal`} type="date" className={bigInput} value={openDate} onChange={(e) => setOpenDate(e.target.value)} disabled={locked} />
        </div>
      )}

      {step === "spend" && <SpendQuestion picked={picked} setPicked={setPicked} disabled={busy} />}

      {step === "upload" && saved.card && (
        <div className="space-y-3">
          <p className="text-base text-muted-foreground">Upload this card's Chase activity so we can estimate points and spot used credits. You can also do this later from Home.</p>
          <CsvUpload card={saved.card} d={d} onDone={async () => { setUploaded(true); await refresh(); }} />
          <Button onClick={onDone} className={bigButton} variant={uploaded ? "default" : "outline"}>{uploaded ? "Done" : "Skip for now"}</Button>
        </div>
      )}

      {step !== "upload" && (
      <div className="flex gap-3">
        {i > 0 && <button type="button" disabled={busy} onClick={() => setI(i - 1)} className={`${bigButton} border border-input bg-card text-foreground`}>Back</button>}
        <Button onClick={next} disabled={busy} className={bigButton}>{busy ? "Saving…" : saveStep ? "Add card" : "Next"}</Button>
      </div>
      )}
      {i === 0 && !saved.card && <button type="button" onClick={onCancel ?? onDone} className="h-12 w-full text-lg font-bold text-muted-foreground">{cancelLabel}</button>}
    </div>
  );
}
