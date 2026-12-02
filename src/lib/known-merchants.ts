import type { Bucket } from "./points";

// Shared across every family. Add entries as [merchantKey("CHASE MERCHANT NAME")]: "dining".
// Always normalize names with merchantKey() from points.ts before saving a key.
// Chase rates: 8x -> chase_travel, 4x -> hotels/flights (by name), 3x -> dining,
// 1x -> other, 0 -> zero; Lyft rides -> lyft. No entries yet.
export const KNOWN_MERCHANTS: Record<string, Bucket> = {};
