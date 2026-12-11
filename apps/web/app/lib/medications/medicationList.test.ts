import type { ListedMedication } from "./medicationList";

import { describe, expect, it } from "vitest";
import {
  compareMedications,
  matchesMedication,
  medicationList,
  parseMedicationFilters,
  setQuery,
} from "./medicationList";
import { queryTokens } from "../providers/providerDirectory";

const med = (
  id: string,
  name: string,
  status: ListedMedication["status"],
  reason: string | null = null,
  type: ListedMedication["type"] = "prescription",
) => ({
  id,
  name,
  status,
  reason,
  type,
});

const SEEDED = [
  med("6", "Oxybutynin", "discontinued", "Bladder urgency", null),
  med("1", "Lisinopril", "current", "Blood pressure"),
  med("5", "Amoxicillin", "completed", "Chest infection"),
  med("2", "metformin", "current", "Type 2 diabetes"),
  med("3", "Acetaminophen", "current", "Knee pain", "otc"),
  med("4", "Latanoprost", "current", "Eye pressure"),
];

describe("parseMedicationFilters", () => {
  it("reads the search and the status", () => {
    expect(parseMedicationFilters("?q=%20blood%20&status=current")).toEqual({
      q: "blood",
      status: "current",
      types: [],
      tags: [],
    });
    expect(parseMedicationFilters("status=discontinued").status).toBe("discontinued");
  });
  it("reads all, unknown and missing statuses as no filter", () => {
    expect(parseMedicationFilters("?status=all").status).toBeNull();
    expect(parseMedicationFilters("?status=stopped").status).toBeNull();
    expect(parseMedicationFilters("").status).toBeNull();
  });
  it("reads one type as a list of one, and repeated types as a list without repeats", () => {
    expect(parseMedicationFilters("?type=otc").types).toEqual(["otc"]);
    expect(parseMedicationFilters("?type=otc&type=supplement&type=otc").types).toEqual(["otc", "supplement"]);
  });
  it("drops unknown, empty and missing types", () => {
    expect(parseMedicationFilters("?type=all").types).toEqual([]);
    expect(parseMedicationFilters("?type=&type=bogus&type=otc").types).toEqual(["otc"]);
    expect(parseMedicationFilters("").types).toEqual([]);
  });
});

describe("setQuery", () => {
  it("puts the search first, trimmed, keeping the other parameters (repeats too)", () => {
    expect(setQuery("?status=current&type=otc&type=other&x=1", " lis ")).toBe(
      "?q=lis&status=current&type=otc&type=other&x=1",
    );
    expect(setQuery("?q=lis&status=current", "")).toBe("?status=current");
    expect(setQuery("?q=lis&x=1", "lis")).toBe("?q=lis&x=1");
  });
});

describe("order and matching", () => {
  it("puts current medications first, then the rest, each by name whatever its case", () => {
    expect([...SEEDED].sort(compareMedications).map((m) => m.name)).toEqual([
      "Acetaminophen",
      "Latanoprost",
      "Lisinopril",
      "metformin",
      "Amoxicillin",
      "Oxybutynin",
    ]);
  });
  it("matches every word in the name or the reason, ignoring case and accents", () => {
    const lis = SEEDED[1]!;
    expect(matchesMedication(lis, queryTokens("LISIN"))).toBe(true);
    expect(matchesMedication(lis, queryTokens("blood"))).toBe(true);
    expect(matchesMedication(lis, queryTokens("lisinopril préssure"))).toBe(true);
    expect(matchesMedication(lis, queryTokens("lisinopril knee"))).toBe(false);
    expect(matchesMedication(lis, [])).toBe(true);
    expect(matchesMedication(med("x", "Vitamin D", "current"), queryTokens("bone"))).toBe(false);
  });
});

