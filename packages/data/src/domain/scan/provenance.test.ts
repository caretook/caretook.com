import { describe, expect, it } from "vitest";
import { medicationTarget } from "./medicationTarget";
import { keepRead } from "./provenance";

const target = medicationTarget({
  matchName: (text) => (/^(lisinopril|zestril)$/i.test(text) ? text : null),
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

  it("drops what is on the label but not this field's", () => {
    const text = [
      "SAMPLEWOOD, AVERY",
      "LISINOPRIL 5 MG-325 MG TAB GENERIC FOR ZESTRIL",
      "TAKE 1 TABLET DAILY",
      "DR PLACEHOLDER 555-0142",
      "DISCARD AFTER 12/04/2027",
    ].join("\n");
    expect(
      keep(
        {
          name: "Zestril",
          strength: "5 mg",
          directions: "TAKE 1 TABLET DAILY DR PLACEHOLDER",
          rxNumber: "555-0142",
          lastFilledOn: "12/04/2027",
          prescriberName: "SAMPLEWOOD, AVERY",
          pharmacyName: "SAMPLEWOOD, AVERY",
          quantity: "325 MG",
        },
        text,
      ),
    ).toEqual({});
    expect(
      keep({ name: "Lisinopril", strength: "5 MG-325 MG", prescriberName: "Placeholder" }, text),
    ).toEqual({
      name: "Lisinopril",
      strength: "5 mg-325 mg",
      prescriberName: "Placeholder",
    });
  });

  it("takes words that mean the same: TAB is tablet, NO REFILLS is 0", () => {
    expect(keep({ form: "tablet", refillsLeft: "0" }, `${TEXT}\nNO REFILLS`)).toEqual({
      form: "tablet",
      refillsLeft: "0",
    });
    expect(keep({ form: "capsule", refillsLeft: "0" })).toEqual({});
  });
});
