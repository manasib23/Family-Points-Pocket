import { toast } from "sonner";
import { ScreenshotReader } from "@/components/screenshot-reader";
import { localDate } from "@/lib/points";
import { answersFromTiles, SPEND_ANSWERS, toggleSpendAnswer, type SpendAnswer } from "@/lib/spend-unlocks";

function optionText(a: SpendAnswer, THIS: number) {
  switch (a) {
    case "not_hit_this": return { main: `Haven't hit $75K in ${THIS} yet`, hint: `"Credit through ${THIS + 1}" says Locked, Spend by 12/31/${THIS} to unlock` };
    case "hit_last": return { main: `Hit $75K in ${THIS - 1}`, hint: `There's a "Credit through ${THIS}" box, any status` };
    case "hit_this": return { main: `Hit $75K in ${THIS}`, hint: `"Credit through ${THIS + 1}" says In use or Redeemed` };
    case "not_sure": return { main: "I'm not sure", hint: null };
  }
}

/** Instructions, screenshot reader and the four options. Used by the add-card wizard. */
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
