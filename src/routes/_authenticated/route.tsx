import { createFileRoute, Link, Navigate, Outlet, redirect, useLocation } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { familyQuery } from "@/lib/family-data";
import { Home, CreditCard, Scale, Upload, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
  },
  component: Layout,
});

const tabs = [
  { to: "/home", label: "Home", icon: Home },
  { to: "/credits", label: "Credits", icon: CreditCard },
  { to: "/worth", label: "Worth it?", icon: Scale },
  { to: "/cards", label: "Family", icon: Users },
] as const;

function Layout() {
  const path = useLocation({ select: (l) => l.pathname });
  const family = useQuery(familyQuery);
  const inSetup = path === "/setup";
  // First sign-in (or a newly invited person): send them through setup before the tabs.
  // Strict null check: before migration 0011 the column is missing (undefined) and nobody is redirected.
  if (!inSetup && family.data?.me && family.data.me.onboarded_at === null) return <Navigate to="/setup" replace />;
  if (inSetup) return <Outlet />;
  // Credits is a wide table; every other page keeps a narrow reading column.
  const wide = path === "/credits";
  return (
    <div className="min-h-screen pb-28 md:pb-10">
      {/* Computer: navy top bar with tabs and Upload. Phone: bottom tab bar. */}
      <header className="sticky top-0 z-40 hidden bg-primary text-primary-foreground md:block">
        <div className="mx-auto flex max-w-6xl items-center gap-10 px-8">
          <Link to="/home" className="py-4 text-lg font-bold">Family Points Pocket</Link>
          <nav className="flex gap-7">
            {tabs.map((t) => (
              <Link key={t.to} to={t.to} className="border-b-[3px] border-transparent pb-[13px] pt-4 font-semibold text-white/75 hover:text-white"
                activeProps={{ className: "!border-white !text-white" }}>
                {t.label}
              </Link>
            ))}
          </nav>
          <Link to="/activity" className="ml-auto flex h-10 items-center gap-2 rounded-lg bg-white px-4 font-semibold text-primary">
            <Upload className="size-5" /> Upload statement
          </Link>
        </div>
      </header>
      <main className={`mx-auto ${wide ? "max-w-6xl md:px-4" : "max-w-xl"}`}>
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur md:hidden">
        <div className="mx-auto grid max-w-xl grid-cols-4">
          {tabs.map((t) => (
            <Link
              key={t.to}
              to={t.to}
              className="flex h-18 flex-col items-center justify-center gap-1 py-2 text-sm text-muted-foreground"
              activeProps={{ className: "text-primary font-bold" }}
            >
              <t.icon className="size-6" strokeWidth={2} />
              {t.label}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
