import type { ListedProvider } from "./providerDirectory";

import { describe, expect, it } from "vitest";
import { readListChoices, writeListChoices } from "../../components/ui/filterModel";
import {
  compareProviders,
  directoryList,
  homeMatches,
  matchesQuery,
  parseDirectoryFilters,
  queryTokens,
  setQuery,
  tabSearch,
  tagSpec,
  typeSpec,
} from "./providerDirectory";

const TAG = "1f0e9d8c-7b6a-4954-8a3b-2c1d0e9f8a7b";
const OTHER_TAG = "2a1b0c9d-8e7f-4a6b-9c5d-4e3f2a1b0c9d";

describe("parseDirectoryFilters", () => {
  it("reads the tab, q, the kinds and the tags", () => {
    expect(parseDirectoryFilters("?q=%20cardio%20&type=clinician")).toEqual({
      tab: "people",
      q: "cardio",
      types: ["clinician"],
      tags: [],
    });
    expect(parseDirectoryFilters("")).toEqual({ tab: "people", q: "", types: [], tags: [] });
    expect(parseDirectoryFilters("?tab=places&type=lab")).toMatchObject({ tab: "places", types: ["lab"] });
    expect(parseDirectoryFilters("?tab=bogus").tab).toBe("people");
  });
  it("reads a repeated kind or tag as any of them, each once; tag ids lowercased", () => {
    expect(parseDirectoryFilters("?type=clinician&type=aide&type=clinician").types).toEqual([
      "clinician",
      "aide",
    ]);
    expect(parseDirectoryFilters(`?tag=${TAG}&tag=${OTHER_TAG.toUpperCase()}&tag=${TAG}`).tags).toEqual([
      TAG,
      OTHER_TAG,
    ]);
  });
  it("drops unknown values and the other tab's kinds", () => {
    expect(parseDirectoryFilters("type=dentist&type=pharmacy&type=aide&tag=urgent&tag=")).toEqual({
      tab: "people",
      q: "",
      types: ["aide"],
      tags: [],
    });
    expect(parseDirectoryFilters("tab=places&type=pharmacy&type=aide").types).toEqual(["pharmacy"]);
  });
});

describe("tabSearch", () => {
  it("keeps what's typed and the tags, and drops the kinds", () => {
    expect(tabSearch(`?q=we&type=clinician&tag=${TAG}`, "places", "west")).toBe(
      `?q=west&tag=${TAG}&tab=places`,
    );
    expect(tabSearch("?tab=places&type=lab", "people", "")).toBe("");
  });
});

