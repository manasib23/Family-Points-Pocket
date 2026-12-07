import { afterEach, describe, it, expect, vi } from "vitest";
import { startingPointsBalance, localDate, manualPointsSnapshot, firstUploadStartDate, computeLines, linesTotal, parseChaseCsv, dedupeKey, ruleBucket, creditKeyFor, labelKey, matchCredits as mc, parseStatementText, type EstTx } from "./points";

const sale = (amount: number, bucket: EstTx["bucket"], postDate = "2026-07-01"): EstTx => ({ date: postDate, postDate, amount: -amount, kind: "sale", bucket });

describe("manual points balances", () => {
  it("adds 163,180 available and 14,191 pending to 177,371", () => {
    expect(startingPointsBalance("163,180", "14,191")).toBe(177371);
  });
  it("accepts zero pending and rejects invalid point counts", () => {
    expect(startingPointsBalance("163180", "0")).toBe(163180);
    for (const invalid of ["", "-1", "1.5", "abc"]) expect(() => startingPointsBalance(invalid, "0")).toThrow();
  });
});

describe("browser-local calendar dates", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
  it("uses the local day west of UTC", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    expect(localDate("2026-11-23T01:00:00Z")).toBe("2026-11-22");
  });
  it("uses the local day east of UTC", () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    expect(localDate("2026-11-22T18:00:00Z")).toBe("2026-11-23");
  });
  it("saves available plus pending with today's local as_of_date", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-23T01:00:00Z"));
    expect(manualPointsSnapshot("card", "163,180", "14,191")).toEqual({ card_id: "card", balance: 177371, available: 163180, pending: 14191, is_estimate: false, source: "manual", as_of_date: "2026-11-22" });
  });
  it("starts January 1 when the renewal has already happened", () => {
    expect(firstUploadStartDate("2027-06-24", new Date(2026, 10, 22))).toBe("2026-01-01");
  });
  it("starts at last year's renewal when this year's is still ahead", () => {
    expect(firstUploadStartDate("2027-06-24", new Date(2026, 2, 1))).toBe("2025-06-24");
  });
  it("counts a renewal today as on or before today", () => {
    expect(firstUploadStartDate("2027-06-24", new Date(2026, 5, 24))).toBe("2026-01-01");
  });
  it("calculates the upload year in local time on New Year's Eve", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    expect(firstUploadStartDate("2027-06-24", new Date("2027-01-01T01:00:00Z"))).toBe("2026-01-01");
  });
  it("calculates the upload year in local time on New Year's Day", () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    expect(firstUploadStartDate("2027-06-24", new Date("2026-12-31T18:00:00Z"))).toBe("2026-06-24");
  });
});

describe("points estimation", () => {
  it("rounds each line away from zero, not per transaction", () => {
    const l = computeLines([sale(6.765, "lyft"), sale(6.765, "lyft")]); // $13.53 Lyft
    expect(l.lyftBonus4).toBe(55); // 54.12 -> 55
    expect(l.all1).toBe(14);
  });
  it("refunds reduce their bucket and can go negative, rounding away from zero", () => {
    const l = computeLines([{ date: "2026-07-01", postDate: "2026-07-01", amount: 49.9, kind: "return", bucket: "flights" }]);
    expect(l.flights4).toBe(-200); // -199.6 -> -200
  });
  it("travel credit strips flight points", () => {
    const l = computeLines([sale(300, "flights"), { date: "2026-07-02", postDate: "2026-07-02", amount: 300, kind: "credit", bucket: null, creditKey: "travel" }]);
    expect(l.flights4).toBe(0);
  });
  it("travel credit on Lyft only removes the 1x base, keeps the 4x bonus", () => {
    const l = computeLines([sale(20, "lyft"), { date: "2026-07-02", postDate: "2026-07-02", amount: 20, kind: "credit", bucket: null, creditKey: "travel" }]);
    expect(l.lyftBonus4).toBe(80);
    expect(l.all1).toBe(0);
  });
  it("dining credits do not remove points", () => {
    const l = computeLines([sale(100, "dining"), { date: "2026-07-02", postDate: "2026-07-02", amount: 50, kind: "credit", bucket: null, creditKey: "dining" }]);
    expect(l.dining3).toBe(300);
  });
  it("totals the six lines", () => expect(linesTotal({ chase8: 8, dining3: 3 })).toBe(11));
});

