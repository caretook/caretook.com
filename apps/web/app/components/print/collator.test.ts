import { describe, expect, it } from "vitest";
import { byNameIn, collatorFor } from "./collator";

describe("collatorFor", () => {
  it("gives the same collator for the same language", () => {
    expect(collatorFor("es")).toBe(collatorFor("es"));
    expect(collatorFor("es")).not.toBe(collatorFor("en"));
  });

  it("sorts n-tilde after n in Spanish", () => {
    const names = ["Ñame", "Nopal", "Oca", "Nuez"];
    expect([...names].sort(collatorFor("es").compare)).toEqual(["Nopal", "Nuez", "Ñame", "Oca"]);
  });

  it("orders numbers by value", () => {
    expect(["Item 10", "Item 2"].sort(collatorFor("en").compare)).toEqual(["Item 2", "Item 10"]);
  });

  it("breaks ties by id", () => {
    const byName = byNameIn(collatorFor("en"));
    expect(byName({ name: "a", id: "2" }, { name: "A", id: "1" })).toBe(1);
  });
});
