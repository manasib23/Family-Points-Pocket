import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { familyQuery, type FamilyData } from "@/lib/family-data";

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header className="px-5 pb-4 pt-8">
      <h1 className="text-3xl">{title}</h1>
      {subtitle && <p className="mt-1 text-lg text-muted-foreground">{subtitle}</p>}
    </header>
  );
}

export function WithFamily({ children }: { children: (d: FamilyData) => ReactNode }) {
  const q = useQuery(familyQuery);
  if (q.isPending) return <p className="px-5 py-10 text-xl text-muted-foreground">Loading…</p>;
  if (q.isError) return <p className="px-5 py-10 text-xl text-bad">Couldn't load. Please refresh.</p>;
  return <>{children(q.data)}</>;
}

export const bigButton = "h-16 w-full rounded-2xl text-xl font-bold disabled:opacity-60";
export const bigInput = "h-16 w-full rounded-2xl border border-input bg-card px-5 text-xl outline-none focus:ring-2 focus:ring-ring";