describe("medicationList", () => {
  it("splits current from stopped, in display order", () => {
    const list = medicationList(SEEDED, { q: "", status: null, types: [] });
    expect(list.current.map((m) => m.id)).toEqual(["3", "4", "1", "2"]);
    expect(list.stopped.map((m) => m.id)).toEqual(["5", "6"]);
  });
  it("filters by status and search together", () => {
    expect(medicationList(SEEDED, { q: "", status: "discontinued", types: [] })).toEqual({
      current: [],
      stopped: [SEEDED[0]],
    });
    expect(
      medicationList(SEEDED, { q: "pressure", status: null, types: [] }).current.map((m) => m.name),
    ).toEqual(["Latanoprost", "Lisinopril"]);
    expect(medicationList(SEEDED, { q: "pressure", status: "completed", types: [] })).toEqual({
      current: [],
      stopped: [],
    });
  });
  it("filters by type, alone and with status and search", () => {
    const names = (f: Parameters<typeof medicationList>[1]) => {
      const l = medicationList(SEEDED, f);
      return [...l.current, ...l.stopped].map((m) => m.name);
    };
    expect(names({ q: "", status: null, types: ["otc"] })).toEqual(["Acetaminophen"]);
    expect(names({ q: "", status: null, types: ["supplement"] })).toEqual([]);
    expect(names({ q: "", status: "current", types: ["prescription"] })).toEqual([
      "Latanoprost",
      "Lisinopril",
      "metformin",
    ]);
    expect(names({ q: "", status: "discontinued", types: ["prescription"] })).toEqual([]);
    expect(names({ q: "pressure", status: "current", types: ["prescription"] })).toEqual([
      "Latanoprost",
      "Lisinopril",
    ]);
    expect(names({ q: "pain", status: null, types: ["prescription"] })).toEqual([]);
  });
  it("keeps the medications of any chosen type", () => {
    const l = medicationList(SEEDED, { q: "", status: null, types: ["otc", "supplement"] });
    expect([...l.current, ...l.stopped].map((m) => m.name)).toEqual(["Acetaminophen"]);
    const both = medicationList(SEEDED, { q: "", status: "current", types: ["otc", "prescription"] });
    expect(both.current.map((m) => m.name)).toEqual([
      "Acetaminophen",
      "Latanoprost",
      "Lisinopril",
      "metformin",
    ]);
  });
  it("leaves out medications with no type when a type is chosen", () => {
    const l = medicationList(SEEDED, { q: "", status: null, types: ["prescription"] });
    expect(l.stopped.map((m) => m.name)).toEqual(["Amoxicillin"]);
  });
});

describe("the tag filter (tags PRD)", () => {
  const TAG = "1f0e9d8c-7b6a-4954-8a3b-2c1d0e9f8a7b";
  const OTHER = "2a1b0c9d-8e7f-4a6b-9c5d-4e3f2a1b0c9d";
  const tags = new Map([
    ["1", [{ id: TAG, name: "Heart" }]],
    ["5", [{ id: TAG, name: "Heart" }]],
    ["3", [{ id: OTHER, name: "Knee" }]],
  ]);

  it("reads tag ids, once each, and anything else as no tag", () => {
    expect(parseMedicationFilters(`?status=current&tag=${TAG}`).tags).toEqual([TAG]);
    expect(parseMedicationFilters(`?tag=${TAG}&tag=${OTHER}&tag=${TAG}&tag=heart`).tags).toEqual([
      TAG,
      OTHER,
    ]);
    expect(parseMedicationFilters("?tag=heart").tags).toEqual([]);
    expect(parseMedicationFilters("").tags).toEqual([]);
  });

  it("narrows the list to the medications carrying the tag, with the other filters", () => {
    const names = (f: Parameters<typeof medicationList>[1]) => {
      const l = medicationList(SEEDED, f, tags);
      return [...l.current, ...l.stopped].map((m) => m.name);
    };
    expect(names({ q: "", status: null, types: [], tags: [TAG] })).toEqual(["Lisinopril", "Amoxicillin"]);
    expect(names({ q: "", status: "current", types: [], tags: [TAG] })).toEqual(["Lisinopril"]);
    expect(names({ q: "", status: null, types: ["otc"], tags: [OTHER] })).toEqual(["Acetaminophen"]);
    expect(names({ q: "", status: null, types: [], tags: [TAG, OTHER] })).toEqual([
      "Lisinopril",
      "Acetaminophen",
      "Amoxicillin",
    ]);
    expect(names({ q: "chest", status: null, types: [], tags: [TAG] })).toEqual(["Amoxicillin"]);
    expect(names({ q: "", status: null, types: [], tag: null })).toHaveLength(6);
  });
});
