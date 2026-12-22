import { describe, expect, test } from "vitest";
import { isSamePage, samePageState } from "./samePage";

describe("a replace that renames the page", () => {
  const to = { state: samePageState("/entries/new", { plannerReturn: { from: "/planner" } }) };

  test("keeps the state it carries", () => {
    expect(to.state).toMatchObject({ plannerReturn: { from: "/planner" } });
  });

  test("is the same page for a replace of the path it names", () => {
    expect(isSamePage("/entries/new", to, "REPLACE")).toBe(true);
  });

  test("is spent by that navigation: Back, Forward and a link with its state are leaves", () => {
    expect(isSamePage("/entries/new", to, "POP")).toBe(false);
    expect(isSamePage("/entries/new", to, "PUSH")).toBe(false);
  });

  test("another path, no mark or no state is a leave", () => {
    expect(isSamePage("/timeline", to, "REPLACE")).toBe(false);
    for (const state of [null, undefined, {}, "text", { samePageAs: null }])
      expect(isSamePage("/entries/new", { state }, "REPLACE")).toBe(false);
  });
});
