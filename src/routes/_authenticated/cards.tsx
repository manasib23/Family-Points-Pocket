import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Settings, Trash2 } from "lucide-react";
import { PageHeader, WithFamily, bigButton, bigInput } from "@/components/page";
import { cardLabel, firstName, useRefreshFamily, type FamilyData, type Member } from "@/lib/family-data";
import { getProduct, money, niceDate } from "@/lib/benefits";
import { supabase } from "@/integrations/supabase/client";
import { AddCardWizard } from "@/components/add-card-wizard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createInvite, shareInvite } from "@/lib/invites";

export const Route = createFileRoute("/_authenticated/cards")({
  head: () => ({ meta: [{ title: "Family — Family Card Perks" }, { name: "description", content: "Family members and their cards." }, { property: "og:title", content: "Family — Family Card Perks" }, { property: "og:description", content: "Family members and their cards." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <WithFamily>{(d) => <CardsScreen d={d} />}</WithFamily>,
});

function CardsScreen({ d }: { d: FamilyData }) {
  const [addingFor, setAddingFor] = useState<string | null>(null);
  const [settingsFor, setSettingsFor] = useState<Member | null>(null);
  return (
    <>
      <PageHeader title="Family" subtitle="Add people and their cards" />
      <div className="space-y-4 px-5 pb-4">
        {d.members.map((m) => (
          <MemberBlock key={m.id} m={m} d={d} adding={addingFor === m.id} setAdding={(on) => setAddingFor(on ? m.id : null)} onSettings={() => setSettingsFor(m)} />
        ))}
        {d.me && <AddMember d={d} onAddCardNow={(id) => setAddingFor(id)} />}
      </div>
      <PersonSettings key={settingsFor?.id ?? "closed"} m={settingsFor} d={d} onClose={() => setSettingsFor(null)} />
    </>
  );
}

/** Where someone stands: admin, joined, or not signed up yet. */
function memberStatus(m: Member) {
  const base = m.role === "admin" ? "Admin" : m.user_id ? "Joined" : "Not joined yet";
  return m.card_plan === "none" && m.role !== "admin" ? `${base} · viewing only` : base;
}

async function sendInvite(d: FamilyData, m: Member) {
  try {
    const how = await shareInvite(await createInvite(d.familyId, m.id), firstName(m.name));
    toast.success(how === "copied" ? "Invite link copied. Paste it in a text or email." : "Invite shared");
  } catch (e) {
    if (!(e instanceof DOMException && e.name === "AbortError")) toast.error("Couldn't make the invite. Please try again.");
  }
}

function MemberBlock({ m, d, adding, setAdding, onSettings }: { m: Member; d: FamilyData; adding: boolean; setAdding: (on: boolean) => void; onSettings: () => void }) {
  const isAdmin = d.me?.role === "admin";
  const isMe = m.id === d.me?.id;
  const refresh = useRefreshFamily();
  const [inviting, setInviting] = useState(false);
  const cards = d.cards.filter((c) => c.member_id === m.id);

  async function removeCard(id: string) {
    if (!confirm("Remove this card? Its points, uploads and credits are deleted too.")) return;
    const { error } = await supabase.from("cards").delete().eq("id", id);
    if (error) return void toast.error("Couldn't remove it. Please try again.");
    toast.success("Card removed");
    refresh();
  }

  return (
    <div className="tile p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl">{firstName(m.name)}{isMe ? " (you)" : ""}</h2>
          <p className="text-base text-muted-foreground">{memberStatus(m)}</p>
          {!m.user_id && (
            <button type="button" disabled={inviting} onClick={async () => { setInviting(true); await sendInvite(d, m); setInviting(false); }} className="mt-1 min-h-11 text-lg font-bold text-primary disabled:opacity-60">
              {inviting ? "Making invite…" : "Send invite link"}
            </button>
          )}
        </div>
        <button type="button" aria-label={`Settings for ${firstName(m.name)}`} onClick={onSettings} className="flex size-12 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted">
          <Settings className="size-6" />
        </button>
      </div>
      <ul className="mt-3 space-y-2">
        {cards.map((c) => (
          <li key={c.id} className="flex items-center justify-between rounded-2xl bg-muted p-4">
            <div>
              <p className="text-lg font-bold">{getProduct(c.product).name}</p>
              <p className="text-base text-muted-foreground">Renewal {niceDate(c.card_open_date)} · {money(c.annual_fee)}/yr</p>
            </div>
            {isAdmin && (
              <button aria-label={`Remove ${cardLabel(c, d)}'s card`} onClick={() => removeCard(c.id)} className="flex size-12 items-center justify-center rounded-xl text-bad">
                <Trash2 className="size-6" />
              </button>
            )}
          </li>
        ))}
        {cards.length === 0 && <li className="text-lg text-muted-foreground">No cards yet.</li>}
      </ul>
      {adding ? (
        <AddCardWizard memberId={m.id} d={d} onDone={() => setAdding(false)} />
      ) : (
        <button onClick={() => setAdding(true)} className="mt-3 flex h-14 items-center gap-2 text-lg font-bold text-primary">
          <Plus className="size-6" /> {isMe ? "Add your card" : `Add a card for ${firstName(m.name)}`}
        </button>
      )}
    </div>
  );
}

/** Gear menu: rename, invite, sign out (you) or remove (admin, others). */
function PersonSettings({ m, d, onClose }: { m: Member | null; d: FamilyData; onClose: () => void }) {
  const [name, setName] = useState(m ? firstName(m.name) : "");
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshFamily();
  const qc = useQueryClient();
  const nav = useNavigate();
  const isMe = !!m && m.id === d.me?.id;
  const canRemove = !!m && !isMe && d.me?.role === "admin";

  async function save() {
    if (!m) return;
    if (!name.trim()) return void toast.error("Please type a name.");
    setBusy(true);
    const { error } = isMe
      ? await supabase.rpc("set_my_name", { _name: name.trim() })
      : await supabase.rpc("update_member", { _member: m.id, _name: name.trim(), _card_plan: null });
    setBusy(false);
    if (error) return void toast.error("Couldn't save. Please try again.");
    toast.success("Name saved");
    await refresh();
    onClose();
  }
  async function remove() {
    if (!m || !confirm(`Remove ${firstName(m.name)} and their cards? This can't be undone.`)) return;
    setBusy(true);
    const { error } = await supabase.from("family_members").delete().eq("id", m.id);
    setBusy(false);
    if (error) return void toast.error("Couldn't remove them. Please try again.");
    toast.success("Removed");
    await refresh();
    onClose();
  }
  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    nav({ to: "/auth", replace: true });
  }

  return (
    <Dialog open={!!m} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="rounded-3xl">
        <DialogHeader><DialogTitle className="text-2xl">{m ? (isMe ? "Your settings" : `${firstName(m.name)}'s settings`) : ""}</DialogTitle></DialogHeader>
        {m && (
          <div className="space-y-4">
            <label className="block space-y-2">
              <span className="block text-lg font-bold">Name</span>
              <span className="block text-base text-muted-foreground">This is what the family sees across the app.</span>
              <input className={bigInput} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <Button disabled={busy} onClick={save} className={bigButton}>{busy ? "Saving…" : "Save name"}</Button>
            {!m.user_id && <button type="button" disabled={busy} onClick={() => sendInvite(d, m)} className={`${bigButton} border border-input bg-card text-foreground`}>Send invite link</button>}
            {isMe && <button type="button" onClick={signOut} className={`${bigButton} border border-input bg-card text-foreground`}>Sign out</button>}
            {canRemove && <button type="button" disabled={busy} onClick={remove} className="h-12 w-full text-lg font-bold text-bad">Remove {firstName(m.name)} from the family</button>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

type Plan = "admin" | "self" | "none";

/** Add a person, then ask how their card gets added (same choices as first-time setup). */
function AddMember({ d, onAddCardNow }: { d: FamilyData; onAddCardNow: (id: string) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<{ id: string; name: string } | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const refresh = useRefreshFamily();

  async function add() {
    const n = name.trim();
    if (!n) return void toast.error("Please type a name.");
    setBusy(true);
    const { data, error } = await supabase.from("family_members").insert({ family_id: d.familyId, name: n, role: "member" }).select("id").single();
    setBusy(false);
    if (error || !data) return void toast.error("Couldn't add them. Please try again.");
    await refresh();
    setName(""); setPlan(null); setCode(null);
    setAdded({ id: data.id, name: n });
  }
  async function choose() {
    if (!added || !plan) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("update_member", { _member: added.id, _name: null, _card_plan: plan });
      if (error) throw error;
      await refresh();
      if (plan === "admin") { onAddCardNow(added.id); setAdded(null); }
      else setCode(await createInvite(d.familyId, added.id));
    } catch { toast.error("Couldn't save. Please try again."); }
    finally { setBusy(false); }
  }
  async function send() {
    if (!code || !added) return;
    try { toast.success((await shareInvite(code, added.name)) === "copied" ? "Invite link copied. Paste it in a text or email." : "Invite shared"); }
    catch { /* closed the share sheet */ }
  }
  const who = added ? firstName(added.name) : "";

  return (
    <div className="tile space-y-3 p-5">
      <h2 className="text-2xl">Add a family member</h2>
      <input className={bigInput} placeholder="Name, e.g. Grandma" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
      <button disabled={busy} onClick={add} className={`${bigButton} bg-primary text-primary-foreground`}>Add person</button>
      <Dialog open={!!added} onOpenChange={(o) => !o && !busy && setAdded(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-3xl">
          <DialogHeader><DialogTitle className="text-2xl">{code ? `Invite ${who}` : `How should we add ${who}'s card?`}</DialogTitle></DialogHeader>
          {code ? (
            <div className="space-y-4">
              <p className="text-lg text-muted-foreground">Send {who} this link. It works once and lasts 7 days.</p>
              <div className="rounded-2xl border border-input bg-card p-4 text-center"><p className="text-base text-muted-foreground">Invite code</p><p className="text-3xl font-bold tracking-widest">{code}</p></div>
              <Button onClick={send} className={bigButton}>Send invite link</Button>
              <button type="button" onClick={() => setAdded(null)} className="h-12 w-full text-lg font-bold text-primary">Done</button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-lg text-muted-foreground">Whoever has the Chase login for the card should add it.</p>
              <PlanChoice on={plan === "admin"} onClick={() => setPlan("admin")} main="I'll add it now" sub={`I can sign in to ${who}'s Chase account`} />
              <PlanChoice on={plan === "self"} onClick={() => setPlan("self")} main={`${who} will add it`} sub="We'll make an invite to send them" />
              <PlanChoice on={plan === "none"} onClick={() => setPlan("none")} main={`${who} doesn't have one`} sub="They just want to see the family's points" />
              <Button disabled={!plan || busy} onClick={choose} className={bigButton}>{busy ? "Saving…" : "Continue"}</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PlanChoice({ on, onClick, main, sub }: { on: boolean; onClick: () => void; main: string; sub: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`flex w-full items-center gap-4 rounded-2xl p-4 text-left ${on ? "border-2 border-primary bg-primary/5" : "border-[1.5px] border-input bg-card"}`}>
      <span className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-primary" : "border-muted-foreground/40"}`}>{on && <span className="size-3 rounded-full bg-primary" />}</span>
      <span><span className="block text-lg font-bold">{main}</span><span className="block text-base text-muted-foreground">{sub}</span></span>
    </button>
  );
}
