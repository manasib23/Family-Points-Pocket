import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) throw redirect({ to: "/home" });
  },
  head: () => ({
    meta: [
      { title: "Family Card Perks — points and credits, made simple" },
      { name: "description", content: "See everyone's card points and which credits are still unused, in big plain English." },
      { property: "og:title", content: "Family Card Perks" },
      { property: "og:description", content: "See everyone's card points and which credits are still unused." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Landing,
});

function Landing() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <p className="text-lg font-bold text-primary">Family Card Perks</p>
      <h1 className="mt-3 text-4xl leading-tight">Don't leave money on the table.</h1>
      <p className="mt-4 text-xl text-muted-foreground">
        See everyone's points, and which card credits haven't been used yet — in plain English.
      </p>
      <Link to="/auth" className="mt-10 flex h-16 items-center justify-center rounded-2xl bg-primary text-xl font-bold text-primary-foreground">
        Sign in
      </Link>
    </main>
  );
}
