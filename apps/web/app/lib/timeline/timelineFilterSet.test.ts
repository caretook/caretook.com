import { afterEach, describe, expect, it, vi } from "vitest";
import {
  choicePeriod,
  clearChoices,
  nutritionOnly,
  queryChoices,
  readChoices,
  showOnlyChoice,
  showOnlyLinks,
  toggleChoice,
  writeChoices,
} from "./timelineFilterSet";
import { clearQuery, setDay, setQuery, TIMELINE_KINDS } from "./timelineFilters";

const ALEX = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const SAM = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0aaa";
const NAUSEA = "5a1e2b3c-4d5e-4f60-8a71-92b3c4d5e6f7";
const FALL = "6b2f3c4d-5e6f-4a71-8b82-a3c4d5e6f708";
const TAG_A = "8c3a4d5e-6f70-4b82-9c93-b4d5e6f70819";
const TAG_B = "9d4b5e6f-7081-4c93-8da4-c5e6f708192a";
const PERIOD = "3f2b8c1e-5d1a-4c2e-9a77-0b6f3c1e0042";

describe("nutritionOnly", () => {
  const isTag = (id: string) => id === TAG_A;
  it.each([
    ["Nutrition", "?kind=nutrition", true],
    ["Nutrition with a When", "?kind=nutrition&when=7d", true],
    ["Nutrition with a care period", `?kind=nutrition&period=${PERIOD}`, true],
    ["nothing chosen", "", false],
    ["another kind", "?kind=symptom", false],
    ["a second kind", "?kind=nutrition&kind=dose", false],
    ["a logger", `?kind=nutrition&author=${SAM}`, false],
    ["a person involved", `?kind=nutrition&with=${ALEX}`, false],
    ["a tag", `?kind=nutrition&tag=${TAG_A}`, false],
    ["a tag the group doesn't have", `?kind=nutrition&tag=${TAG_B}`, true],
  ])("%s", (_name, search, only) => {
    expect(nutritionOnly(readChoices(search), "", isTag)).toBe(only);
  });

  it("is false while searching", () => {
    expect(nutritionOnly(readChoices("?kind=nutrition"), "soup", isTag)).toBe(false);
  });
});

