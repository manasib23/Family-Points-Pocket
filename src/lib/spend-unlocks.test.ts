import { describe, expect, it } from "vitest";
import { answersFromTiles, spendUnlockYears, toggleSpendAnswer } from "./spend-unlocks";

const today = "2026-12-02";
describe("$75K question", () => {
  it("not sure clears everything else", () => expect(toggleSpendAnswer(["hit_last", "hit_this"], "not_sure")).toEqual(["not_sure"]));
  it("picking another option clears not sure", () => expect(toggleSpendAnswer(["not_sure"], "hit_last")).toEqual(["hit_last"]));
  it("haven't hit this year and hit this year can't both be picked", () => {
    expect(toggleSpendAnswer(["hit_this"], "not_hit_this")).toEqual(["not_hit_this"]);
    expect(toggleSpendAnswer(["not_hit_this", "hit_last"], "hit_this")).toEqual(["hit_last", "hit_this"]);
  });
  it("hit last year can go with haven't hit this year", () => expect(toggleSpendAnswer(["not_hit_this"], "hit_last")).toEqual(["not_hit_this", "hit_last"]));
  it("tapping a picked option unpicks it", () => expect(toggleSpendAnswer(["hit_last"], "hit_last")).toEqual([]));
  it("saves last year and this year", () => expect(spendUnlockYears(["hit_last", "hit_this"], today)).toEqual([2025, 2026]));
  it("saves nothing for haven't hit or not sure", () => {
    expect(spendUnlockYears(["not_hit_this"], today)).toEqual([]);
    expect(spendUnlockYears(["not_sure"], today)).toEqual([]);
  });
});

describe("reading Chase's Southwest tiles", () => {
  it("only a locked next-year box means haven't hit this year", () =>
    expect(answersFromTiles([{ through: 2027, status: "locked" }], today)).toEqual(["not_hit_this"]));
  it("redeemed this-year box plus in-use next-year box means both years", () =>
    expect(answersFromTiles([{ through: 2026, status: "redeemed" }, { through: 2027, status: "in_use" }], today)).toEqual(["hit_last", "hit_this"]));
  it("last year only", () =>
    expect(answersFromTiles([{ through: 2026, status: "in_use" }, { through: 2027, status: "locked" }], today)).toEqual(["not_hit_this", "hit_last"]));
  it("nothing readable gives no answers", () => expect(answersFromTiles([], today)).toEqual([]));
});
