import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const assignCredit = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/activity", () => ({ assignCredit: (...a: unknown[]) => assignCredit(...a) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { CreditSummary } from "./credit-summary";

const card = { id: "c1", member_id: "m1", product: "sapphire_reserve", card_open_date: "2026-01-01", annual_fee: 795 };
const line = { date: "2026-07-01", description: "MYSTERY STATEMENT CREDIT", amount: 25, type: "Adjustment" };

describe("CreditSummary", () => {
  beforeEach(() => assignCredit.mockClear());

  it("says when no new credits were found", () => {
    render(<CreditSummary card={card} familyId="f1" found={{ matched: [], unmatched: [] }} onDone={async () => {}} />);
    expect(screen.getByText(/No new Chase credits found/)).toBeTruthy();
  });

  it("asks which credit an unrecognized line is, and saves the answer", async () => {
    const onDone = vi.fn().mockResolvedValue(undefined);
    render(<CreditSummary card={card} familyId="f1" found={{ matched: [], unmatched: [line] }} onDone={onDone} />);
    expect(screen.getByText(/credit we don't recognize/)).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "not_perk" } });
    await waitFor(() => expect(assignCredit).toHaveBeenCalledWith(card, "f1", "not_perk", line));
    await waitFor(() => expect(screen.queryByRole("combobox")).toBeNull());
    expect(onDone).toHaveBeenCalled();
  });
});
