import { describe, it, expect } from "vitest";
import { BUCKETS, RESERVE_BUCKETS, bucketLabel, bucketRate, computeLines, estimatePoints, linesTotal, ruleBucket, splitPoints, type Bucket, type EstTx } from "./points";
import { reconcileStatement, type ReconTx } from "./reconciliation";

const PREF = "sapphire_preferred", RES = "sapphire_reserve";
const sale = (amount: number, bucket: Bucket, postDate = "2026-07-01"): EstTx => ({ date: postDate, postDate, amount: -amount, kind: "sale", bucket });

describe("Preferred earn rates", () => {
  const cases: [Bucket, number][] = [
    ["chase_travel", 5], ["dining", 3], ["streaming", 3], ["online_groceries", 3], ["gas_ev", 3], ["vacation_rentals", 3],
    ["other_travel", 2], ["hotels", 2], ["flights", 2], ["lyft", 2], ["other", 1], ["zero", 0],
  ];
  it.each(cases)("%s earns %ix", (bucket, rate) => {
    expect(bucketRate(bucket, PREF)).toBe(rate);
    expect(estimatePoints([sale(100, bucket)], PREF)).toBe(100 * rate);
  });
  it("has a rate for every bucket", () => BUCKETS.forEach((b) => expect(bucketRate(b, PREF)).toBeGreaterThanOrEqual(0)));
  it("rounds away from zero once per rate tier, and refunds go negative", () => {
    expect(estimatePoints([sale(0.34, "dining"), sale(0.34, "gas_ev")], PREF)).toBe(3); // 2.04 -> 3 (one tier)
    expect(estimatePoints([{ date: "2026-07-01", postDate: "2026-07-01", amount: 10.1, kind: "return", bucket: "streaming" }], PREF)).toBe(-31);
  });
  it("labels show the Preferred rate", () => {
    expect(bucketLabel("chase_travel", PREF)).toBe("Chase Travel (5x)");
    expect(bucketLabel("other_travel", PREF)).toBe("Other travel (2x)");
    expect(bucketLabel("streaming", PREF)).toBe("Streaming (3x)");
  });
  it("splitPoints uses the product's rates", () => {
    const base = { available: 1000, pending: 0, asOf: "2026-11-10", fromStatement: false };
    const txs = [sale(10, "streaming", "2026-11-20")];
    expect(splitPoints(base, txs, 24, "2026-11-21", PREF).pending).toBe(30);
    expect(splitPoints(base, txs, 24, "2026-11-21", RES).pending).toBe(10);
    expect(splitPoints(base, txs, 24, "2026-11-21").pending).toBe(10);
  });
});

describe("Reserve is unchanged", () => {
  it("keeps its rates and labels", () => {
    expect(RESERVE_BUCKETS.map((b) => bucketRate(b, RES))).toEqual([8, 4, 4, 3, 5, 1, 0]);
    expect(bucketLabel("chase_travel", RES)).toBe("Chase Travel (8x)");
    expect(bucketLabel("hotels", RES)).toBe("Hotels booked direct (4x)");
    expect(bucketLabel("lyft", RES)).toBe("Lyft (5x)");
    expect(bucketLabel("other", RES)).toBe("Everything else (1x)");
    expect(bucketLabel("zero", RES)).toBe("No points (0x)");
    expect(bucketLabel("dining", undefined)).toBe("Dining (3x)");
  });
  it("new buckets are 1x on Reserve and land on the all-purchases line", () => {
    for (const b of ["streaming", "gas_ev", "online_groceries", "vacation_rentals", "other_travel"] as Bucket[]) {
      expect(bucketRate(b, RES)).toBe(1);
      expect(computeLines([sale(100, b)])).toEqual(computeLines([sale(100, "other")]));
      expect(estimatePoints([sale(100, b)], RES)).toBe(100);
    }
  });
  it("estimatePoints equals the six-line total", () => {
    const txs = [sale(6.765, "lyft"), sale(300, "flights"), sale(50, "dining"), sale(12.3, "other"), sale(10, "gas_ev")];
    expect(estimatePoints(txs, RES)).toBe(linesTotal(computeLines(txs)));
    expect(estimatePoints(txs)).toBe(linesTotal(computeLines(txs)));
  });
  it("travel credit still offsets a new travel bucket like it did for 'other'", () => {
    const credit: EstTx = { date: "2026-07-02", postDate: "2026-07-02", amount: 300, kind: "credit", bucket: null, creditKey: "travel" };
    expect(computeLines([sale(300, "other_travel"), credit])).toEqual(computeLines([sale(300, "other"), credit]));
  });
  it("unknown products behave like Reserve", () => expect(bucketRate("dining", "mystery")).toBe(3));
  it("reconciliation does not become ambiguous because of 1x-equivalent buckets", () => {
    const tx = (id: string, merchant: string, bucket: Bucket): ReconTx => ({ id, merchant, amount: -10, bucket, categorizedBy: "ai", kind: "sale", date: "2026-10-01", postDate: "2026-10-01" });
    const lines = { chase8: 0, hotels4: 0, flights4: 0, dining3: 30, all1: 0, lyftBonus4: 0 };
    expect(reconcileStatement([tx("a", "MYSTERY", "other")], lines)).toMatchObject({ kind: "learned", bucket: "dining" });
  });
});

describe("product-neutral classification rules", () => {
  it.each([
    ["NETFLIX.COM", "streaming"], ["SPOTIFY USA", "streaming"], ["SHELL OIL 123", "gas_ev"], ["CHARGEPOINT NETWORK", "gas_ev"],
    ["INSTACART*ORDER", "online_groceries"], ["UBER *TRIP", "other_travel"], ["PARKING GARAGE", "other_travel"], ["UBER EATS", "other"],
  ] as const)("%s -> %s", (desc, bucket) => expect(ruleBucket(desc)!.bucket).toBe(bucket));
});
