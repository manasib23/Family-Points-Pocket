import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, ChevronLeft, Clock, CreditCard, KeyRound, Laptop, Mail, Smartphone, User, Users, Wallet, ListChecks, Eye } from "lucide-react";
import { WithFamily, bigInput } from "@/components/page";
import { AddCardWizard } from "@/components/add-card-wizard";
import { supabase } from "@/integrations/supabase/client";
import { firstName, personStatus, useRefreshFamily, type FamilyData, type Member } from "@/lib/family-data";
import { loadPointsSplit } from "@/lib/activity";
import { localDate } from "@/lib/points";
import { createInvite, shareInvite } from "@/lib/invites";

export const Route = createFileRoute("/_authenticated/setup")({
  head: () => ({ meta: [{ title: "Get started — Family Card Perks" }] }),
  component: () => <WithFamily>{(d) => <Setup d={d} />}</WithFamily>,
});

type Plan = "admin" | "self" | "none";
type Step =
  | { k: "welcome" } | { k: "need" } | { k: "name" } | { k: "yourCard" } | { k: "myWizard" }
  | { k: "whoElse" } | { k: "howAdd"; id: string } | { k: "theirWizard"; id: string } | { k: "invite"; id: string }
  | { k: "anyoneElse" } | { k: "allSet" }
  | { k: "inviteeWelcome" } | { k: "inviteeWizard" };

/** Which of the 6 progress segments a step fills (0 = no bar). */
const PROGRESS: Partial<Record<Step["k"], number>> = { need: 1, name: 2, yourCard: 3, whoElse: 4, howAdd: 4, invite: 4, anyoneElse: 5, allSet: 6 };

