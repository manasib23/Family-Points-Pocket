import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, Clock } from "lucide-react";
import { PageHeader, WithFamily } from "@/components/page";
import { cardLabel, type FamilyData } from "@/lib/family-data";
import { creditsUsedThisCardYear, currentPeriod, getProduct, money, niceDate, todayUTC } from "@/lib/benefits";

export const Route = createFileRoute("/_authenticated/worth")({
  head: () => ({ meta: [{ title: "Worth it? — Family Card Perks" }, { name: "description", content: "Has each card paid for itself this year?" }, { property: "og:title", content: "Worth it? — Family Card Perks" }, { property: "og:description", content: "Has each card paid for itself this year?" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <WithFamily>{(d) => <WorthScreen d={d} />}</WithFamily>,
});

function WorthScreen({ d }: { d: FamilyData }) {
  const today = todayUTC();
  return (
    <>
      <PageHeader title="Worth it?" subtitle="Credits used this card year vs. the yearly fee" />
      <div className="space-y-4 px-5">
        {d.cards.map((card) => {
          const used = creditsUsedThisCardYear(card.card_open_date, d.usage.filter((u) => u.card_id === card.id && !d.hidden.has(`${card.id}:${u.credit_key}`) && (getProduct(card.product).credits.find((r) => r.key === u.credit_key)?.amount ?? 0) > 0), today);
          const fee = card.annual_fee;
          const paid = used >= fee;
          const pct = Math.min(100, (used / fee) * 100);
          const { end } = currentPeriod("anniversary_year", card.card_open_date, today);
          return (
            <div key={card.id} className="tile p-5">
              <h2 className="text-2xl">{cardLabel(card, d)}</h2>
              <p className="text-base text-muted-foreground">{getProduct(card.product).name}</p>
              <p className="mt-2 text-xl">
                <b>{money(used)}</b> in credits used of the <b>{money(fee)}</b> fee
              </p>
              <div className="mt-3 h-4 overflow-hidden rounded-full bg-muted">
                <div className={`h-full rounded-full ${paid ? "bg-good" : "bg-warn"}`} style={{ width: `${pct}%` }} />
              </div>
              <p className={`mt-3 flex items-center gap-2 text-lg font-bold ${paid ? "text-good" : "text-warn"}`}>
                {paid ? <CheckCircle2 className="size-6" /> : <Clock className="size-6" />}
                {paid ? `Yes! Paid for itself, plus ${money(used - fee)} extra.` : `Not yet — ${money(fee - used)} to go.`}
              </p>
              <p className="mt-1 text-base text-muted-foreground">Your CC fee renews {niceDate(end)}.</p>
            </div>
          );
        })}
      </div>
    </>
  );
}
