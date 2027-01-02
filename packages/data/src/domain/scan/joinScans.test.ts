import type { ScannedMedication } from "./medicationTarget";

import { describe, expect, it } from "vitest";
import { joinScans } from "./joinScans";

/** How one ingredient was read: its amount, surely; several with their looks, in doubt; or none. */
type Read = string | null | [amount: string, looks: number][];
/** A made-up box as one reading of it has it. */
const box = (
  name: string,
  lines: Record<string, Read>,
  more: Partial<ScannedMedication> = {},
): ScannedMedication => ({
  name,
  nameRead: null,
  strength: null,
  form: null,
  directions: null,
  quantity: null,
  refillsLeft: null,
  rxNumber: null,
  lastFilledOn: null,
  type: "supplement",
  schedule: null,
  prescriberName: null,
  pharmacyName: null,
  panel: "supplement",
  ingredients: {
    lines: Object.entries(lines).map(([one, read]) => ({
      name: one,
      ...(typeof read === "string" && { strength: read }),
    })),
  },
  lineReads: Object.fromEntries(
    Object.entries(lines).map(([one, read]) => [
      one,
      Array.isArray(read)
        ? { amounts: read.map(([amount, looks]) => ({ amount, looks })), doubt: true as const }
        : { amounts: read ? [{ amount: read, looks: 4 }] : [] },
    ]),
  ),
  ...more,
});
const strengths = ({ ingredients }: ScannedMedication) =>
  Object.fromEntries<string | undefined>(
    (ingredients?.lines ?? []).map((line) => [line.name ?? "", line.strength]),
  );
const doubted = ({ lineReads = {} }: ScannedMedication) =>
  Object.keys(lineReads).filter((name) => lineReads[name]!.doubt);

