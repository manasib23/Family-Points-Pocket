import { describe, expect, it } from "vitest";
import { currentPeriod, daysLeft, creditsUsedThisCardYear, isStale, toISO, parseISO, usageStatus, getProduct, isAvailable } from "./benefits";

const today = parseISO("2026-11-01");

describe("benefit rules", () => {
  it("has the Reserve credit amounts", () => {
    const c = Object.fromEntries(getProduct("sapphire_reserve").credits.map((r) => [r.key, r.amount]));
    expect(c).toEqual({ travel: 300, dining: 150, stubhub: 150, edit_hotels: 500, chase_hotels: 250, doordash: 15, lyft: 10, peloton: 10, global_entry: 120, apple: 0, dashpass: 0, ihg: 0, lounges: 0, southwest: 500, shops: 250, hyatt_explorist: 0, ihg_diamond: 0, swa_alist: 0 });
    expect(getProduct("sapphire_reserve").defaultFee).toBe(795);
    expect(getProduct("chase_sapphire_reserve").id).toBe("sapphire_reserve");
  });
  it("has the Preferred credits and $95 fee", () => {
    const p = getProduct("sapphire_preferred");
    expect(p.defaultFee).toBe(95);
    expect(Object.fromEntries(p.credits.map((r) => [r.key, r.amount]))).toEqual({ chase_hotels: 100, doordash: 10, dashpass: 0, apple: 0, global_entry: 120 });
  });
  it("one-time credits end on their expiry date", () => {
    const r = getProduct("sapphire_reserve").credits.find((x) => x.key === "chase_hotels")!;
    expect(isAvailable(r, parseISO("2026-12-31"))).toBe(true);
    expect(isAvailable(r, parseISO("2027-01-01"))).toBe(false);
    expect(toISO(currentPeriod("one_time", "2024-03-15", today, r.expiresOn).end)).toBe("2027-01-01");
  });
  it("every-4-years windows start on the open date", () => {
    const p = currentPeriod("every_4_years", "2021-05-01", today);
    expect([toISO(p.start), toISO(p.end)]).toEqual(["2025-05-01", "2029-05-01"]);
  });
  it("half-year resets Jul 1 and Jan 1", () => {
    const p = currentPeriod("half_year", "2024-03-15", today);
    expect([toISO(p.start), toISO(p.end)]).toEqual(["2026-07-01", "2027-01-01"]);
    expect(daysLeft(p.end, today)).toBe(61);
  });
  it("card year runs from the open-date anniversary", () => {
    const p = currentPeriod("anniversary_year", "2024-03-15", today);
    expect([toISO(p.start), toISO(p.end)]).toEqual(["2026-03-15", "2027-03-15"]);
  });
  it("monthly and calendar periods", () => {
    expect(toISO(currentPeriod("monthly", "2024-03-15", today).end)).toBe("2026-12-01");
    expect(toISO(currentPeriod("calendar_year", "2024-03-15", today).start)).toBe("2026-01-01");
  });
  it("points older than 30 days are stale", () => {
    expect(isStale("2026-09-30", today)).toBe(true);
    expect(isStale("2026-10-15", today)).toBe(false);
  });
  it("usage status", () => {
    expect(usageStatus(150, 150)).toBe("used");
    expect(usageStatus(60, 150)).toBe("partial");
    expect(usageStatus(0, 150)).toBe("unused");
  });
  it("sums only this card year's usage", () => {
    const total = creditsUsedThisCardYear("2024-03-15", [
      { period_start: "2026-03-15", amount_used: 300 },
      { period_start: "2026-07-01", amount_used: 150 },
      { period_start: "2025-07-01", amount_used: 150 },
    ], today);
    expect(total).toBe(450);
  });
});

import { creditSection, getProduct as gp } from "./benefits";
describe("credit sections", () => {
  const r = (k: string) => gp("sapphire_reserve").credits.find((c) => c.key === k)!;
  it("DoorDash is a $15 monthly app credit", () => { expect(r("doordash").amount).toBe(15); expect(creditSection(r("doordash"))).toBe("app"); });
  it("Lyft is an app credit", () => expect(creditSection(r("lyft"))).toBe("app"));
  it("Global Entry is a Chase credit on Reserve", () => { expect(creditSection(r("global_entry"))).toBe("chase"); expect(r("global_entry").amount).toBe(120); });
  it("IHG, Lounge, Apple, DashPass are turn-on perks", () => ["ihg", "lounges", "apple", "dashpass"].forEach((k) => expect(creditSection(r(k))).toBe("perk")));
});
