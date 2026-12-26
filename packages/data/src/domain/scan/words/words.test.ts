import type { ScanWords } from "./index";

import { describe, expect, it } from "vitest";
import { en } from "./en";
import { es } from "./es";
import { ALL_WORDS, any, wordsFor } from "./index";

const listNames = (words: object) => Object.keys(words).sort();
/** Every word a language gives, its form words too. */
const everyWord = ({ forms, ...lists }: ScanWords) =>
  new Set<string>([...Object.values(lists).flat(), ...Object.keys(forms)]);

describe("the scan's words, each language apart", () => {
  it("gives every list in both languages", () => {
    expect(listNames(es)).toEqual(listNames(en));
    for (const words of [en, es])
      for (const [name, list] of Object.entries(words))
        if (name !== "forms") expect(Array.isArray(list), name).toBe(true);
    expect(typeof en.forms).toBe("object");
    expect(typeof es.forms).toBe("object");
  });

  it("joins every language as the words a reader with no setting reads by", () => {
    expect(wordsFor(["en", "es"])).toEqual(ALL_WORDS);
    expect(listNames(ALL_WORDS)).toEqual(listNames(en));
  });

  it("joins each list in one order of languages, whatever order they are asked for in", () => {
    expect(wordsFor(["es", "en"])).toEqual(ALL_WORDS);
    expect(ALL_WORDS.verbs).toEqual([...en.verbs, ...es.verbs]);
    expect(ALL_WORDS.forms).toEqual({ ...en.forms, ...es.forms });
  });

  it("joins only the languages asked for", () => {
    expect(wordsFor(["en"])).toEqual(en);
    expect(wordsFor(["es"])).toEqual(es);
    expect(wordsFor([]).verbs).toEqual([]);
  });

  it("keeps Spanish words out of English", () => {
    const english = everyWord(en);
    for (const word of [
      "tome",
      "tomar",
      "cantidad",
      "receta",
      "farmacia",
      "fecha",
      "cada",
      "veces",
      "tableta",
    ])
      expect(english.has(word), word).toBe(false);
    expect(en.directions).not.toContain("todos");
  });

  it("keeps English words out of Spanish", () => {
    const spanish = everyWord(es);
    for (const word of [
      "take",
      "quantity",
      "prescription",
      "pharmacy",
      "daily",
      "every",
      "tablet",
      "refills?",
    ])
      expect(spanish.has(word), word).toBe(false);
  });

  it("makes one group of a list, and of an empty list a pattern that matches nothing", () => {
    expect(any(["a", "b"])).toBe("(?:a|b)");
    expect(new RegExp(`^${any(es.months)}$`).test("")).toBe(false);
    expect(new RegExp(`x${any([])}?y`).test("xy")).toBe(true);
  });
});
