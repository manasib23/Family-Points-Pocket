import { useId } from "react";
import { bigInput } from "@/components/page";

export function PointsFields({ available, pending, onAvailable, onPending, disabled = false }: {
  available: string;
  pending: string;
  onAvailable: (value: string) => void;
  onPending: (value: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <label htmlFor={`${id}-available`} className="block text-lg font-bold">Available points</label>
        <p id={`${id}-available-help`} className="text-base text-muted-foreground">The big number on the Chase Rewards page.</p>
        <input id={`${id}-available`} aria-describedby={`${id}-available-help`} className={bigInput} inputMode="numeric" value={available} onChange={(e) => onAvailable(e.target.value)} disabled={disabled} />
      </div>
      <div className="space-y-1">
        <label htmlFor={`${id}-pending`} className="block text-lg font-bold">Pending points</label>
        <p id={`${id}-pending-help`} className="text-base text-muted-foreground">Right next to Available points on the Chase Rewards page.</p>
        <input id={`${id}-pending`} aria-describedby={`${id}-pending-help`} className={bigInput} inputMode="numeric" value={pending} onChange={(e) => onPending(e.target.value)} disabled={disabled} />
      </div>
    </div>
  );
}
