import type { ListedProvider } from "./providerDirectory";

import { describe, expect, it } from "vitest";
import { readListChoices, writeListChoices } from "../../components/ui/filterModel";
import {
  compareProviders,
  directoryList,
  matchesQuery,
  parseDirectoryFilters,
  queryTokens,
  setQuery,
  tagSpec,
  TYPE_SPEC,
} from "./providerDirectory";

const TAG = "1f0e9d8c-7b6a-4954-8a3b-2c1d0e9f8a7b";
const OTHER_TAG = "2a1b0c9d-8e7f-4a6b-9c5d-4e3f2a1b0c9d";

describe("parseDirectoryFilters", () => {
  it("reads q, the types and the tags", () => {
    expect(parseDirectoryFilters("?q=%20cardio%20&type=clinician")).toEqual({
      q: "cardio",
      types: ["clinician"],
      tags: [],
    });
    expect(parseDirectoryFilters("")).toEqual({ q: "", types: [], tags: [] });
  });
  it("reads a repeated type or tag as any of them, each once; tag ids lowercased", () => {
    expect(parseDirectoryFilters("?type=clinician&type=pharmacy&type=clinician").types).toEqual([
      "clinician",
      "pharmacy",
    ]);
    expect(parseDirectoryFilters(`?tag=${TAG}&tag=${OTHER_TAG.toUpperCase()}&tag=${TAG}`).tags).toEqual([
      TAG,
      OTHER_TAG,
    ]);
  });
  it("drops unknown values", () => {
    expect(parseDirectoryFilters("type=dentist&type=pharmacy&tag=urgent&tag=")).toEqual({
      q: "",
      types: ["pharmacy"],
      tags: [],
    });
  });
});

describe("the URL's choices", () => {
  const specs = [TYPE_SPEC, tagSpec([TAG, OTHER_TAG])];
  it("a one-value link reads as that one choice", () => {
    expect(readListChoices(`?type=pharmacy&tag=${TAG}`, specs)).toEqual({
      chosen: { type: ["pharmacy"], tag: [TAG] },
    });
  });
  it("writes several types and tags as repeated parameters, keeping the search and the rest", () => {
    expect(
      writeListChoices("?q=dr&x=1", specs, { chosen: { type: ["clinician", "practice"], tag: [OTHER_TAG] } }),
    ).toBe(`?q=dr&x=1&type=clinician&type=practice&tag=${OTHER_TAG}`);
    expect(writeListChoices(`?q=dr&type=clinician&tag=${TAG}`, specs, { chosen: {} })).toBe("?q=dr");
  });
  it("drops a tag the group doesn't have", () => {
    expect(readListChoices(`?tag=${TAG}`, [TYPE_SPEC, tagSpec([OTHER_TAG])])).toEqual({ chosen: {} });
  });
});

describe("setQuery", () => {
  it("puts the search first and keeps every other parameter", () => {
    expect(setQuery("?type=pharmacy&type=practice&x=1", "corner")).toBe(
      "?q=corner&type=pharmacy&type=practice&x=1",
    );
    expect(setQuery("?q=corner&type=pharmacy", "  ")).toBe("?type=pharmacy");
    expect(setQuery(`?tag=${TAG}`, "corner")).toBe(`?q=corner&tag=${TAG}`);
  });
  it("returns the search unchanged when the text is the same", () => {
    expect(setQuery("?q=dr&z=2", " dr ")).toBe("?q=dr&z=2");
  });
});

let n = 0;
const provider = (p: Partial<ListedProvider> & { name: string }): ListedProvider => ({
  id: `p${++n}`,
  type: "clinician",
  specialty: null,
  practiceId: null,
  status: "current",
  isPrimary: false,
  ...p,
});

describe("compareProviders", () => {
  it("puts primary first, then current, then past, each by name", () => {
    const list = [
      provider({ name: "Zed", status: "past" }),
      provider({ name: "bea" }),
      provider({ name: "Amy", status: "past", isPrimary: true }),
      provider({ name: "Yolanda", isPrimary: true }),
      provider({ name: "Ana" }),
      provider({ name: "Carl", isPrimary: true }),
    ];
    expect(list.sort(compareProviders).map((p) => p.name)).toEqual([
      "Carl",
      "Yolanda",
      "Ana",
      "bea",
      "Amy",
      "Zed",
    ]);
  });
});

