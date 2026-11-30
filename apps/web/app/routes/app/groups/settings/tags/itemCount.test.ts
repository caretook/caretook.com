import { wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { itemCount, itemsLink } from "./TagSettingsRow";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");

describe("a tag's items, counted, in English and Spanish", () => {
  it.each([
    [0, "0 items", "0 elementos"],
    [1, "1 item", "1 elemento"],
    [3, "3 items", "3 elementos"],
    [1_000_000, "1000000 items", "1000000 de elementos"],
  ])("%i", (n, english, spanish) => {
    expect([itemCount(n), itemCount(n, SPANISH)]).toEqual([english, spanish]);
    expect(itemsLink(n, "Old & worn")).toBe(`${english} tagged Old & worn, in search`);
    expect(itemsLink(n, "Old & worn", SPANISH)).toBe(`${spanish} con la etiqueta Old & worn, en la búsqueda`);
  });
});