describe("readChoices and writeChoices", () => {
  it("read repeated parameters as any of, and write them back in a stable order", () => {
    const search = `?tag=${TAG_B}&kind=dose&author=${SAM}&kind=note&tag=${TAG_A}&author=${ALEX}&kind=dose&with=${ALEX}&with=Jenna`;
    const state = readChoices(search);
    expect(state.chosen).toEqual({
      kind: ["note", "dose"],
      author: [SAM, ALEX],
      with: [ALEX, "name:jenna"],
      tag: [TAG_B, TAG_A],
    });
    const written = writeChoices("", state);
    expect(written).toBe(
      `?kind=note&kind=dose&author=${SAM}&author=${ALEX}&with=${ALEX}&with=jenna&tag=${TAG_B}&tag=${TAG_A}`,
    );
    expect(writeChoices(written, readChoices(written))).toBe(written);
  });

  it.each([
    ["a vital type", "?kind=vital&vital=bloodPressure", { kind: ["vital"], vital: ["bloodPressure"] }],
    [
      "repeated symptom types",
      `?kind=symptom&symptom=${NAUSEA}&symptom=${FALL.toUpperCase()}`,
      { kind: ["symptom"], symptom: [NAUSEA, FALL] },
    ],
    ["an author", `?author=${ALEX}`, { author: [ALEX] }],
    ["a tag", `?tag=${TAG_A}`, { tag: [TAG_A] }],
    ["a search's care period", `?q=knee&period=${PERIOD}`, { when: [PERIOD] }],
    ["a care period alone", `?period=${PERIOD}`, { when: [PERIOD] }],
  ])("read an old link with %s as the same choices, and write it back as it was", (_name, search, chosen) => {
    expect(readChoices(search).chosen).toEqual(chosen);
    expect(writeChoices(search, readChoices(search))).toBe(search.replace(FALL.toUpperCase(), FALL));
  });

  it("drop what names nothing: unknown kinds and types, a narrowing without its kind, ids that aren't ids", () => {
    expect(
      readChoices(`?kind=medication&vital=weight&symptom=${NAUSEA}&author=alex&tag=urgent&when=1y&with=%20`),
    ).toEqual({ chosen: {} });
    expect(readChoices("?kind=vital&vital=altitude").chosen).toEqual({ kind: ["vital"] });
  });

  it("read a custom When with its days, and drop one with no valid day", () => {
    expect(readChoices("?when=custom&from=2026-11-01&to=2026-11-07")).toEqual({
      chosen: { when: ["custom"] },
      range: { from: "2026-11-01", to: "2026-11-07" },
    });
    expect(readChoices("?when=custom&from=2026-11-01&to=2026-02-30")).toEqual({
      chosen: { when: ["custom"] },
      range: { from: "2026-11-01" },
    });
    expect(readChoices("?when=custom&from=soon")).toEqual({ chosen: {} });
    expect(readChoices("?when=30d")).toEqual({ chosen: { when: ["30d"] } });
    expect(writeChoices("", { chosen: { when: ["custom"] }, range: { to: "2026-11-07" } })).toBe(
      "?when=custom&to=2026-11-07",
    );
  });

  it("write a period as ?period= and a preset as ?when=, never both", () => {
    expect(writeChoices(`?period=${PERIOD}`, { chosen: { when: ["7d"] } })).toBe("?when=7d");
    expect(writeChoices("?when=custom&from=2026-11-01", { chosen: { when: [PERIOD] } })).toBe(
      `?period=${PERIOD}`,
    );
  });

  it("leave q, day and parameters they don't own alone", () => {
    const search = "?view=cards&q=fall&day=2026-11-03";
    expect(readChoices(search)).toEqual({ chosen: {} });
    expect(writeChoices(search, { chosen: { kind: ["note"] } })).toBe(
      "?kind=note&q=fall&view=cards&day=2026-11-03",
    );
    expect(clearChoices(`?kind=note&q=fall&tag=${TAG_A}&day=2026-11-03`)).toBe("?q=fall&day=2026-11-03");
  });
});

describe("toggleChoice, showOnlyChoice and clearChoices", () => {
  it("toggle a kind on beside another, and off again", () => {
    const two = toggleChoice("?kind=note", "kind", "dose");
    expect(readChoices(two).chosen.kind).toEqual(["note", "dose"]);
    expect(toggleChoice(two, "kind", "dose")).toBe("?kind=note");
  });

  it("turning a kind off drops its narrowing; a type turns its kind on", () => {
    expect(toggleChoice("?kind=vital&kind=note&vital=weight", "kind", "vital")).toBe("?kind=note");
    expect(toggleChoice(`?kind=symptom&symptom=${NAUSEA}`, "kind", "symptom")).toBe("");
    expect(toggleChoice("?kind=note", "vital", "weight")).toBe("?kind=note&kind=vital&vital=weight");
    expect(clearChoices(`?kind=symptom&symptom=${NAUSEA}&tag=${TAG_A}`, "kind")).toBe(`?tag=${TAG_A}`);
    expect(clearChoices(`?kind=symptom&symptom=${NAUSEA}&tag=${TAG_A}`, "symptom")).toBe(
      `?kind=symptom&tag=${TAG_A}`,
    );
    expect(showOnlyChoice("", "symptom", NAUSEA)).toBe(`?kind=symptom&symptom=${NAUSEA}`);
  });

  it("When is pick one: a preset replaces a period, a second tap turns it off", () => {
    expect(toggleChoice(`?period=${PERIOD}`, "when", "7d")).toBe("?when=7d");
    expect(toggleChoice("?when=7d", "when", "7d")).toBe("");
  });

  it("show only one choice, keeping the other sections", () => {
    const search = `?kind=note&kind=dose&author=${SAM}&tag=${TAG_A}`;
    expect(showOnlyChoice(search, "kind", "vital")).toBe(`?kind=vital&author=${SAM}&tag=${TAG_A}`);
    expect(showOnlyChoice(search, "author", ALEX)).toBe(`?kind=note&kind=dose&author=${ALEX}&tag=${TAG_A}`);
  });

  it("change nothing for an id the reader wouldn't know", () => {
    expect(toggleChoice("?kind=note", "kind", "medication")).toBe("?kind=note");
    expect(toggleChoice("?kind=note", "author", "alex")).toBe("?kind=note");
  });
});

