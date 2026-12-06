import { describe, it, expect } from "vitest";
import { toCsvRow, type PlaidTransaction } from "./plaid";

const tx = (name: string, amount: number, extra: Partial<PlaidTransaction> = {}): PlaidTransaction => ({ date: "2026-07-02", authorized_date: "2026-07-01", name, amount, category: "Food & Drink", ...extra });

describe("toCsvRow", () => {
  it("turns a purchase into a negative Sale", () => {
    expect(toCsvRow(tx("TRADER JOES #123", 42.5))).toEqual({
      transactionDate: "2026-07-01", postDate: "2026-07-02", description: "TRADER JOES #123", category: "Food & Drink", type: "Sale", amount: -42.5, memo: "",
    });
  });
  it("turns a refund into a positive Return", () => {
    const r = toCsvRow(tx("AMAZON MKTPLACE", -19.99));
    expect(r.type).toBe("Return");
    expect(r.amount).toBe(19.99);
  });
  it("turns a payment into a positive Payment", () => {
    const r = toCsvRow(tx("AUTOMATIC PAYMENT - THANK YOU", -500));
    expect(r.type).toBe("Payment");
    expect(r.amount).toBe(500);
  });
  it("marks membership and interest lines as Fee", () => {
    expect(toCsvRow(tx("ANNUAL MEMBERSHIP FEE", 795)).type).toBe("Fee");
    expect(toCsvRow(tx("PURCHASE INTEREST CHARGE", 12.34)).type).toBe("Fee");
    expect(toCsvRow(tx("ANNUAL MEMBERSHIP FEE", 795)).amount).toBe(-795);
  });
  it("turns a statement credit into a positive Adjustment", () => {
    const r = toCsvRow(tx("$300 TRAVEL STATEMENT CREDIT", -300));
    expect(r.type).toBe("Adjustment");
    expect(r.amount).toBe(300);
  });
  it("falls back to the posted date and handles array categories", () => {
    const r = toCsvRow(tx("SHELL OIL", 30, { authorized_date: null, category: ["Travel", "Gas"] }));
    expect(r.transactionDate).toBe("2026-07-02");
    expect(r.category).toBe("Travel");
  });
});
