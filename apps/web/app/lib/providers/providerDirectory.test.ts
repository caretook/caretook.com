import type { DirectoryFilters, ListedProvider } from "./providerDirectory";

import { describe, expect, it } from "vitest";
import { readListChoices, writeListChoices } from "../../components/ui/filterModel";
import {
  compareProviders,
  directoryChoices,
  directoryList,
  homeMatches,
  matchesQuery,
  parseDirectoryFilters,
  queryTokens,
  setQuery,
  sideSpec,
  tagSpec,
  typeSpec,
} from "./providerDirectory";

const TAG = "1f0e9d8c-7b6a-4954-8a3b-2c1d0e9f8a7b";
const OTHER_TAG = "2a1b0c9d-8e7f-4a6b-9c5d-4e3f2a1b0c9d";

describe("parseDirectoryFilters", () => {
  it("reads the side, q, the kinds and the tags", () => {
    expect(parseDirectoryFilters("?q=%20cardio%20&type=clinician")).toEqual({
      side: null,
      q: "cardio",
      types: ["clinician"],
      tags: [],
    });
    expect(parseDirectoryFilters("?tab=places&type=lab")).toMatchObject({ side: "places", types: ["lab"] });
    expect(parseDirectoryFilters("?tab=people").side).toBe("people");
    expect(parseDirectoryFilters("?tab=bogus").side).toBeNull();
  });
  it("reads a repeated kind or tag as any of them, each once; tag ids lowercased; unknown values dropped", () => {
    expect(parseDirectoryFilters("?type=clinician&type=dentist&type=aide&type=clinician").types).toEqual([
      "clinician",
      "aide",
    ]);
    expect(
      parseDirectoryFilters(`?tag=${TAG}&tag=urgent&tag=${OTHER_TAG.toUpperCase()}&tag=${TAG}`).tags,
    ).toEqual([TAG, OTHER_TAG]);
  });
  it("reads a person's and a place's kind not set as the one choice", () => {
    expect(parseDirectoryFilters("?type=person&type=place").types).toEqual(["unset"]);
    expect(parseDirectoryFilters("?type=unset").types).toEqual(["unset"]);
  });
});