function Setup({ d }: { d: FamilyData }) {
  const me = d.me;
  const isAdmin = me?.role === "admin";
  const [history, setHistory] = useState<Step[]>([{ k: isAdmin ? "welcome" : "inviteeWelcome" }]);
  const step = history[history.length - 1]!;
  const go = (s: Step) => setHistory((h) => [...h, s]);
  /** Move on without leaving the current step in history (used after a wizard so Back skips it). */
  const replace = (s: Step) => setHistory((h) => [...h.slice(0, -1), s]);
  const back = () => setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h));
  const refresh = useRefreshFamily();
  const nav = useNavigate();

  async function finish() {
    const { error } = await supabase.rpc("finish_my_setup");
    if (error) return void toast.error("Couldn't finish setup. Please try again.");
    await refresh();
    nav({ to: "/home", replace: true });
  }

  if (!me) return <p className="px-5 py-10 text-xl text-bad">We couldn't find your account. Please sign out and back in.</p>;

  const progress = PROGRESS[step.k] ?? 0;
  const canBack = history.length > 1;

  switch (step.k) {
    case "welcome":
      return <Screen icon={<Wallet />} title="Don't leave money on the table." body="See your family's points and the card credits nobody's used yet, all in one place."
        actions={<Primary onClick={() => go({ k: "need" })}>Get started</Primary>} />;

    case "need":
      return <Screen progress={progress} onBack={back} icon={<ListChecks />} title="Bear with us for a few minutes"
        body="To get your cards in, we'll need a few things from Chase. It takes about 5 minutes per card."
        actions={<><Primary onClick={() => go({ k: "name" })}>I'm ready</Primary><Secondary onClick={finish}>Set up later</Secondary></>}>
        <NeedList />
      </Screen>;

    case "name":
      return <NameStep me={me} progress={progress} onBack={back} onNext={() => go({ k: "yourCard" })} />;

    case "yourCard":
      return <YourCardStep progress={progress} onBack={back} onYes={() => go({ k: "myWizard" })} onNo={() => go({ k: "whoElse" })} />;

    case "myWizard":
      return <WizardScreen title="Add your card" onBack={back}>
        <AddCardWizard memberId={me.id} d={d} onDone={() => replace({ k: "whoElse" })} onCancel={back} cancelLabel="Back" />
      </WizardScreen>;

    case "whoElse":
      return <WhoElseStep d={d} progress={progress} onBack={canBack ? back : undefined} onAdded={(id) => go({ k: "howAdd", id })} onJustMe={() => go({ k: "allSet" })} />;

    case "howAdd": {
      const m = d.members.find((x) => x.id === step.id);
      if (!m) return <Missing onBack={back} />;
      return <HowAddStep m={m} progress={progress} onBack={back} onPicked={(plan) => go(plan === "admin" ? { k: "theirWizard", id: m.id } : { k: "invite", id: m.id })} />;
    }

    case "theirWizard": {
      const m = d.members.find((x) => x.id === step.id);
      if (!m) return <Missing onBack={back} />;
      return <WizardScreen title={`Add ${firstName(m.name)}'s card`} onBack={back}>
        <AddCardWizard memberId={m.id} d={d} onDone={() => replace({ k: "anyoneElse" })} onCancel={back} cancelLabel="Back" />
      </WizardScreen>;
    }

    case "invite": {
      const m = d.members.find((x) => x.id === step.id);
      if (!m) return <Missing onBack={back} />;
      return <InviteStep d={d} m={m} progress={progress} onBack={back} onNext={() => go({ k: "anyoneElse" })} />;
    }

    case "anyoneElse":
      return <Screen progress={progress} onBack={back} title="Anyone else?" body="Here's your family so far."
        actions={<><Primary onClick={() => go({ k: "allSet" })}>That's everyone</Primary><Outline onClick={() => go({ k: "whoElse" })}>Add another person</Outline></>}>
        <div className="w-full space-y-3">{d.members.map((m) => <PersonRow key={m.id} m={m} d={d} />)}</div>
      </Screen>;

    case "allSet":
      return <AllSetStep d={d} progress={progress} onBack={back} onFinish={finish} />;

    case "inviteeWelcome": {
      const admin = d.members.find((x) => x.role === "admin" && x.id !== me.id);
      const hasCard = d.cards.some((c) => c.member_id === me.id);
      const wantsCard = !hasCard && me.card_plan !== "none";
      const who = admin ? firstName(admin.name) : "Your family";
      return <Screen icon={<Users />} title={`${who} added you to the family`}
        body={wantsCard ? "Let's add your Sapphire Reserve so everyone can see your points and credits. Have your Chase login handy. It takes about 5 minutes." : "You can see everyone's points and which credits haven't been used yet."}
        actions={wantsCard
          ? <><Primary onClick={() => go({ k: "inviteeWizard" })}>Add my card</Primary><Secondary onClick={finish}>I'll do this later</Secondary></>
          : <Primary onClick={finish}>Take a look</Primary>}>
        {wantsCard && <NeedRow icon={<Smartphone />} main="Screenshots work" sub="Points, renewal date and which credits are unlocked, from the Chase app." />}
      </Screen>;
    }

    case "inviteeWizard":
      return <WizardScreen title="Add your card" onBack={back}>
        <AddCardWizard memberId={me.id} d={d} onDone={finish} onCancel={back} cancelLabel="Back" />
      </WizardScreen>;
  }
}

/* ---------- steps with their own state ---------- */

function NameStep({ me, progress, onBack, onNext }: { me: Member; progress: number; onBack: () => void; onNext: () => void }) {
  const [name, setName] = useState(firstName(me.name));
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshFamily();
  async function save() {
    if (!name.trim()) return void toast.error("Please type a name.");
    setBusy(true);
    const { error } = await supabase.rpc("set_my_name", { _name: name.trim() });
    setBusy(false);
    if (error) return void toast.error("Couldn't save. Please try again.");
    await refresh();
    onNext();
  }
  return <Screen progress={progress} onBack={onBack} icon={<User />} title="What should we call you?" body="This is the name your family sees."
    actions={<Primary onClick={save} disabled={busy}>{busy ? "Saving…" : "Continue"}</Primary>}>
    <Field label="Your name" value={name} onChange={setName} maxLength={40} />
  </Screen>;
}

function YourCardStep({ progress, onBack, onYes, onNo }: { progress: number; onBack: () => void; onYes: () => void; onNo: () => void }) {
  const [pick, setPick] = useState<"yes" | "no" | null>(null);
  return <Screen progress={progress} onBack={onBack} icon={<CreditCard />} title="Do you have a Sapphire Reserve?" body="If you do, we'll add yours first."
    actions={<Primary disabled={!pick} onClick={() => (pick === "yes" ? onYes() : onNo())}>Continue</Primary>}>
    <div className="w-full space-y-3">
      <Choice on={pick === "yes"} onClick={() => setPick("yes")} main="Yes, add my card" />
      <Choice on={pick === "no"} onClick={() => setPick("no")} main="No, I'm setting this up for my family" />
    </div>
  </Screen>;
}

function WhoElseStep({ d, progress, onBack, onAdded, onJustMe }: { d: FamilyData; progress: number; onBack?: (() => void) | undefined; onAdded: (id: string) => void; onJustMe: () => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshFamily();
  async function add() {
    const n = name.trim();
    if (!n) return void toast.error("Please type their name.");
    setBusy(true);
    const { data, error } = await supabase.from("family_members").insert({ family_id: d.familyId, name: n, role: "member" }).select("id").single();
    setBusy(false);
    if (error || !data) return void toast.error("Couldn't add them. Please try again.");
    await refresh();
    setName("");
    onAdded(data.id);
  }
  return <Screen progress={progress} onBack={onBack} icon={<Users />} title="Who else is in your family?"
    body="Add anyone whose card you want to track, or who should see the family's points."
    actions={<><Primary onClick={add} disabled={busy}>{busy ? "Adding…" : "Continue"}</Primary><Secondary onClick={onJustMe}>{d.members.length > 1 ? "That's everyone" : "It's just me"}</Secondary></>}>
    <Field label="Their name" value={name} onChange={setName} maxLength={40} placeholder="e.g. Dad" />
  </Screen>;
}

function HowAddStep({ m, progress, onBack, onPicked }: { m: Member; progress: number; onBack: () => void; onPicked: (p: Plan) => void }) {
  const [pick, setPick] = useState<Plan | null>(m.card_plan);
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshFamily();
  const name = firstName(m.name);
  async function next() {
    if (!pick) return;
    setBusy(true);
    const { error } = await supabase.from("family_members").update({ card_plan: pick }).eq("id", m.id);
    setBusy(false);
    if (error) return void toast.error("Couldn't save. Please try again.");
    await refresh();
    onPicked(pick);
  }
  return <Screen progress={progress} onBack={onBack} icon={<CreditCard />} title={`How should we add ${name}'s card?`} body="Whoever has the Chase login for the card should add it."
    actions={<Primary onClick={next} disabled={!pick || busy}>{busy ? "Saving…" : "Continue"}</Primary>}>
    <div className="w-full space-y-3">
      <Choice on={pick === "admin"} onClick={() => setPick("admin")} main="I'll add it now" sub={`I can sign in to ${name}'s Chase account`} />
      <Choice on={pick === "self"} onClick={() => setPick("self")} main={`${name} will add it`} sub="We'll make an invite to send them" />
      <Choice on={pick === "none"} onClick={() => setPick("none")} main={`${name} doesn't have one`} sub="They just want to see the family's points" />
    </div>
  </Screen>;
}

function InviteStep({ d, m, progress, onBack, onNext }: { d: FamilyData; m: Member; progress: number; onBack: () => void; onNext: () => void }) {
  const name = firstName(m.name);
  const [email, setEmail] = useState(m.email ?? "");
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshFamily();
  async function make() {
    const e = email.trim().toLowerCase();
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return void toast.error("That email doesn't look right.");
    setBusy(true);
    try {
      // Saving the email also links them automatically if they sign up with it.
      if (e !== (m.email ?? "")) {
        const { error } = await supabase.from("family_members").update({ email: e || null }).eq("id", m.id);
        if (error) throw error;
      }
      setCode(await createInvite(d.familyId, m.id));
      await refresh();
    } catch { toast.error("Couldn't make the invite. Please try again."); }
    finally { setBusy(false); }
  }
  async function send() {
    if (!code) return;
    try { toast.success((await shareInvite(code, name)) === "copied" ? "Invite link copied. Paste it in a text or email." : "Invite shared"); }
    catch { /* closed the share sheet */ }
  }
  const plan = m.card_plan === "none" ? "see the family's points" : "join and add their card";
  return <Screen progress={progress} onBack={onBack} icon={<Mail />} title={`Invite ${name}`}
    body={code ? `Send ${name} this link. It works once and lasts 7 days.` : `${name} will get a link to ${plan}. It works once and lasts 7 days.`}
    actions={code
      ? <><Primary onClick={send}>Send invite link</Primary><Secondary onClick={onNext}>Continue</Secondary></>
      : <><Primary onClick={make} disabled={busy}>{busy ? "Making invite…" : "Make invite link"}</Primary><Secondary onClick={onNext}>I'll invite them later</Secondary></>}>
    {code
      ? <div className="w-full rounded-2xl border border-input bg-card p-4 text-center"><p className="text-base text-muted-foreground">Invite code</p><p className="text-3xl font-bold tracking-widest">{code}</p></div>
      : <Field label={`${name}'s email (optional)`} type="email" value={email} onChange={setEmail} hint="If they sign up with this email, they'll join your family automatically." />}
  </Screen>;
}

function AllSetStep({ d, progress, onBack, onFinish }: { d: FamilyData; progress: number; onBack: () => void; onFinish: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const total = useQuery({
    queryKey: ["setup-total", d.cards.map((c) => c.id).join(",")],
    queryFn: async () => { const day = localDate(); const parts = await Promise.all(d.cards.map((c) => loadPointsSplit(c, day))); return parts.reduce((s, p) => s + (p?.available ?? 0), 0); },
  }).data;
  return <Screen progress={progress} onBack={onBack} icon={<CheckCircle2 />} iconTone="good" title="You're all set." body={d.cards.length ? "Here's where your family stands today." : "Add a card anytime to start tracking points and credits."}
    actions={<>
      <p className="flex items-center justify-center gap-2 pb-1 text-base text-muted-foreground"><Users className="size-5" aria-hidden /> <span>Add more people or cards anytime in the <b className="text-foreground">Family</b> tab.</span></p>
      <Primary disabled={busy} onClick={async () => { setBusy(true); await onFinish(); setBusy(false); }}>{busy ? "One moment…" : "Go to Home"}</Primary>
    </>}>
    {d.cards.length > 0 && (
      <div className="w-full rounded-3xl bg-primary p-6 text-primary-foreground shadow-soft">
        <p className="text-lg opacity-80">Family total</p>
        <p className="mt-1 text-5xl font-bold">{total === undefined ? "…" : total.toLocaleString()}</p>
        <p className="text-lg opacity-80">available points</p>
      </div>
    )}
  </Screen>;
}

/* ---------- small pieces ---------- */

function PersonRow({ m, d }: { m: Member; d: FamilyData }) {
  const s = personStatus(m, d);
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-input bg-card p-4">
      <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-lg font-bold text-primary">{firstName(m.name).slice(0, 1)}</div>
      <div className="flex-1">
        <p className="text-lg font-bold">{firstName(m.name)}{m.id === d.me?.id ? " (you)" : ""}</p>
        <p className={`text-base ${s.done ? "text-good" : "text-muted-foreground"}`}>{s.text}</p>
      </div>
      {s.done ? <CheckCircle2 className="size-6 text-good" aria-hidden /> : m.card_plan === "none" ? <Eye className="size-6 text-muted-foreground" aria-hidden /> : <Clock className="size-6 text-muted-foreground" aria-hidden />}
    </div>
  );
}

function NeedList() {
  return <div className="w-full space-y-4">
    <NeedRow icon={<KeyRound />} main="Your Chase login" sub="Or the login of whoever's card you're adding." />
    <NeedRow icon={<Smartphone />} main="Screenshots work" sub="Points, renewal date and which credits are unlocked, straight from the Chase app." />
    <NeedRow icon={<Laptop />} main="A computer helps" sub="The activity file only downloads from chase.com. You can skip it and do it later." />
  </div>;
}

function NeedRow({ icon, main, sub }: { icon: ReactNode; main: string; sub: string }) {
  return <div className="flex w-full items-start gap-4 text-left">
    <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted text-primary [&>svg]:size-6">{icon}</div>
    <div><p className="text-lg font-bold">{main}</p><p className="text-base text-muted-foreground">{sub}</p></div>
  </div>;
}

function Screen({ progress = 0, onBack, icon, iconTone, title, body, children, actions }: {
  progress?: number; onBack?: (() => void) | undefined; icon?: ReactNode; iconTone?: "good"; title: string; body?: string; children?: ReactNode; actions: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col px-6 pb-8 pt-5">
      <div className="flex h-11 items-center gap-3">
        {onBack ? <button type="button" onClick={onBack} aria-label="Back" className="-ml-2 flex size-11 items-center justify-center rounded-xl"><ChevronLeft className="size-7" /></button> : <div className="size-11" />}
        {progress > 0 && <div className="flex flex-1 gap-1.5" aria-label={`Step ${progress} of 6`}>{Array.from({ length: 6 }, (_, i) => <div key={i} className={`h-1 flex-1 rounded-full ${i < progress ? "bg-primary" : "bg-border"}`} />)}</div>}
        <div className="size-11" />
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-5 py-8 text-center">
        {icon && <div className={`flex size-[72px] items-center justify-center rounded-[22px] [&>svg]:size-9 ${iconTone === "good" ? "bg-good-soft text-good" : "bg-muted text-primary"}`}>{icon}</div>}
        <h1 className="text-[32px] leading-tight">{title}</h1>
        {body && <p className="text-lg text-muted-foreground">{body}</p>}
        {children && <div className="mt-2 w-full">{children}</div>}
      </div>
      <div className="flex flex-col gap-2.5">{actions}</div>
    </main>
  );
}

function WizardScreen({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  return (
    <main className="mx-auto min-h-[100dvh] max-w-md px-6 pb-8 pt-5">
      <div className="flex h-11 items-center"><button type="button" onClick={onBack} aria-label="Back" className="-ml-2 flex size-11 items-center justify-center rounded-xl"><ChevronLeft className="size-7" /></button></div>
      <h1 className="mt-2 text-[32px] leading-tight">{title}</h1>
      {children}
    </main>
  );
}

function Missing({ onBack }: { onBack: () => void }) {
  return <Screen onBack={onBack} title="That person was removed" actions={<Primary onClick={onBack}>Go back</Primary>} />;
}

function Choice({ on, onClick, main, sub }: { on: boolean; onClick: () => void; main: string; sub?: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`flex w-full items-center gap-4 rounded-2xl p-4 text-left ${on ? "border-2 border-primary bg-primary/5" : "border-[1.5px] border-input bg-card"}`}>
      <span className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-primary" : "border-muted-foreground/40"}`}>{on && <span className="size-3 rounded-full bg-primary" />}</span>
      <span><span className="block text-lg font-bold">{main}</span>{sub && <span className="block text-base text-muted-foreground">{sub}</span>}</span>
    </button>
  );
}

function Field({ label, value, onChange, hint, type = "text", maxLength, placeholder }: { label: string; value: string; onChange: (v: string) => void; hint?: string; type?: string; maxLength?: number; placeholder?: string }) {
  return (
    <label className="block w-full space-y-2 text-left">
      <span className="block text-base font-bold">{label}</span>
      <input type={type} className={bigInput} value={value} maxLength={maxLength} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {hint && <span className="block text-base text-muted-foreground">{hint}</span>}
    </label>
  );
}

const Primary = ({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) =>
  <button type="button" onClick={onClick} disabled={disabled} className="h-14 w-full rounded-2xl bg-primary text-xl font-bold text-primary-foreground disabled:opacity-60">{children}</button>;
const Outline = ({ onClick, children }: { onClick: () => void; children: ReactNode }) =>
  <button type="button" onClick={onClick} className="h-14 w-full rounded-2xl border-[1.5px] border-input bg-card text-xl font-bold">{children}</button>;
const Secondary = ({ onClick, children }: { onClick: () => void; children: ReactNode }) =>
  <button type="button" onClick={onClick} className="h-11 w-full text-lg font-bold text-primary">{children}</button>;