describe("matchesQuery", () => {
  const patel = provider({ name: "Dr. Samuel Patel", specialty: "Cardiology" });
  it("matches every word somewhere in the name, specialty or practice, ignoring case and accents", () => {
    expect(matchesQuery(patel, queryTokens("cardio"))).toBe(true);
    expect(matchesQuery(patel, queryTokens("PATEL cardio"))).toBe(true);
    expect(matchesQuery(patel, queryTokens("patel ortho"))).toBe(false);
    expect(matchesQuery(provider({ name: "José Núñez" }), queryTokens("jose nunez"))).toBe(true);
    expect(matchesQuery(provider({ name: "Dr. A" }), queryTokens("westside"), "Westside Family")).toBe(true);
  });
  it("matches everything with no words", () => {
    expect(matchesQuery(patel, queryTokens("   "))).toBe(true);
  });
});

describe("directoryList", () => {
  const westside = provider({ name: "Westside Family Medicine", type: "practice", isPrimary: true });
  const alvarez = provider({
    name: "Dr. Elena Alvarez",
    specialty: "Internal medicine",
    practiceId: westside.id,
    isPrimary: true,
  });
  const patel = provider({ name: "Dr. Samuel Patel", specialty: "Cardiology" });
  const pharmacy = provider({ name: "Cornerstone Pharmacy", type: "pharmacy", isPrimary: true });
  const whitford = provider({ name: "Dr. Alan Whitford", specialty: "Orthopedics", status: "past" });
  const all = [whitford, patel, pharmacy, alvarez, westside];

  it("lists current providers in display order and past ones apart", () => {
    const list = directoryList(all, { q: "", types: [], tags: [] });
    expect(list.current.map((p) => p.name)).toEqual([
      "Cornerstone Pharmacy",
      "Dr. Elena Alvarez",
      "Westside Family Medicine",
      "Dr. Samuel Patel",
    ]);
    expect(list.past).toEqual([whitford]);
  });

  it("finds clinicians by their practice's name, and by specialty", () => {
    expect(directoryList(all, { q: "westside", types: [], tags: [] }).current).toEqual([alvarez, westside]);
    expect(directoryList(all, { q: "cardio", types: [], tags: [] }).current).toEqual([patel]);
    expect(directoryList(all, { q: "ortho", types: [], tags: [] })).toEqual({
      current: [],
      past: [whitford],
    });
  });

  it("filters by any of the types, with the search", () => {
    expect(directoryList(all, { q: "", types: ["pharmacy"], tags: [] }).current).toEqual([pharmacy]);
    expect(directoryList(all, { q: "", types: ["pharmacy", "practice"], tags: [] }).current).toEqual([
      pharmacy,
      westside,
    ]);
    expect(directoryList(all, { q: "westside", types: ["clinician"], tags: [] }).current).toEqual([alvarez]);
  });
});

describe("the tag filter", () => {
  it("narrows the list to the providers carrying any of the tags, with the types and search", () => {
    const patel = provider({ name: "Dr. Samuel Patel", specialty: "Cardiology" });
    const lee = provider({ name: "Dr. Mina Lee", specialty: "Cardiology", status: "past" });
    const corner = provider({ name: "Cornerstone Pharmacy", type: "pharmacy" });
    const plain = provider({ name: "Dr. Ana Ruiz" });
    const all = [patel, lee, corner, plain];
    const tags = new Map([
      [patel.id, [{ id: TAG, name: "Heart" }]],
      [
        lee.id,
        [
          { id: OTHER_TAG, name: "Move" },
          { id: TAG, name: "Heart" },
        ],
      ],
      [corner.id, [{ id: OTHER_TAG, name: "Move" }]],
    ]);
    expect(directoryList(all, { q: "", types: [], tags: [TAG] }, tags)).toEqual({
      current: [patel],
      past: [lee],
    });
    expect(directoryList(all, { q: "", types: [], tags: [TAG, OTHER_TAG] }, tags)).toEqual({
      current: [corner, patel],
      past: [lee],
    });
    // A type and a tag: only the providers with both.
    expect(directoryList(all, { q: "", types: ["clinician"], tags: [OTHER_TAG] }, tags)).toEqual({
      current: [],
      past: [lee],
    });
    expect(directoryList(all, { q: "mina", types: [], tags: [TAG] }, tags).past).toEqual([lee]);
    expect(directoryList(all, { q: "", types: [], tags: [TAG] }, new Map())).toEqual({
      current: [],
      past: [],
    });
    // No tag: every provider, tags or not.
    expect(directoryList(all, { q: "", types: [], tags: [] }, tags).current).toHaveLength(3);
  });
});
