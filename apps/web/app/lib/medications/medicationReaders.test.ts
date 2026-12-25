import { DEFAULT_PASSES } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import { listedNames, nameLists } from "./drugNames";
import { medicationReaders } from "./medicationReaders";

describe("the medicine readers on a live scan", () => {
  it("look a row up in the list of names once, however often the same rows are read", () => {
    const { names } = nameLists(listedNames("Lisinopril\nMetformin\nAtorvastatin\nLevothyroxine"));
    let looks = 0;
    // Every pass through the whole list counts: a near match makes one or two.
    const all = new Proxy(names.all, {
      get(target, key, receiver) {
        if (key === Symbol.iterator) looks++;
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    const { label } = medicationReaders({
      names: { ...names, all },
      passes: DEFAULT_PASSES.map((pass, i) => ({ id: `pass-${i}`, time: pass.time, timing: null as never })),
      labelWords: { label: (key) => key, value: (_key, value) => value },
    });
    const text = {
      lines: ["LISINOPRL 10 MG TABLET", "TAKE 1 TABLET BY MOUTH DAILY", "QTY: 30"].map((row) => ({
        text: row,
      })),
      barcodes: [],
    };
    const first = label.target.read(text);
    const after = looks;
    expect(after).toBeGreaterThan(0);
    expect(label.target.read(text)).toEqual(first);
    expect(looks).toBe(after);
    expect(first.values.name).toBe("Lisinopril");
  });
});
