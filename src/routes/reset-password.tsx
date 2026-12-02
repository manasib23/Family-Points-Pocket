import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Choose a new password — Family Card Perks" },
      { name: "description", content: "Set a new password for your Family Card account." },
      { property: "og:title", content: "Choose a new password — Family Card Perks" },
      { property: "og:description", content: "Set a new password for your Family Card account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const nav = useNavigate();
  const [ready, setReady] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => { if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") setReady(true); });
    if (window.location.hash.includes("type=recovery")) setReady(true);
    supabase.auth.getSession().then(({ data: s }) => { if (s.session) setReady(true); });
    return () => data.subscription.unsubscribe();
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (pw !== pw2) return void toast.error("The two passwords don't match.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success("Password updated");
    nav({ to: "/home" });
  }

  const field = "h-16 w-full rounded-2xl border border-input bg-card px-5 text-xl outline-none focus:ring-2 focus:ring-ring";
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <h1 className="text-4xl">Choose a new password</h1>
      {!ready ? (
        <p className="mt-6 text-xl text-muted-foreground">Open this page from the reset link in your email.</p>
      ) : (
        <form onSubmit={save} className="mt-8 space-y-5">
          <label className="block">
            <span className="mb-2 block text-lg font-bold">New password</span>
            <input className={field} type="password" required minLength={6} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-2 block text-lg font-bold">Type it again</span>
            <input className={field} type="password" required minLength={6} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </label>
          <button disabled={busy} className="h-16 w-full rounded-2xl bg-primary text-xl font-bold text-primary-foreground disabled:opacity-60">{busy ? "One moment…" : "Save new password"}</button>
        </form>
      )}
    </main>
  );
}