describe("a photo of a box the scan was reading", () => {
  it("is the scan's row no list knows, read a letter otherwise, and not a second one", () => {
    const unlisted = (name: string) =>
      box(
        "Example Daily",
        { [name]: "40 mg", Zinc: "11 mg" },
        {
          lineReads: {
            [name]: { amounts: [{ amount: "40 mg" }], unlisted: true },
            Zinc: { amounts: [{ amount: "11 mg" }] },
          },
        },
      );
    const joined = joinScans(unlisted("Madeuq root"), unlisted("Madeup root"));
    expect(strengths(joined)).toEqual({ "Madeup root": "40 mg", Zinc: "11 mg" });
    expect(doubted(joined)).toEqual([]);
  });

  it("gives the rows and amounts, and what the scan read otherwise is asked", () => {
    const live = box("Example Daily", { Iron: "18 mg", Manganese: "23 mg", Zinc: [["1 mg", 1]] });
    const photo = box("", { Iron: "18 mg", Manganese: "2.3 mg", Zinc: "11 mg", Copper: "2 mg" });
    const joined = joinScans(live, photo);
    expect(strengths(joined)).toEqual({ Iron: "18 mg", Manganese: "2.3 mg", Zinc: "11 mg", Copper: "2 mg" });
    expect(doubted(joined)).toEqual(["Manganese"]);
    expect(joined.lineReads?.Manganese?.amounts).toEqual([
      { amount: "2.3 mg", by: "photo" },
      { amount: "23 mg", by: "scan" },
    ]);
  });

  it("asks nothing of an amount the two say in other units", () => {
    const joined = joinScans(box("Example Daily", { Calcium: "1 g" }), box("", { Calcium: "1000 mg" }));
    expect(strengths(joined)).toEqual({ Calcium: "1000 mg" });
    expect(doubted(joined)).toEqual([]);
  });

  it("asks about an amount whose comma is a decimal point beside one without it", () => {
    const joined = joinScans(box("Example Daily", { Iron: "25 mg" }), box("", { Iron: "2,5 mg" }));
    expect(doubted(joined)).toEqual(["Iron"]);
  });

  it("is filled by what the scan was sure of where it shows no amount, and asks for the rest", () => {
    const zinc: Read = [
      ["11 mg", 2],
      ["1 mg", 2],
    ];
    const live = box("Example Daily", { Iron: "18 mg", Zinc: zinc, Copper: null });
    const joined = joinScans(live, box("", { Iron: null, Zinc: null, Copper: null }));
    expect(strengths(joined)).toEqual({ Iron: "18 mg", Zinc: undefined, Copper: undefined });
    expect(doubted(joined)).toEqual(["Zinc"]);
    expect(joined.lineReads?.Zinc?.amounts.map(({ amount }) => amount)).toEqual(["11 mg", "1 mg"]);
  });

  it("keeps a line only the scan had, asked about, and sees no difference in what an amount is in", () => {
    const live = box("Example Relief", { Examplol: "160 mg", Iodine: "150 mcg" });
    const joined = joinScans(live, box("", { Examplol: "160 mg/5 mL" }));
    expect(strengths(joined)).toEqual({ Examplol: "160 mg/5 mL", Iodine: "150 mcg" });
    expect(doubted(joined)).toEqual(["Iodine"]);
  });

  it("keeps the name and serving the scan had, unless that name was only the ingredients'", () => {
    const lines = { Copper: "2 mg", Iron: "18 mg", Zinc: "11 mg" };
    const photo = box("Copper, Iron, Zinc", lines, { doubt: ["name"] });
    const ingredients = { per: "2 capsules", lines: [{ name: "Iron", strength: "18 mg" }] };
    const joined = joinScans(box("Example Daily", { Iron: "18 mg" }, { ingredients }), photo);
    expect(joined).toMatchObject({ name: "Example Daily", ingredients: { per: "2 capsules" } });
    expect(joined.doubt).toEqual([]);
    // One ingredient's name on a box of several may be its front's.
    expect(joinScans(box("Zinc", lines), photo)).toMatchObject({ name: "Zinc" });
    expect(joinScans(box("Iron", { Iron: "18 mg" }), photo)).toMatchObject({
      name: "Copper, Iron, Zinc",
      doubt: ["name"],
    });
  });

  it("keeps what the scan read off the rest of the box, and asks no strength the two agree on", () => {
    const said = { directions: "Take 1 tablet daily", from: { directions: ["Take 1 tablet daily"] } };
    const live = box("Example Relief", { Examplol: "160 mg" }, said);
    const photo = box("Examplol", { Examplol: "160 mg" }, { quantity: "60", doubt: ["name", "strength"] });
    expect(joinScans(live, photo)).toMatchObject({ ...said, strength: "160 mg", quantity: "60", doubt: [] });
  });

  it("takes a name cut short for the whole one, whichever read it", () => {
    const [short, long] = [box("", { Magnesium: "12 mg" }), box("", { "Magnesium oxide": "120 mg" })];
    for (const joined of [joinScans(short, long), joinScans(long, short)]) {
      expect(Object.keys(strengths(joined))).toEqual(["Magnesium oxide"]);
      expect(doubted(joined)).toEqual(["Magnesium oxide"]);
    }
    const two = box("", { "Magnesium oxide": "120 mg", "Magnesium citrate": "80 mg" });
    expect(Object.keys(strengths(joinScans(short, two)))).toHaveLength(3);
  });

  it("only fills what the other lacks where the photo shows no panel", () => {
    const live = box("Example Daily", { Iron: "18 mg" });
    const plain = box("Lisinopril", {}, { rxNumber: "123" });
    expect(joinScans(live, plain)).toMatchObject({ name: "Example Daily", rxNumber: "123" });
    expect(strengths(joinScans(live, plain))).toEqual({ Iron: "18 mg" });
    expect(joinScans(box("Lisin", {}, { quantity: "30" }), plain)).toMatchObject({
      name: "Lisinopril",
      rxNumber: "123",
      quantity: "30",
    });
  });

  it("keeps the amount the scan read beside the photo's where neither has a line for it", () => {
    const [live, photo] = [
      box("Examplol", {}, { strength: "50 mg" }),
      box("Examplol", {}, { strength: "500 mg" }),
    ];
    expect(joinScans(live, photo)).toMatchObject({
      strength: "500 mg",
      doubt: ["strength"],
      others: { strength: ["50 mg"] },
    });
    // Said alike, there is nothing to ask.
    for (const strength of ["500MG", "0.5 g"])
      expect(joinScans({ ...live, strength }, photo).others?.strength).toBeUndefined();
  });
});
