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

  it("reads a label by the setting's languages, and a list by every language's", () => {
    const { names } = nameLists(listedNames("Lisinopril\nMetformin"));
    const readers = (languages: readonly ("en" | "es")[]) =>
      medicationReaders({
        names,
        passes: [],
        labelWords: { label: (key) => key, value: (_key, value) => value },
        languages,
      });
    const text = {
      lines: ["LISINOPRIL 10 MG", "TOME 1 TABLETA POR LA BOCA CADA DIA", "CANTIDAD: 30"].map((row) => ({
        text: row,
      })),
      barcodes: [],
    };
    const english = readers(["en"]).label.target.read(text).values;
    expect([english.name, english.strength, english.directions]).toEqual(["Lisinopril", "10 mg", undefined]);
    expect(readers(["en", "es"]).label.target.read(text).values.directions).toBe(
      "TOME 1 TABLETA POR LA BOCA CADA DIA",
    );
    const list = {
      lines: ["Lisinopril 10 mg tome 1 tableta cada dia", "Metformin 500 mg tome 1 tableta con comida"].map(
        (row) => ({ text: row }),
      ),
      barcodes: [],
    };
    expect(readers(["en"]).list.target.readRows(list)).toEqual(
      readers(["en", "es"]).list.target.readRows(list),
    );
  });
});