describe("the URL's choices", () => {
  const specs = [sideSpec, typeSpec, tagSpec([TAG, OTHER_TAG])];
  it("a one-value link reads as that one choice", () => {
    expect(readListChoices(`?tab=places&type=aide&tag=${TAG}`, specs)).toEqual({
      chosen: { side: ["places"], type: ["aide"], tag: [TAG] },
    });
  });
  it("writes several types and tags as repeated parameters, keeping the search and the rest", () => {
    expect(
      writeListChoices("?q=dr&x=1", specs, { chosen: { type: ["clinician", "aide"], tag: [OTHER_TAG] } }),
    ).toBe(`?q=dr&x=1&type=clinician&type=aide&tag=${OTHER_TAG}`);
    expect(writeListChoices(`?q=dr&type=clinician&tag=${TAG}`, specs, { chosen: {} })).toBe("?q=dr");
  });
  it("drops a tag the group doesn't have", () => {
    expect(readListChoices(`?tag=${TAG}`, [typeSpec, tagSpec([OTHER_TAG])])).toEqual({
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
  const everything = { side: null, q: "", types: [], tags: [] } as const;
  const people = { ...everything, side: "people" } as const;
  const places = { ...everything, side: "places" } as const;
  const names = (list: ListedProvider[]) => list.map((p) => p.name);

  it("is one list A to Z, primary or not, with past ones apart", () => {
    const list = directoryList(all, everything);
    expect(names(list.current)).toEqual([
      "Cornerstone Pharmacy",
      "Dr. Elena Alvarez",
      "Dr. Samuel Patel",
      "Senior center",
      "Westside Family Medicine",
    ]);
    expect(list.past).toEqual([whitford]);
    expect(list.count).toBe(6);
  });

  it("shows people or places alone", () => {
    expect(directoryList(all, people)).toMatchObject({ current: [alvarez, patel], past: [whitford] });
    expect(directoryList(all, places)).toMatchObject({ current: [pharmacy, depot, westside], past: [] });
  });

  it("finds people by their place's name and by specialty, the place with them", () => {
    expect(directoryList(all, { ...everything, q: "westside" }).current).toEqual([alvarez, westside]);
    expect(directoryList(all, { ...everything, q: "cardio" }).current).toEqual([patel]);
    expect(directoryList(all, { ...places, q: "ortho" })).toMatchObject({ current: [], count: 0 });
  });

  it("finds them by a word of their kind, from its start", () => {
    const words = {
      clinician: "Clinician Clinicians",
      practice: "Practice Practices",
      unset: "Kind not set",
    };
    const kindWords = (kind: string) => words[kind as keyof typeof words] ?? "";
    const search = (q: string) => directoryList(all, { ...everything, q }, { kindWords });
    expect(search("practices").current).toEqual([westside]);
    expect(search("clinic patel").current).toEqual([patel]);
    expect(search("nician").count).toBe(0);
    // Kind not set is no kind to search for.
    expect(search("not set").count).toBe(0);
  });

  it("filters by any of the kinds, with the search; one kind not set is both sides'", () => {
    const sam = provider({ name: "Sam", type: "person" });
    expect(directoryList(all, { ...everything, types: ["pharmacy", "practice"] }).current).toEqual([
      pharmacy,
      westside,
    ]);
    expect(directoryList([...all, sam], { ...everything, types: ["unset"] }).current).toEqual([sam, depot]);
    expect(directoryList(all, { ...everything, q: "westside", types: ["aide"] }).current).toEqual([]);
  });

  it("has the home among them, counted, and hidden by people alone, a kind or a tag", () => {
    const home = (filters: Partial<DirectoryFilters>) =>
      directoryList(all, { ...everything, ...filters }, { home: HOME });
    expect(home({})).toMatchObject({ home: HOME, count: 7 });
    expect(home({ side: "places" })).toMatchObject({ home: HOME, count: 4 });
    expect(home({ q: "edie home" })).toMatchObject({ home: HOME, current: [], count: 1 });
    expect(home({ q: "westside" }).home).toBeNull();
    expect(home({ side: "people" }).home).toBeNull();
    expect(home({ types: ["practice"] }).home).toBeNull();
    expect(home({ tags: [TAG] }).home).toBeNull();
  });

  it("offers a side only when it has something under the other filters, the home among places", () => {
    const sides = (filters: Partial<DirectoryFilters>, home: typeof HOME | null = null) =>
      [...directoryChoices(all, { ...everything, ...filters }, { home }).side].sort();
    expect(sides({ side: "people" })).toEqual(["people", "places"]);
    expect(sides({ types: ["clinician"] })).toEqual(["people"]);
    expect(sides({ q: "edie" })).toEqual([]);
    expect(sides({ q: "edie" }, HOME)).toEqual(["places"]);
  });

  it("finds the home by its name or address, however its apostrophe is typed", () => {
    for (const q of ["Edie's", "edie’s home", "edies", "elm street", ""])
      expect(homeMatches(HOME, q), q).toBe(true);
    expect(homeMatches(HOME, "edie clinic")).toBe(false);
  });
});

describe("the tag filter", () => {
  it("narrows the list to those carrying any of the tags, with the kinds and search", () => {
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
    const everyone = { side: null, q: "", types: [], tags: [] } as const;
    expect(directoryList(all, { ...everyone, tags: [TAG] }, { tags })).toMatchObject({
      current: [patel],
      past: [lee],
    });
    expect(directoryList(all, { ...everyone, tags: [TAG, OTHER_TAG] }, { tags })).toMatchObject({
      current: [corner, patel],
      past: [lee],
    });
    // A kind and a tag: only those with both.
    expect(
      directoryList(all, { ...everyone, types: ["clinician"], tags: [OTHER_TAG] }, { tags }),
    ).toMatchObject({
      current: [],
      past: [lee],
    });
    expect(directoryList(all, { ...everyone, q: "mina", tags: [TAG] }, { tags }).past).toEqual([lee]);
    expect(directoryList(all, { ...everyone, tags: [TAG] }, { tags: new Map() }).count).toBe(0);
    // No tag: everyone, tags or not.
    expect(directoryList(all, everyone, { tags }).current).toHaveLength(3);
  });
});