describe("the URL's choices", () => {
  const specs = [typeSpec("people"), tagSpec([TAG, OTHER_TAG])];
  it("a one-value link reads as that one choice", () => {
    expect(readListChoices(`?type=aide&tag=${TAG}`, specs)).toEqual({
      chosen: { type: ["aide"], tag: [TAG] },
    });
  });
  it("writes several types and tags as repeated parameters, keeping the search and the rest", () => {
    expect(
      writeListChoices("?q=dr&x=1", specs, { chosen: { type: ["clinician", "aide"], tag: [OTHER_TAG] } }),
    ).toBe(`?q=dr&x=1&type=clinician&type=aide&tag=${OTHER_TAG}`);
    expect(writeListChoices(`?q=dr&type=clinician&tag=${TAG}`, specs, { chosen: {} })).toBe("?q=dr");
  });
  it("drops a tag the group doesn't have", () => {
    expect(readListChoices(`?tag=${TAG}`, [typeSpec("people"), tagSpec([OTHER_TAG])])).toEqual({
      chosen: {},
    });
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
  placeIds: [],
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
    placeIds: [westside.id],
  });
  const patel = provider({ name: "Dr. Samuel Patel", specialty: "Cardiology", isPrimary: true });
  const pharmacy = provider({ name: "Cornerstone Pharmacy", type: "pharmacy" });
  const depot = provider({ name: "Senior center", type: "place" });
  const whitford = provider({ name: "Dr. Alan Whitford", specialty: "Orthopedics", status: "past" });
  const all = [whitford, patel, westside, pharmacy, alvarez, depot];
  const HOME = { name: "Edie's home", owner: "Edie", address: "1428 Elm Street\nSpringfield, OR 97477" };
  const people = { tab: "people", q: "", types: [], tags: [] } as const;
  const places = { ...people, tab: "places" } as const;
  const names = (list: ListedProvider[]) => list.map((p) => p.name);

  it("lists each tab A to Z, primary or not, with past ones apart", () => {
    const list = directoryList(all, people);
    expect(names(list.current)).toEqual(["Dr. Elena Alvarez", "Dr. Samuel Patel"]);
    expect(list.past).toEqual([whitford]);
    expect(list.count).toBe(3);
    expect(names(directoryList(all, places).current)).toEqual([
      "Cornerstone Pharmacy",
      "Senior center",
      "Westside Family Medicine",
    ]);
  });

  it("lists both sides with no tab", () => {
    const list = directoryList(all, { ...people, tab: null });
    expect(names(list.current)).toEqual([
      "Cornerstone Pharmacy",
      "Dr. Elena Alvarez",
      "Dr. Samuel Patel",
      "Senior center",
      "Westside Family Medicine",
    ]);
    expect(list.other).toBe(0);
  });

  it("finds people by their place's name and by specialty, and counts the other tab's matches", () => {
    expect(directoryList(all, { ...people, q: "westside" })).toMatchObject({ current: [alvarez], other: 1 });
    expect(directoryList(all, { ...places, q: "westside" })).toMatchObject({ current: [westside], other: 1 });
    expect(directoryList(all, { ...people, q: "cardio" })).toMatchObject({ current: [patel], other: 0 });
    expect(directoryList(all, { ...places, q: "ortho" })).toMatchObject({ current: [], count: 0, other: 1 });
  });

  it("filters by any of the kinds, with the search; the other tab's count ignores them", () => {
    expect(directoryList(all, { ...places, types: ["pharmacy", "practice"] }).current).toEqual([
      pharmacy,
      westside,
    ]);
    expect(directoryList(all, { ...places, types: ["place"] }).current).toEqual([depot]);
    expect(directoryList(all, { ...people, q: "westside", types: ["aide"] })).toMatchObject({
      current: [],
      other: 1,
    });
  });

  it("has the home among the places, counted, and hidden by a kind or a tag", () => {
    const none = new Map();
    expect(directoryList(all, places, none, HOME)).toMatchObject({ home: HOME, count: 4 });
    expect(directoryList(all, { ...places, q: "edie home" }, none, HOME)).toMatchObject({
      home: HOME,
      current: [],
      count: 1,
    });
    expect(directoryList(all, { ...people, q: "edie" }, none, HOME)).toMatchObject({ home: null, other: 1 });
    expect(directoryList(all, { ...places, q: "westside" }, none, HOME).home).toBeNull();
    expect(directoryList(all, { ...places, types: ["practice"] }, none, HOME).home).toBeNull();
    expect(directoryList(all, { ...places, tags: [TAG] }, none, HOME).home).toBeNull();
    expect(directoryList(all, { ...people, q: "edie", tags: [TAG] }, none, HOME).other).toBe(0);
  });

  it("finds the home by its name or address, however its apostrophe is typed", () => {
    for (const q of ["Edie's", "edie’s home", "edies", "elm street", ""])
      expect(homeMatches(HOME, q), q).toBe(true);
    expect(homeMatches(HOME, "edie clinic")).toBe(false);
  });
});

describe("the tag filter", () => {
  it("narrows each tab to those carrying any of the tags, with the kinds and search", () => {
    const patel = provider({ name: "Dr. Samuel Patel", specialty: "Cardiology" });
    const lee = provider({ name: "Dr. Mina Lee", specialty: "Cardiology", status: "past" });
    const corner = provider({ name: "Cornerstone Pharmacy", type: "pharmacy" });
    const plain = provider({ name: "Dr. Ana Ruiz" });
    const all = [patel, lee, corner, plain];
    const heart = { id: TAG, name: "Heart" };
    const move = { id: OTHER_TAG, name: "Move" };
    const tags = new Map([
      [patel.id, [heart]],
      [lee.id, [move, heart]],
      [corner.id, [move]],
    ]);
    const people = { tab: "people", q: "", types: [], tags: [] } as const;
    expect(directoryList(all, { ...people, tags: [TAG] }, tags)).toMatchObject({
      current: [patel],
      past: [lee],
      other: 0,
    });
    expect(directoryList(all, { ...people, tags: [TAG, OTHER_TAG] }, tags)).toMatchObject({
      current: [patel],
      past: [lee],
      other: 1,
    });
    // A kind and a tag: only those with both.
    expect(directoryList(all, { ...people, types: ["clinician"], tags: [OTHER_TAG] }, tags)).toMatchObject({
      current: [],
      past: [lee],
    });
    expect(directoryList(all, { ...people, q: "mina", tags: [TAG] }, tags).past).toEqual([lee]);
    expect(directoryList(all, { ...people, tags: [TAG] }, new Map()).count).toBe(0);
    // No tag: everyone, tags or not.
    expect(directoryList(all, people, tags).current).toHaveLength(2);
  });
});