describe("CSV + rules", () => {
  const csv = `Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n06/30/2026,07/01/2026,"LYFT   *RIDE TUE 5PM",Travel,Sale,-13.53,\n07/02/2026,07/02/2026,AUTOMATIC PAYMENT - THANK,,Payment,500.00,`;
  it("parses Chase columns and dates", () => {
    const rows = parseChaseCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ transactionDate: "2026-06-30", postDate: "2026-07-01", amount: -13.53, type: "Sale" });
  });
  it("dedupes on dates + description + amount", () => {
    const [a] = parseChaseCsv(csv);
    expect(dedupeKey(a!)).toBe(dedupeKey({ ...a! }));
  });
  it("Airbnb is 1x, Lyft cancel fee is 1x, TST* is dining but flagged", () => {
    expect(ruleBucket("AIRBNB * HM123")!.bucket).toBe("vacation_rentals");
    expect(ruleBucket("LYFT *CANCEL FEE")!.bucket).toBe("other");
    expect(ruleBucket("TST*RADIUS")).toMatchObject({ bucket: "dining", confidence: "Low" });
    expect(ruleBucket("TST*GANGNAM MARKET")!.bucket).toBe("other");
  });
  it("maps credit adjustments", () => {
    expect(creditKeyFor("TRAVEL CREDIT $300/YEAR")).toBe("travel");
    expect(creditKeyFor("DOORDASH CREDIT")).toBeNull();
  });
  it("reads statement summary text", () => {
    const p = parseStatementText("Opening/Closing Date 05/25/26 - 06/24/26 ... 3X on dining 318 4X bonus on Lyft 55 Total points earned 8,149");
    expect(p).toMatchObject({ periodStart: "2026-05-25", periodEnd: "2026-06-24", total: 8149 });
    expect(p.lines.dining3).toBe(318);
    expect(p.lines.lyftBonus4).toBe(55);
  });
});

import { matchCredits, parsePdfCredits, txKind } from "./points";
describe("credit matching", () => {
  it("matches credits by keyword and lists unknown ones", () => {
    const r = matchCredits([
      { date: "2026-03-02", description: "DINING CREDIT", amount: 50, type: "Adjustment" },
      { date: "2026-03-03", description: "HOTEL CREDIT $250/YEAR", amount: 10, type: "Adjustment" },
      { date: "2026-03-04", description: "MYSTERY CREDIT", amount: 25, type: "Adjustment" },
      { date: "2026-03-05", description: "STARBUCKS", amount: -5, type: "Sale" },
      { date: "2026-03-06", description: "Payment Thank You", amount: 500, type: "Payment" },
    ]);
    expect(r.matched.map((m) => [m.key, m.amount])).toEqual([["dining", 50], ["chase_hotels", 10]]);
    expect(r.unmatched.map((u) => u.description)).toEqual(["MYSTERY CREDIT"]);
  });
  it("reads credit lines from statement text, skipping payments", () => {
    const rows = parsePdfCredits("01/05 Payment Thank You-Mobile -1,200.00\n12/28 TRAVEL CREDIT $300/YEAR -300.00\n01/10 STARBUCKS 5.25", "2026-01-24");
    expect(rows.map((r) => [r.transactionDate, r.description, r.amount])).toEqual([["2025-12-28", "TRAVEL CREDIT $300/YEAR", 300]]);
  });
});

import { findAnnualFeeDate } from "./points";
describe("findAnnualFeeDate", () => {
  const row = (d: string, desc: string, amount: number, type = "Sale") => ({ transactionDate: d, postDate: d, description: desc, category: "", type, amount, memo: "" });
  it("picks the latest annual fee charge", () => {
    expect(findAnnualFeeDate([row("2025-06-24", "ANNUAL MEMBERSHIP FEE", -795, "Fee"), row("2026-06-24", "ANNUAL MEMBERSHIP FEE", -795, "Fee"), row("2026-07-01", "STARBUCKS", -5)])).toBe("2026-06-24");
  });
  it("uses the first statement closing date on or after the fee", () => {
    expect(findAnnualFeeDate([
      row("2026-05-24", "PURCHASE INTEREST CHARGE", -20, "Fee"),
      row("2026-06-01", "ANNUAL MEMBERSHIP FEE", -795, "Fee"),
      row("2026-07-24", "PURCHASE INTEREST CHARGE", -35, "Fee"),
      row("2026-06-24", "PURCHASE INTEREST CHARGE", -245, "Fee"),
    ])).toBe("2026-06-24");
  });
  it("returns null without a fee", () => {
    expect(findAnnualFeeDate([row("2026-07-01", "STARBUCKS", -5)])).toBeNull();
  });
});

