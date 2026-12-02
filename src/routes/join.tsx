import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { bigButton, bigInput } from "@/components/page";

export const PENDING_INVITE_KEY = "pendingInvite";

export const Route = createFileRoute("/join")({
  validateSearch: (s: Record<string, unknown>) => ({ code: typeof s['code'] === "string" ? s['code'] : undefined }),
  head: () => ({
    meta: [
      { title: "Join your family — Family Card Perks" },
      { name: "description", content: "Use your invite to join your family's card perks tracker." },
      { property: "og:title", content: "Join your family — Family Card Perks" },
      { property: "og:description", content: "Use your invite to join your family's card perks tracker." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: JoinPage,
});

function JoinPage() {
  const { code: urlCode } = Route.useSearch();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [code, setCode] = useState(urlCode ?? "");
  const [info, setInfo] = useState<{ family_name: string; member_name: string } | null | "bad">(null);
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const c = urlCode ?? localStorage.getItem(PENDING_INVITE_KEY) ?? "";
    if (c) setCode(c);
    supabase.auth.getUser().then(({ data }) => setSignedIn(!!data.user));
  }, [urlCode]);

  useEffect(() => {
    const c = code.trim();
    if (c.length < 8) return setInfo(null);
    supabase.rpc("invite_preview", { _code: c }).then(({ data }) => setInfo(data?.[0] ?? "bad"));
  }, [code]);

  async function go() {
    const c = code.trim();
    if (!signedIn) {
      localStorage.setItem(PENDING_INVITE_KEY, c);
      return nav({ to: "/auth" });
    }
    setBusy(true);
    const { error } = await supabase.rpc("accept_invite", { _code: c });
    setBusy(false);
    if (error) return void toast.error(error.message);
    localStorage.removeItem(PENDING_INVITE_KEY);
    toast.success("You've joined the family!");
    await qc.invalidateQueries();
    nav({ to: "/home" });
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <h1 className="text-4xl">Join your family</h1>
      {info && info !== "bad" ? (
        <p className="mt-4 text-xl">
          You're invited to <b>{info.family_name}</b> as <b>{info.member_name}</b>.
        </p>
      ) : (
        <p className="mt-4 text-xl text-muted-foreground">Type the invite code you were sent.</p>
      )}
      <input className={`${bigInput} mt-6 uppercase tracking-widest`} placeholder="Invite code" value={code} onChange={(e) => setCode(e.target.value)} />
      {info === "bad" && <p className="mt-3 text-lg text-bad">This invite isn't valid. It may be used, cancelled or expired.</p>}
      <button disabled={busy || !info || info === "bad"} onClick={go} className={`${bigButton} mt-6 bg-primary text-primary-foreground`}>
        {busy ? "One moment…" : signedIn ? "Join family" : "Sign in or create account to join"}
      </button>
    </main>
  );
}
