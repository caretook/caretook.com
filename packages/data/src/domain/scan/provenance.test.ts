import { describe, expect, it } from "vitest";
import { medicationTarget } from "./medicationTarget";
import { keepRead } from "./provenance";

const target = medicationTarget({
  matchName: () => null,
  nearestNames: () => [],
  lookUpBarcode: () => null,
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
const TEXT = "LISINOPRIL 10MG TAB\nTAKE 1 TABLET BY\nMOUTH DAILY\nRX# 6104427\nQTY: 30";
const keep = (
  values: Parameters<typeof keepRead<(typeof target)["fields"][number]["key"]>>[1],
  text = TEXT,
) => keepRead(target, values, text);

describe("keepRead", () => {
  it("keeps what the text says, spacing, case and line ends aside", () => {
    const values = { name: "Lisinopril", strength: "10 mg", directions: "Take 1 tablet by mouth daily" };
    expect(keep(values)).toEqual(values);
  });

  it("drops a made-up refill count, a cut number, a cut word and a changed digit", () => {
    expect(
      keep({ refillsLeft: "2", strength: "0 mg", name: "Lisin", rxNumber: "6104421", quantity: "3" }),
    ).toEqual({});
  });

  it("takes words that mean the same: TAB is tablet, NO REFILLS is 0", () => {
    expect(keep({ form: "tablet", refillsLeft: "0" }, `${TEXT}\nNO REFILLS`)).toEqual({
      form: "tablet",
      refillsLeft: "0",
    });
    expect(keep({ form: "capsule", refillsLeft: "0" })).toEqual({});
  });
});
