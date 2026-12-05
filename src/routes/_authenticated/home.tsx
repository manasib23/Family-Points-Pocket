import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { loadPointsSplit } from "@/lib/activity";
import { localDate } from "@/lib/points";
import { toast } from "sonner";
import { AlertCircle, Upload } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader, WithFamily, bigButton } from "@/components/page";
import { PointsFields } from "@/components/points-fields";
import { Button } from "@/components/ui/button";
import { manualPointsSnapshot } from "@/lib/points";
import { cardLabel, firstName, personStatus, unusedList, useRefreshFamily, type Card, type FamilyData, type Member } from "@/lib/family-data";
import { createInvite, shareInvite } from "@/lib/invites";
import { getProduct, isStale, todayUTC } from "@/lib/benefits";
import { supabase } from "@/integrations/supabase/client";
import ConnectBank from "@/components/ConnectBank";

export const Route = createFileRoute("/_authenticated/home")({
  head: () => ({ meta: [{ title: "Home — Family Card Perks" }, { name: "description", content: "Everyone's points and unused credits." }, { property: "og:title", content: "Home — Family Card Perks" }, { property: "og:description", content: "Everyone's points and unused credits." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <WithFamily>{(d) => <HomeScreen d={d} />}</WithFamily>,
});

function HomeScreen({ d }: { d: FamilyData }) {
  const [editing, setEditing] = useState<Card | null>(null);
  const splits = useQuery({
    queryKey: ["points-split", d.cards.map((c) => `${c.id}:${d.latest.get(c.id)?.recorded_at ?? ""}`).join(",")],
    queryFn: async () => { const day = localDate(); return new Map(await Promise.all(d.cards.map(async (c) => [c.id, await loadPointsSplit(c, day)] as const))); },
  });
  const split = (id: string) => splits.data?.get(id) ?? null;
  const total = d.cards.reduce((s, c) => s + (split(c.id)?.available ?? 0), 0);
  const totalPending = d.cards.reduce((s, c) => s + (split(c.id)?.pending ?? 0), 0);
  const anyEstimated = d.cards.some((c) => split(c.id)?.estimated);
  const unused = unusedList(d).slice(0, 6);
  const today = todayUTC();
  const dates = d.cards.map((c) => d.latest.get(c.id)?.recorded_at).filter((x): x is string => !!x).sort();
  const lastChecked = dates[dates.length - 1];

  return (
    <>
      <PageHeader title={d.familyName} subtitle="Points and credits at a glance" />
      <section className="space-y-4 px-5">
        <div className="rounded-3xl bg-primary p-6 text-primary-foreground shadow-soft">
          <p className="text-lg opacity-80">Family total</p>
          <p className="mt-1 text-5xl font-bold">{total.toLocaleString()}</p>
          <p className="text-lg opacity-80">available points{anyEstimated ? " · estimated" : ""}</p>
          <p className="mt-2 text-base opacity-75">{lastChecked ? `~${totalPending.toLocaleString()} pending · last checked ${shortDate(lastChecked)}` : "Not entered yet"}</p>
        </div>
        <div className="space-y-3">
          {d.members.map((m) => {
            const cards = d.cards.filter((c) => c.member_id === m.id);
            if (!cards.length) return <EmptyPersonRow key={m.id} m={m} d={d} />;
            return cards.map((c) => {
              const s = d.latest.get(c.id);
              const sp = split(c.id);
              const stale = s ? isStale(s.recorded_at, today) : true;
              return (
                <button key={c.id} onClick={() => setEditing(c)} className="tile flex w-full items-center gap-4 p-4 text-left">
                  <Avatar name={firstName(m.name)} />
                  <div className="min-w-0 flex-1">
                    <p className="text-xl font-bold">{cards.length > 1 ? cardLabel(c, d) : firstName(m.name)}</p>
                    <p className={`text-base ${stale ? "font-bold text-warn" : "text-muted-foreground"}`}>
                      {s ? `${getProduct(c.product).name} · checked ${shortDate(s.recorded_at)}` : "Points not entered yet"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-bold">{sp ? sp.available.toLocaleString() : "—"}</p>
                    <p className="text-sm text-muted-foreground">{sp?.estimated ? "pts · estimated" : "pts"}</p>
                  </div>
                </button>
              );
            });
          })}
        </div>
        <p className="text-center text-base text-muted-foreground">Tap a card to update its points.</p>
        <Link to="/activity" className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-input bg-card font-semibold text-primary md:hidden">
          <Upload className="size-5" /> Upload Chase activity or statement
        </Link>
<ConnectBank />
        
        {unused.length > 0 && (
          <div className="rounded-3xl border border-bad/30 bg-bad-soft p-5">
            <h2 className="flex items-center gap-2 text-2xl text-bad">
              <AlertCircle className="size-7" /> Not used yet
            </h2>
            <ul className="mt-3 space-y-3">
              {unused.map((u) => (
                <li key={u.id} className="text-lg leading-snug">{u.text}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
      <PointsDialog key={editing?.id ?? "closed"} card={editing} d={d} onClose={() => setEditing(null)} />
    </>
  );
}

function Avatar({ name }: { name: string }) {
  return <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-lg font-bold text-primary">{name.slice(0, 1)}</div>;
}

/** A person with no card: their status, plus a way to resend the invite if they haven't joined. */
function EmptyPersonRow({ m, d }: { m: Member; d: FamilyData }) {
  const [busy, setBusy] = useState(false);
  const canInvite = !m.user_id && m.card_plan !== "admin";
  async function resend() {
    setBusy(true);
    try {
      const how = await shareInvite(await createInvite(d.familyId, m.id), firstName(m.name));
      toast.success(how === "copied" ? "New invite link copied. Paste it in a text or email." : "Invite shared");
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) toast.error("Couldn't make the invite. Please try again.");
    } finally { setBusy(false); }
  }
  return (
    <div className="tile flex items-center gap-4 p-4">
      <Avatar name={firstName(m.name)} />
      <div className="min-w-0 flex-1">
        <p className="text-xl font-bold">{firstName(m.name)}</p>
        <p className="text-base text-muted-foreground">{personStatus(m, d).text}</p>
      </div>
      {canInvite && <button type="button" disabled={busy} onClick={resend} className="min-h-11 shrink-0 text-base font-bold text-primary disabled:opacity-60">{busy ? "…" : "Resend invite"}</button>}
    </div>
  );
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function PointsDialog({ card, d, onClose }: { card: Card | null; d: FamilyData; onClose: () => void }) {
  const [available, setAvailable] = useState("");
  const [pending, setPending] = useState("0");
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshFamily();
  async function save() {
    if (!card || busy) return;
    let snapshot: ReturnType<typeof manualPointsSnapshot>;
    try { snapshot = manualPointsSnapshot(card.id, available, pending); }
    catch (e) { return void toast.error(e instanceof Error ? e.message : "Please check your points."); }
    setBusy(true);
    const { error } = await supabase.from("points_snapshots").insert(snapshot);
    setBusy(false);
    if (error) return void toast.error("Couldn't save. Please try again.");
    toast.success("Points saved");
    await refresh();
    setAvailable(""); setPending("0");
    onClose();
  }
  return (
    <Dialog open={!!card} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-3xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">{card ? `${cardLabel(card, d)}'s points` : ""}</DialogTitle>
        </DialogHeader>
        <PointsFields available={available} pending={pending} onAvailable={setAvailable} onPending={setPending} disabled={busy} />
        <Button disabled={busy} onClick={save} className={bigButton}>{busy ? "Saving…" : "Save"}</Button>
      </DialogContent>
    </Dialog>
  );
}
