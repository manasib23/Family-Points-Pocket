import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScreenshotReader } from "@/components/screenshot-reader";
import { useRefreshFamily, type Card } from "@/lib/family-data";
import { localDate } from "@/lib/points";
import { answersFromTiles, SPEND_ANSWERS, toggleSpendAnswer, type SpendAnswer } from "@/lib/spend-unlocks";
import { saveSpendAnswers } from "@/lib/spend-data";
import { syncCredits } from "@/lib/activity";

function optionText(a: SpendAnswer, THIS: number) {
  switch (a) {
    case "not_hit_this": return { main: `Haven't hit $75K in ${THIS} yet`, hint: `"Credit through ${THIS + 1}" says Locked, Spend by 12/31/${THIS} to unlock` };
    case "hit_last": return { main: `Hit $75K in ${THIS - 1}`, hint: `There's a "Credit through ${THIS}" box, any status` };
    case "hit_this": return { main: `Hit $75K in ${THIS}`, hint: `"Credit through ${THIS + 1}" says In use or Redeemed` };
    case "not_sure": return { main: "I'm not sure", hint: null };
  }
}

/** Instructions, screenshot reader and the four options. Shared by the add-card wizard and card settings. */
export function SpendQuestion({ picked, setPicked, disabled = false }: { picked: SpendAnswer[]; setPicked: (p: SpendAnswer[]) => void; disabled?: boolean }) {
  const today = localDate();
  const THIS = Number(today.slice(0, 4));
  return (
    <div className="space-y-3">
      <p className="text-base text-muted-foreground">Spending $75K on a Reserve in a calendar year unlocks extra perks. To check, go to Benefits &amp; travel → Benefits in the Chase app or chase.com and open the $500 Southwest credit. Pick every box that matches what you see.</p>
      <ScreenshotReader kind="spend" disabled={disabled} onRead={(r) => {
        if (r.kind !== "spend") return;
        const found = answersFromTiles(r.tiles, today);
        if (!found.length) return void toast.error("Couldn't find the Credit through boxes. Please pick below.");
        setPicked(found);
        toast.success("Filled in from your screenshot. Please double-check.");
      }} />
      {SPEND_ANSWERS.map((a) => {
        const t = optionText(a, THIS);
        const on = picked.includes(a);
        return (
          <button key={a} type="button" disabled={disabled} aria-pressed={on} onClick={() => setPicked(toggleSpendAnswer(picked, a))}
            className={`w-full rounded-2xl border-2 p-4 text-left ${on ? "border-primary bg-primary/5" : "border-input bg-card"}`}>
            <p className="text-lg font-bold">{t.main}</p>
            {t.hint && <p className="text-base text-muted-foreground">On Chase: {t.hint}</p>}
          </button>
        );
      })}
    </div>
  );
}

/** Card settings: change the $75K answer for a card that already exists. */
export function SpendDialog({ card, onClose }: { card: Card | null; onClose: () => void }) {
  const [picked, setPicked] = useState<SpendAnswer[]>([]);
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshFamily();
  async function save() {
    if (!card) return;
    setBusy(true);
    try {
      await saveSpendAnswers(card.id, picked);
      await syncCredits(card);
      await refresh();
      toast.success("Saved");
      setPicked([]);
      onClose();
    } catch { toast.error("Couldn't save. Please try again."); }
    finally { setBusy(false); }
  }
  return (
    <Dialog open={card !== null} onOpenChange={(o) => { if (!o && !busy) { setPicked([]); onClose(); } }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Have you hit $75K on this card?</DialogTitle></DialogHeader>
        <SpendQuestion picked={picked} setPicked={setPicked} disabled={busy} />
        <Button disabled={busy || !picked.length} className="min-h-14 text-lg" onClick={save}>{busy ? "Saving…" : "Save"}</Button>
      </DialogContent>
    </Dialog>
  );
}
