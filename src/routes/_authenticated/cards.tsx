import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Plus, Trash2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader, WithFamily, bigButton, bigInput } from "@/components/page";
import { cardLabel, firstName, useRefreshFamily, type FamilyData, type Member } from "@/lib/family-data";
import { DEFAULT_PRODUCT, getProduct, money, niceDate } from "@/lib/benefits";
import { supabase } from "@/integrations/supabase/client";
import { PointsFields } from "@/components/points-fields";
import { Button } from "@/components/ui/button";
import { manualPointsSnapshot } from "@/lib/points";
import { SouthwestQuestion } from "@/components/southwest-question";
import type { Card } from "@/lib/family-data";

export const Route = createFileRoute("/_authenticated/cards")({
  head: () => ({ meta: [{ title: "Family — Family Card Perks" }, { name: "description", content: "Family members and their cards." }, { property: "og:title", content: "Family — Family Card Perks" }, { property: "og:description", content: "Family members and their cards." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <WithFamily>{(d) => <CardsScreen d={d} />}</WithFamily>,
});

function CardsScreen({ d }: { d: FamilyData }) {
  const isAdmin = d.me?.role === "admin";
  const refresh = useRefreshFamily();
  const qc = useQueryClient();
  const nav = useNavigate();

  async function run(p: PromiseLike<{ error: unknown }>, ok: string) {
    const { error } = await p;
    if (error) return void toast.error("Couldn't save. Please try again.");
    toast.success(ok);
    refresh();
  }

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    nav({ to: "/auth", replace: true });
  }

  return (
    <>
      <PageHeader title="Family" subtitle={isAdmin ? "Add people and their cards" : "Only the family admin can make changes here"} />
      <div className="space-y-4 px-5">
        {d.me && <MyName d={d} />}
        {d.members.map((m) => (
          <MemberBlock key={m.id} m={m} d={d} isAdmin={isAdmin} run={run} />
        ))}
        {isAdmin && <Invites d={d} />}
        {isAdmin && d.me && <AddMember familyId={d.me.family_id} run={run} />}
        <button onClick={signOut} className={`${bigButton} mt-6 border border-input bg-card text-foreground`}>Sign out</button>
        {d.me && <p className="pb-4 text-center text-base text-muted-foreground">Signed in as {firstName(d.me.name)}</p>}
      </div>
    </>
  );
}

function MyName({ d }: { d: FamilyData }) {
  const [name, setName] = useState(d.me ? firstName(d.me.name) : "");
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshFamily();
  async function save() {
    if (!name.trim()) return void toast.error("Please type a name.");
    setBusy(true);
    const { error } = await supabase.rpc("set_my_name", { _name: name.trim() });
    setBusy(false);
    if (error) return void toast.error("Couldn't save. Please try again.");
    toast.success("Name saved");
    refresh();
  }
  return (
    <div className="tile space-y-3 p-5">
      <label className="block text-xl font-bold" htmlFor="my-name">Your name</label>
      <p className="text-base text-muted-foreground">This is what your family sees across the app.</p>
      <input id="my-name" className={bigInput} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
      <button disabled={busy} onClick={save} className={`${bigButton} bg-primary text-primary-foreground`}>Save name</button>
    </div>
  );
}

type Run = (p: PromiseLike<{ error: unknown }>, ok: string) => Promise<unknown>;

function MemberBlock({ m, d, isAdmin, run }: { m: Member; d: FamilyData; isAdmin: boolean; run: Run }) {
  const [adding, setAdding] = useState(false);
  const [openDate, setOpenDate] = useState("");
  const [fee, setFee] = useState(String(DEFAULT_PRODUCT.defaultFee));
  const [available, setAvailable] = useState("");
  const [pending, setPending] = useState("0");
  const [busy, setBusy] = useState(false);
  const [createdCardId, setCreatedCardId] = useState<string | null>(null);
  const [swCard, setSwCard] = useState<Card | null>(null);
  const refresh = useRefreshFamily();
  const cards = d.cards.filter((c) => c.member_id === m.id);
  const isMe = m.id === d.me?.id;

  async function addCard() {
    if (busy) return;
    if (!openDate) return void toast.error("Please pick the renewal date.");
    let snapshot: ReturnType<typeof manualPointsSnapshot>;
    try { snapshot = manualPointsSnapshot("", available, pending); }
    catch (e) { return void toast.error(e instanceof Error ? e.message : "Please check your points."); }
    const annualFee = Number(fee);
    if (!fee.trim() || !Number.isFinite(annualFee) || annualFee < 0) return void toast.error("Please enter a valid yearly fee.");
    setBusy(true);
    try {
      let id = createdCardId;
      let created: Card | null = id ? { id, member_id: m.id, product: DEFAULT_PRODUCT.id, card_open_date: openDate, annual_fee: Number(fee) } : null;
      if (!id) {
        const { data, error } = await supabase.from("cards").insert({ member_id: m.id, product: DEFAULT_PRODUCT.id, card_open_date: openDate, annual_fee: annualFee }).select("*").single();
        if (error) throw error;
        if (!data) throw new Error("Couldn't add the card.");
        id = data.id;
        created = data as Card;
        // Retain the saved card on a points-save failure so retrying cannot add it twice.
        setCreatedCardId(id);
      }
      const { error } = await supabase.from("points_snapshots").insert({ ...snapshot, card_id: id });
      if (error) throw error;
      toast.success("Card and points added");
      setAdding(false); setOpenDate(""); setAvailable(""); setPending("0"); setCreatedCardId(null);
      await refresh();
      if (created && getProduct(created.product).id === "sapphire_reserve") setSwCard(created);
    } catch {
      toast.error("Couldn't finish saving. Please try Add card again.");
    } finally { setBusy(false); }
  }

  return (
    <div className="tile p-5">
      <SouthwestQuestion card={swCard} open={swCard !== null} onClose={() => setSwCard(null)} />
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl">{firstName(m.name)}</h2>
          <p className="text-base text-muted-foreground">
            {m.role === "admin" ? "Admin" : "Can view and mark credits"}
            {m.email ? ` · ${m.email}` : ""}
            {!m.user_id && m.email ? " · not signed up yet" : ""}
          </p>
        </div>
        {isAdmin && !isMe && (
          <button
            aria-label={`Remove ${firstName(m.name)}`}
            onClick={() => confirm(`Remove ${firstName(m.name)} and their cards?`) && run(supabase.from("family_members").delete().eq("id", m.id), "Removed")}
            className="flex size-12 items-center justify-center rounded-xl text-bad"
          >
            <Trash2 className="size-6" />
          </button>
        )}
      </div>
      <ul className="mt-3 space-y-2">
        {cards.map((c) => (
          <li key={c.id} className="flex items-center justify-between rounded-2xl bg-muted p-4">
            <div>
              <p className="text-lg font-bold">{getProduct(c.product).name}</p>
              <p className="text-base text-muted-foreground">Renewal {niceDate(c.card_open_date)} · {money(c.annual_fee)}/yr</p>
              {getProduct(c.product).id === "sapphire_reserve" && <button onClick={() => setSwCard(c)} className="mt-1 min-h-12 text-lg font-bold text-primary">Southwest credit status</button>}
            </div>
            {isAdmin && (
              <button
                aria-label={`Remove ${cardLabel(c, d)}'s card`}
                onClick={() => confirm("Remove this card?") && run(supabase.from("cards").delete().eq("id", c.id), "Card removed")}
                className="flex size-12 items-center justify-center rounded-xl text-bad"
              >
                <Trash2 className="size-6" />
              </button>
            )}
          </li>
        ))}
        {cards.length === 0 && <li className="text-lg text-muted-foreground">No cards yet.</li>}
      </ul>
      {isAdmin &&
        (adding ? (
          <div className="mt-4 space-y-3">
            <p className="text-lg font-bold">{DEFAULT_PRODUCT.name}</p>
            <label htmlFor={`renewal-${m.id}`} className="block text-lg font-bold">Card renewal date</label>
            <p className="text-base text-muted-foreground">In the Chase app or chase.com, go to Benefits and find the travel credit renewal date.</p>
            <input id={`renewal-${m.id}`} type="date" className={bigInput} value={openDate} onChange={(e) => setOpenDate(e.target.value)} disabled={busy || !!createdCardId} />
            <label htmlFor={`fee-${m.id}`} className="block text-lg font-bold">Yearly fee ($)</label>
            <input id={`fee-${m.id}`} inputMode="numeric" className={bigInput} value={fee} onChange={(e) => setFee(e.target.value)} disabled={busy || !!createdCardId} />
            <PointsFields available={available} pending={pending} onAvailable={setAvailable} onPending={setPending} disabled={busy} />
            <Button onClick={addCard} disabled={busy} className={bigButton}>{busy ? "Saving…" : "Add card"}</Button>
          </div>
        ) : (
          <button onClick={() => setAdding(true)} className="mt-3 flex h-14 items-center gap-2 text-lg font-bold text-primary">
            <Plus className="size-6" /> Add a card for {firstName(m.name)}
          </button>
        ))}
    </div>
  );
}

function AddMember({ familyId, run }: { familyId: string; run: Run }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  return (
    <div className="tile space-y-3 p-5">
      <h2 className="text-2xl">Add a family member</h2>
      <input className={bigInput} placeholder="Name, e.g. Grandma" value={name} onChange={(e) => setName(e.target.value)} />
      <input className={bigInput} type="email" placeholder="Their email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} />
      <p className="text-base text-muted-foreground">If you add their email, they'll join this family when they create an account with it.</p>
      <button
        onClick={async () => {
          if (!name.trim()) return void toast.error("Please type a name.");
          await run(supabase.from("family_members").insert({ family_id: familyId, name: name.trim(), email: email.trim() || null, role: "member" }), "Added");
          setName("");
          setEmail("");
        }}
        className={`${bigButton} bg-primary text-primary-foreground`}
      >
        Add person
      </button>
    </div>
  );
}

function Invites({ d }: { d: FamilyData }) {
  const open = d.members.filter((m) => !m.user_id);
  const [memberId, setMemberId] = useState("");
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ["invites"],
    queryFn: async () => {
      const { data, error } = await supabase.from("family_invites").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const link = (code: string) => `${window.location.origin}/join?code=${code}`;
  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => toast.success("Copied"));

  async function create() {
    const m = memberId || open[0]?.id;
    if (!m) return void toast.error("Everyone already has an account.");
    setBusy(true);
    const { error } = await supabase.from("family_invites").insert({ family_id: d.me!.family_id, member_id: m });
    setBusy(false);
    if (error) return void toast.error("Couldn't create the invite.");
    toast.success("Invite created");
    q.refetch();
  }
  async function revoke(id: string) {
    const { error } = await supabase.from("family_invites").update({ revoked_at: new Date().toISOString() }).eq("id", id);
    if (error) return void toast.error("Couldn't cancel it.");
    q.refetch();
  }

  const name = (id: string) => d.members.find((m) => m.id === id)?.name ?? "Removed person";
  const status = (i: { accepted_at: string | null; revoked_at: string | null; expires_at: string }) =>
    i.accepted_at ? "Joined" : i.revoked_at ? "Cancelled" : new Date(i.expires_at) < new Date() ? "Expired" : "Waiting";

  return (
    <div className="tile space-y-3 p-5">
      <h2 className="text-2xl">Invite someone</h2>
      <p className="text-base text-muted-foreground">Send them a link. It works once and lasts 7 days.</p>
      {open.length > 0 ? (
        <>
          <label className="block text-lg font-bold">Who is this invite for?</label>
          <select className={bigInput} value={memberId || open[0]!.id} onChange={(e) => setMemberId(e.target.value)}>
            {open.map((m) => <option key={m.id} value={m.id}>{firstName(m.name)}</option>)}
          </select>
          <button disabled={busy} onClick={create} className={`${bigButton} bg-primary text-primary-foreground`}>Invite someone</button>
        </>
      ) : (
        <p className="text-lg">Everyone here already has an account.</p>
      )}
      <ul className="space-y-2">
        {(q.data ?? []).map((i) => {
          const st = status(i);
          return (
            <li key={i.id} className="rounded-2xl bg-muted p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-lg font-bold">{name(i.member_id)} · {st}</p>
                {st === "Waiting" && <button onClick={() => revoke(i.id)} className="h-12 px-3 text-lg font-bold text-bad">Cancel</button>}
              </div>
              {st === "Waiting" && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button onClick={() => copy(link(i.code))} className="flex h-12 items-center gap-2 rounded-xl bg-card px-4 text-lg font-bold text-primary"><Copy className="size-5" /> Copy link</button>
                  <button onClick={() => copy(i.code)} className="flex h-12 items-center gap-2 rounded-xl bg-card px-4 text-lg font-bold tracking-widest">{i.code}</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
