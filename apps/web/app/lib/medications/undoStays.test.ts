import { describe, expect, it } from "vitest";
import { undoStays } from "./undoStays";

describe("what an Undo of a medication's add says it left", () => {
  const said = (contacts: string[], medTimes: string[], tags: string[] = []) =>
    undoStays({ contacts, medTimes, tags });

  it("says nothing when the save made nothing beside it", () => {
    expect(said([], [])).toBeNull();
  });

  it("names the one contact, med time or tag, each its own way", () => {
    expect(said(["Example Pharmacy"], [])).toEqual({
      key: "contact",
      values: { name: "Example Pharmacy" },
    });
    expect(said([], ["Bedtime"])).toEqual({ key: "medTime", values: { name: "Bedtime" } });
    expect(said([], [], ["Refill"])).toEqual({ key: "tag", values: { name: "Refill" } });
    expect(undoStays({ contacts: [], medTimes: [], tags: [], medications: ["Furosemide"] })).toEqual({
      key: "medication",
      values: { name: "Furosemide" },
    });
  });

  it("names up to three, contacts first, and past three the first two and how many more", () => {
    const contacts = ["Example Pharmacy", "Dr. Example"];
    expect(said(contacts, [])).toEqual({
      key: "two",
      values: { a: "Example Pharmacy", b: "Dr. Example" },
    });
    expect(said(contacts, ["Bedtime"])?.values).toEqual({
      a: "Example Pharmacy",
      b: "Dr. Example",
      c: "Bedtime",
    });
    expect(said(contacts, ["Bedtime", "Teatime"])).toEqual({
      key: "more",
      values: { a: "Example Pharmacy", b: "Dr. Example", count: 2 },
    });
  });
});