import { isChaseOffer, closeDateIn, splitPoints } from "./points";
describe("ten fixes rules", () => {
  it("Offer: rows are never credits", () => {
    expect(isChaseOffer("Offer: DoorDash")).toBe(true);
    expect(creditKeyFor("Offer: DoorDash credit")).toBeNull();
    expect(matchCredits([{ date: "2026-03-02", description: "Offer: Starbucks", amount: 5, type: "Adjustment" }])).toEqual({ matched: [], unmatched: [] });
  });
  it("Hubbard Inn is not a hotel by rule", () => expect(ruleBucket("HUBBARD INN")).toBeNull());
  it("close day 31 uses Feb 28", () => expect(closeDateIn(2026, 1, 31)).toBe("2026-02-28"));
  it("rolls pending into available at the close date", () => {
    const s = splitPoints({ available: 1000, pending: 50, asOf: "2026-11-10", fromStatement: false }, [sale(10, "other", "2026-11-20"), sale(20, "other", "2026-11-26")], 24, "2026-11-28");
    expect(s).toEqual({ available: 1060, pending: 20, estimated: true });
  });
  it("keeps entered pending before the close date", () => {
    expect(splitPoints({ available: 1000, pending: 50, asOf: "2026-11-10", fromStatement: false }, [], 24, "2026-11-20")).toEqual({ available: 1000, pending: 50, estimated: false });
  });
});

describe("confirmed Chase credit labels", () => {
  it("SWA Chase Travel is southwest, not chase_hotels", () => expect(creditKeyFor("SWA CHASE TRAVEL $500/YR")).toBe("southwest"));
  it("Hotel Credit is chase_hotels", () => expect(creditKeyFor("Hotel Credit $250/year")).toBe("chase_hotels"));
  it("Dining credit is dining", () => expect(creditKeyFor("DINING CREDIT $300/YEAR")).toBe("dining"));
  it("StubHub credit is stubhub", () => expect(creditKeyFor("STUBHUB CREDIT $300/YEAR")).toBe("stubhub"));
  it("Travel credit is travel", () => expect(creditKeyFor("TRAVEL CREDIT $300/YEAR")).toBe("travel"));
  it("unconfirmed perk credits are unmatched, offers are skipped", () => {
    const r = matchCredits([
      { date: "2026-03-01", description: "EDIT CREDIT $500/YEAR", amount: 250, type: "Adjustment" },
      { date: "2026-03-02", description: "Offer:Hubbard Inn", amount: 5, type: "Adjustment" },
    ]);
    expect(r.matched).toEqual([]);
    expect(r.unmatched.map((u) => u.description)).toEqual(["EDIT CREDIT $500/YEAR"]);
  });
  it("a TSA-looking Sale is never a credit", () => {
    const r = matchCredits([{ date: "2026-03-01", description: "TSAOCAA NEPTUNE BEACH", amount: -12, type: "Sale" }]);
    expect(r.matched).toEqual([]); expect(r.unmatched).toEqual([]);
    expect(creditKeyFor("TSAOCAA NEPTUNE BEACH")).toBeNull();
  });
  it("unknown CSV types like Reversal parse and count as non-purchases", () => {
    const rows = parseChaseCsv("Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n03/01/2026,03/02/2026,SOMETHING,,Reversal,12.00,");
    expect(rows[0]!.type).toBe("Reversal");
    expect(txKind("Reversal")).toBe("ignore");
  });
});

describe("credit label memory", () => {
  it("normalizes label keys", () => {
    expect(labelKey("EDIT CREDIT $500/YEAR")).toBe("EDIT CREDIT /YEAR");
    expect(labelKey("  edit  credit $1,000.00/year 12 ")).toBe("EDIT CREDIT /YEAR");
  });
  it("remembered labels match; not_perk is skipped silently", () => {
    const mem = new Map([["EDIT CREDIT /YEAR", "edit"], ["MYSTERY CREDIT", "not_perk"]]);
    const r = mc([
      { date: "2026-07-01", description: "EDIT CREDIT $500/YEAR", amount: 100, type: "Adjustment" },
      { date: "2026-07-01", description: "MYSTERY CREDIT", amount: 5, type: "Adjustment" },
    ], mem);
    expect(r.matched.map((m) => m.key)).toEqual(["edit"]);
    expect(r.unmatched).toEqual([]);
  });
});

import { newestFirst } from "./points";
describe("newestFirst", () => {
  it("sorts by post date, newest first, falling back to transaction date", () => {
    const rows = [
      { id: "a", date: "2026-08-02", post_date: "2026-08-03" },
      { id: "b", date: "2026-11-19", post_date: null },
      { id: "c", date: "2026-09-05", post_date: "2026-09-06" },
    ];
    expect(newestFirst(rows).map((r) => r.id)).toEqual(["b", "c", "a"]);
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "c"]);
  });
});
