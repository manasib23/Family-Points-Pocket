import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useRefreshFamily, type Card } from "@/lib/family-data";
import { localDate } from "@/lib/points";
import { southwestUnlockYears, type SouthwestAnswer } from "@/lib/spend-unlocks";
import { syncCredits } from "@/lib/activity";

function ChaseTile({ through, status, selected, onClick }: { through: number; status: string; selected: boolean; onClick: () => void }) {
  return <button type="button" aria-pressed={selected} onClick={onClick} className={`w-full rounded-2xl border-2 p-4 text-left ${selected ? "border-primary bg-primary/5" : "border-input bg-card"}`}>
    <p className="text-base text-muted-foreground">$500 Southwest Airlines Credit</p>
    <p className="text-xl font-bold">Credit through {through}</p>
    <span className="mt-2 inline-block rounded-full bg-muted px-3 py-1 text-base">{status}</span>
  </button>;
}

export function SouthwestQuestion({ card, open, onClose }: { card: Card | null; open: boolean; onClose: () => void }) {
  const today = localDate();
  const THIS = Number(today.slice(0, 4));
  const [picked, setPicked] = useState<SouthwestAnswer[]>([]);
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshFamily();
  const toggle = (a: SouthwestAnswer) => setPicked((p) => a === "not_sure" ? (p.includes(a) ? [] : [a]) : p.includes(a) ? p.filter((x) => x !== a) : [...p.filter((x) => x !== "not_sure" && !(a === "next_locked" && x === "next_in_use") && !(a === "next_in_use" && x === "next_locked")), a]);
  async function save() {
    if (!card) return;
    setBusy(true);
    try {
      for (const year of southwestUnlockYears(picked, today)) {
        const r = await supabase.from("spend_unlocks").upsert({ card_id: card.id, year, unlocked_on: null, source: "user" }, { onConflict: "card_id,year" });
        if (r.error) throw r.error;
      }
      if (picked.includes("next_locked")) {
        const r = await supabase.from("spend_unlocks").delete().eq("card_id", card.id).eq("year", THIS).eq("source", "user");
        if (r.error) throw r.error;
      }
      await syncCredits(card);
      await refresh();
      toast.success("Saved");
      setPicked([]);
      onClose();
    } catch { toast.error("Couldn't save. Please try again."); }
    finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) { setPicked([]); onClose(); } }}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Your $500 Southwest credit</DialogTitle></DialogHeader>
    <p className="text-lg">Open the $500 Southwest credit on your Chase Benefits page (Benefits &amp; travel → Benefits). What do you see? Tap every card that matches.</p>
    <div className="space-y-3">
      <ChaseTile through={THIS} status="Any status" selected={picked.includes("through_this")} onClick={() => toggle("through_this")} />
      <ChaseTile through={THIS + 1} status="In use or Redeemed" selected={picked.includes("next_in_use")} onClick={() => toggle("next_in_use")} />
      <ChaseTile through={THIS + 1} status="Locked" selected={picked.includes("next_locked")} onClick={() => toggle("next_locked")} />
      <button type="button" aria-pressed={picked.includes("not_sure")} onClick={() => toggle("not_sure")} className={`min-h-14 w-full rounded-2xl border-2 p-4 text-left text-lg font-bold ${picked.includes("not_sure") ? "border-primary bg-primary/5" : "border-input bg-card"}`}>I'm not sure</button>
    </div>
    <Button disabled={busy || !picked.length} className="min-h-14 text-lg" onClick={save}>{busy ? "Saving…" : "Save"}</Button>
  </DialogContent></Dialog>;
}
