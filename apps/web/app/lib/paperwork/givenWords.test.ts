import { describe, expect, it } from "vitest";
import { everyOf, routeOf } from "./givenWords";

describe("how often a medicine was given", () => {
  it.each([
    ["every 24 hours", { say: "hours", count: 24 }],
    ["q8h", { say: "hours", count: 8 }],
    ["Cada 12 horas", { say: "hours", count: 12 }],
    ["every 4 to 6 hours", { say: "hoursRange", from: 4, to: 6 }],
    ["Once", { say: "once" }],
    ["once a day", { say: "daily" }],
    ["BID", { say: "timesADay", count: 2 }],
    ["3 times a day", { say: "timesADay", count: 3 }],
    ["dos veces al día", { say: "timesADay", count: 2 }],
    ["every 6 hours as needed", { say: "hours", count: 6, withAsNeeded: true }],
    ["PRN", { say: "asNeeded" }],
  ])("%s", (printed, said) => expect(everyOf(printed)).toEqual(said));

  it("is left as printed where it says anything more", () => {
    for (const printed of [
      "every 24 hours until Friday",
      "once before surgery",
      "every 2 to 3 days",
      "constructor",
    ])
      expect(everyOf(printed)).toBeNull();
  });
});

describe("how it was given", () => {
  it("is the same way in either language, and as printed otherwise", () => {
    expect(["by mouth", "PO", "vía oral"].map(routeOf)).toEqual(["mouth", "mouth", "mouth"]);
    expect(["IV", "subq", "IM"].map(routeOf)).toEqual(["vein", "skinUnder", "muscle"]);
    expect(routeOf("by mouth with food")).toBeNull();
  });
});
