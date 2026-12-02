import { createFileRoute, Link, Navigate, Outlet, redirect, useLocation } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { familyQuery } from "@/lib/family-data";
import { Home, CreditCard, Scale, Users } from "lucide-react";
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
  return (
    <div className="mx-auto min-h-screen max-w-xl pb-28">
      <Outlet />
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur">
        <div className="mx-auto grid max-w-xl grid-cols-4">
          {tabs.map((t) => (
            <Link
              key={t.to}
              to={t.to}
              className="flex h-20 flex-col items-center justify-center gap-1 text-base text-muted-foreground"
              activeProps={{ className: "text-primary font-bold" }}
            >
              <t.icon className="size-7" strokeWidth={2} />
              {t.label}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
