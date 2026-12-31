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
    expect(joinScans(box("Iron", { Iron: "18 mg" }), photo)).toMatchObject({
      name: "Copper, Iron, Zinc",
      doubt: ["name"],
    });
  });

  it("changes nothing where it shows no panel, or neither did", () => {
    const live = box("Example Daily", { Iron: "18 mg" });
    const plain = box("Lisinopril", {});
    expect(joinScans(live, plain)).toBe(live);
    expect(joinScans(plain, plain)).toBe(plain);
  });
});
