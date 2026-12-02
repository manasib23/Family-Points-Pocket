import { describe, expect, it } from "vitest";
import { reconcileStatement, type ReconTx } from "./reconciliation";
import type { Bucket, Lines } from "./points";

const lines = (patch: Partial<Lines> = {}): Lines => ({ chase8: 0, hotels4: 0, flights4: 0, dining3: 0, all1: 0, lyftBonus4: 0, ...patch });
const purchase = (id: string, merchant: string, amount = 10, bucket: Bucket = "other", categorizedBy = "ai"): ReconTx => ({ id, merchant, amount: -amount, bucket, categorizedBy, kind: "sale", date: "2026-10-01", postDate: "2026-10-01" });

describe("statement learning", () => {
  it("accepts ±1 point on each of all six lines without learning", () => {
    expect(reconcileStatement([purchase("a", "ONE", 10, "dining")], lines({ chase8: 1, hotels4: -1, flights4: 1, dining3: 31, all1: -1, lyftBonus4: 1 })).kind).toBe("matched");
  });
  it("does not accept a two-point line discrepancy", () => {
    expect(reconcileStatement([purchase("a", "ONE", 10, "dining", "rule")], lines({ dining3: 32 })).kind).toBe("off");
  });
  it("moves ALL purchases and returns for one normalized AI merchant", () => {
    const txs = [purchase("a", "MYSTERY 123", 10), purchase("b", "MYSTERY 456", 20), { ...purchase("c", "MYSTERY 789", 5), amount: 5, kind: "return" as const }];
    expect(reconcileStatement(txs, lines({ dining3: 75 }))).toEqual({ kind: "learned", lines: lines({ dining3: 75 }), merchant: "MYSTERY 123", merchantKey: "MYSTERY", bucket: "dining", ids: ["a", "b", "c"] });
    expect(txs.map((tx) => tx.bucket)).toEqual(["other", "other", "other"]);
  });
  it("does not learn when two merchant moves fit", () => {
    const result = reconcileStatement([purchase("a", "ONE"), purchase("b", "TWO")], lines({ dining3: 30, all1: 10 }));
    expect(result).toEqual({ kind: "off", lines: lines({ all1: 20 }) });
  });
  it("does not learn when more than one bucket move fits within tolerance", () => {
    expect(reconcileStatement([purchase("a", "SMALL", 0.25)], lines({ all1: -1 })).kind).toBe("off");
  });
  it("does not learn when no single merchant move solves the statement", () => {
    expect(reconcileStatement([purchase("a", "ONE"), purchase("b", "TWO")], lines({ dining3: 60 })).kind).toBe("off");
  });
  it.each(["known", "memory", "rule", "manual", "user", "recon"])("protects %s categorization", (source) => {
    expect(reconcileStatement([purchase("a", "ONE", 10, "other", source)], lines({ dining3: 30 })).kind).toBe("off");
  });
  it("protects a merchant with a mix of AI and manual purchases", () => {
    expect(reconcileStatement([purchase("a", "ONE 123"), purchase("b", "ONE 456", 10, "other", "manual")], lines({ dining3: 60 })).kind).toBe("off");
  });
  it("uses the same travel-credit offsets and Lyft bonus math", () => {
    const txs: ReconTx[] = [purchase("a", "MYSTERY RIDE", 20), { id: "c", merchant: "TRAVEL CREDIT", categorizedBy: "rule", date: "2026-10-02", postDate: "2026-10-02", kind: "credit", bucket: null, creditKey: "travel", amount: 20 }];
    expect(reconcileStatement(txs, lines({ lyftBonus4: 80 }))).toEqual({ kind: "learned", lines: lines({ lyftBonus4: 80 }), merchant: "MYSTERY RIDE", merchantKey: "MYSTERY RIDE", bucket: "lyft", ids: ["a"] });
  });
  it("rejects matching grand totals when individual lines differ", () => {
    expect(reconcileStatement([purchase("a", "HOTEL", 10, "hotels", "rule")], lines({ flights4: 40 })).kind).toBe("off");
  });
});
