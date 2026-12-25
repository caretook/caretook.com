import { describe, expect, it } from "vitest";
import { ALL_WORDS, anyOf, en, es, joinWords } from "./index";

describe("the scan's words, one file per language", () => {
  it("joins the languages handed in, list by list, in their order", () => {
    expect(joinWords([en]).verbs).toEqual(en.verbs);
    expect(joinWords([es, en]).verbs).toEqual([...es.verbs, ...en.verbs]);
    expect(ALL_WORDS.verbs).toEqual([...en.verbs, ...es.verbs]);
    expect(joinWords([en]).forms).toEqual({});
    expect(joinWords([en, es]).forms.tableta).toBe("tablet");
  });

  it("gives a list with no word a pattern that matches nothing, never one that matches everything", () => {
    expect(new RegExp(`\\b(?:${anyOf([])})\\b`).test("take 1 tablet")).toBe(false);
    expect(new RegExp(`^(?:${anyOf(joinWords([en]).bareJoin)})$`).test("")).toBe(false);
    expect(new RegExp(`\\b(?:${anyOf(en.verbs)})\\b`).test("take 1 tablet")).toBe(true);
  });

  it("holds every pattern piece as one that compiles, and no word twice in a list", () => {
    for (const words of [en, es])
      for (const [name, list] of Object.entries(words)) {
        if (name === "forms") continue;
        const all = list as readonly string[];
        // The plain words of directions are a set, gathered by what they are for: a word may serve twice there.
        if (name !== "directions") expect(new Set(all).size, name).toBe(all.length);
        for (const piece of all) expect(() => new RegExp(piece, "iu"), `${name}: ${piece}`).not.toThrow();
      }
  });
});