describe("the search and the day jump on top of choices", () => {
  const on = `?kind=note&kind=dose&period=${PERIOD}`;

  it("setQuery and setDay keep two kinds and a care period; clearQuery keeps the period", () => {
    const searched = setQuery(on, "walk");
    expect(readChoices(searched)).toEqual(readChoices(on));
    expect(new URLSearchParams(searched).get("q")).toBe("walk");
    const jumped = setDay(on, "2026-11-03");
    expect(readChoices(jumped)).toEqual(readChoices(on));
    expect(new URLSearchParams(jumped).get("day")).toBe("2026-11-03");
    expect(readChoices(clearQuery(searched))).toEqual(readChoices(on));
    expect(choicePeriod(readChoices(clearQuery(`?q=knee&period=${PERIOD}`)))).toBe(PERIOD);
  });
});

describe("queryChoices", () => {
  it("gives the query every section's ids, Involved as members and names, and a period's range", () => {
    const state = readChoices(
      `?kind=vital&vital=weight&author=${ALEX}&with=${SAM}&with=Jenna%20&tag=${TAG_A}&period=${PERIOD}`,
    );
    const range = { from: "2026-10-01T07:00:00.000Z", to: null };
    expect(queryChoices(state, new Date("2026-11-20T12:00:00.000Z"), range)).toEqual({
      kinds: ["vital"],
      vitals: ["weight"],
      symptoms: [],
      loggedBy: [ALEX],
      involved: [{ personId: SAM }, { name: "jenna" }],
      tags: [TAG_A],
      when: range,
    });
  });

  it("counts a preset back from now to the history's cutoff, and a period off the track as any time", () => {
    const now = new Date("2026-11-20T12:00:00.000Z");
    expect(queryChoices(readChoices("?when=7d"), now).when).toEqual({
      from: "2026-11-13T12:00:00.000Z",
      to: "2026-11-20T12:01:00.001Z",
    });
    expect(queryChoices(readChoices(`?period=${PERIOD}`), now, null).when).toBeNull();
  });
});

describe("showOnlyLinks", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Every `URLSearchParams` made from `search`. */
  const countReads = (search: string) => {
    const counted = { reads: 0 };
    vi.stubGlobal(
      "URLSearchParams",
      class extends URLSearchParams {
        constructor(init?: ConstructorParameters<typeof URLSearchParams>[0]) {
          super(init);
          if (init === search) counted.reads += 1;
        }
      },
    );
    return counted;
  };

  /** The link a row made before: `showOnlyChoice`, or the search when that already shows. */
  const before = (search: string, sectionId: string, optionId: string) => {
    const next = showOnlyChoice(search, sectionId, optionId);
    return next === writeChoices(search, readChoices(search)) ? search : next;
  };

  const choices: [string, string][] = [
    ...TIMELINE_KINDS.map((kind): [string, string] => ["kind", kind]),
    ["author", ALEX],
    ["author", SAM],
    ["author", "alex"],
    ["vital", "weight"],
    ["symptom", NAUSEA],
    ["tag", TAG_B],
  ];

  it("read the search once for every row's link, each link as before", () => {
    const searches = [
      "",
      `?tag=${TAG_A}&day=2026-03-04&kind=dose&q=nausea&author=${SAM}`,
      `?kind=vital&vital=weight&when=custom&from=2026-01-01&period=${PERIOD}`,
      `?author=${ALEX}&kind=symptom&symptom=${NAUSEA}&symptom=${FALL}`,
    ];
    const only = showOnlyLinks();
    for (const search of searches) {
      const expected = choices.map(([sectionId, optionId]) => before(search, sectionId, optionId));
      const counted = countReads(search);
      const rows = Array.from({ length: 30 }, () =>
        choices.map(([sectionId, optionId]) => only(search, sectionId, optionId)),
      );
      vi.unstubAllGlobals();
      expect(counted.reads).toBe(1);
      for (const row of rows) expect(row).toEqual(expected);
    }
  });
});
