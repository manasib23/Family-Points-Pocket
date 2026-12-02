import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PENDING_INVITE_KEY } from "./join";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Family Card Perks" },
      { name: "description", content: "Sign in to see your family's card points and credits." },
      { property: "og:title", content: "Sign in — Family Card Perks" },
      { property: "og:description", content: "Sign in to see your family's card points and credits." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const nav = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  async function sendReset(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
    setBusy(false);
    if (error) return void toast.error(error.message);
    setResetSent(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const pending = localStorage.getItem(PENDING_INVITE_KEY);
    const afterAuth = () => (pending ? nav({ to: "/join", search: { code: pending } }) : nav({ to: "/home" }));
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        afterAuth();
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: pending ? `${window.location.origin}/join?code=${encodeURIComponent(pending)}` : window.location.origin } });
        if (error) throw error;
        if (data.session) afterAuth();
        else setSent(true);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That didn't work. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sent)
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
        <h1 className="text-3xl">Check your email</h1>
        <p className="mt-4 text-xl text-muted-foreground">We sent a link to {email}. Tap it to finish signing up.</p>
      </main>
    );

  const fieldCls = "h-16 w-full rounded-2xl border border-input bg-card px-5 text-xl outline-none focus:ring-2 focus:ring-ring";
  if (forgot)
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
        <h1 className="text-4xl">Reset your password</h1>
        {resetSent ? (
          <p className="mt-6 text-xl text-muted-foreground">If {email} has an account, we've emailed a link. Tap it to choose a new password.</p>
        ) : (
          <form onSubmit={sendReset} className="mt-8 space-y-5">
            <p className="text-lg text-muted-foreground">Type your email and we'll send you a link to set a new password.</p>
            <label className="block">
              <span className="mb-2 block text-lg font-bold">Email</span>
              <input className={fieldCls} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <button disabled={busy} className="h-16 w-full rounded-2xl bg-primary text-xl font-bold text-primary-foreground disabled:opacity-60">{busy ? "One moment…" : "Send reset link"}</button>
          </form>
        )}
        <button onClick={() => { setForgot(false); setResetSent(false); }} className="mt-6 py-3 text-lg text-primary underline">Back to sign in</button>
      </main>
    );

  const field = "h-16 w-full rounded-2xl border border-input bg-card px-5 text-xl outline-none focus:ring-2 focus:ring-ring";
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <h1 className="text-4xl">{mode === "in" ? "Welcome back" : "Create your account"}</h1>
      <form onSubmit={submit} className="mt-8 space-y-5">
        <label className="block">
          <span className="mb-2 block text-lg font-bold">Email</span>
          <input className={field} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-2 block text-lg font-bold">Password</span>
          <input className={field} type="password" required minLength={6} autoComplete={mode === "in" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {mode === "in" && (
          <button type="button" onClick={() => setForgot(true)} className="py-2 text-lg text-primary underline">Forgot password?</button>
        )}
        <button disabled={busy} className="h-16 w-full rounded-2xl bg-primary text-xl font-bold text-primary-foreground disabled:opacity-60">
          {busy ? "One moment…" : mode === "in" ? "Sign in" : "Create account"}
        </button>
      </form>
      <button onClick={() => setMode(mode === "in" ? "up" : "in")} className="mt-6 py-3 text-lg text-primary underline">
        {mode === "in" ? "First time here? Create an account" : "Already have an account? Sign in"}
      </button>
    </main>
  );
}
