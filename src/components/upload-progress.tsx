import { Progress as Bar } from "@/components/ui/progress";

export function UploadProgress({ pct, label }: { pct: number; label: string }) {
  return (
    <div className="space-y-2" role="status" aria-live="polite">
      <Bar value={pct} className="h-3" />
      <p className="text-lg text-muted-foreground">{label} {Math.round(pct)}%</p>
    </div>
  );
}
