import { describe, expect, it } from "vitest";
import type { FilterSheetSection, FilterState } from "./filterModel";

import {
  activeChips,
  clearAll,
  clearSection,
  foldedSummary,
  keepAvailable,
  NO_FILTERS,
  readListChoices,
  sectionsOn,
  showOnly,
  toggle,
  writeListChoices,
} from "./filterModel";

// A timeline-like sheet: Kind (Vitals carry their types), When (pick one, a custom range), Logged by, Tag.
const vitalTypes: FilterSheetSection = {
  id: "vital",
  title: "Vital",
  pick: "any",
  options: [
    { id: "bp", label: "Blood pressure" },
    { id: "temp", label: "Temperature" },
  ],
};
const kind: FilterSheetSection = {
  id: "kind",
  title: "Kind",
  pick: "any",
  options: [
    { id: "note", label: "Notes" },
    { id: "vital", label: "Vitals", sub: vitalTypes },
    { id: "dose", label: "Doses" },
  ],
};
const when: FilterSheetSection = {
  id: "when",
  title: "When",
  pick: "one",
  options: [
    { id: "7d", label: "7 days" },
    { id: "30d", label: "30 days" },
    { id: "custom", label: "Custom", range: true },
  ],
};
const author: FilterSheetSection = {
  id: "author",
  title: "Logged by",
  pick: "any",
  people: true,
  options: [
    { id: "u1", label: "Mara Lind", person: { id: "u1", name: "Mara Lind" } },
    { id: "u2", label: "Teo Brask", person: { id: "u2", name: "Teo Brask" } },
  ],
};
const tag: FilterSheetSection = {
  id: "tag",
  title: "Tag",
  pick: "any",
  options: [
    { id: "t1", label: "Knee" },
    { id: "t2", label: "Sleep" },
  ],
};
const SHEET = [kind, when, author, tag];
const tap = (state: FilterState, section: string, option: string) => toggle(SHEET, state, section, option);
const taps = (...steps: [string, string][]) => steps.reduce((s, [sec, opt]) => tap(s, sec, opt), NO_FILTERS);

describe("toggle", () => {
  it("turns an any-of choice on and off, keeping the others", () => {
    const both = taps(["kind", "note"], ["kind", "dose"]);
    expect(both.chosen.kind).toEqual(["note", "dose"]);
    expect(tap(both, "kind", "note").chosen.kind).toEqual(["dose"]);
    expect(tap(tap(both, "kind", "note"), "kind", "dose")).toEqual(NO_FILTERS);
  });

  it("turns a pick-one choice off on a second tap and replaces it with a new one", () => {
    expect(taps(["when", "7d"], ["when", "7d"])).toEqual(NO_FILTERS);
    expect(taps(["when", "7d"], ["when", "30d"]).chosen.when).toEqual(["30d"]);
  });

  it("drops the custom range when its choice goes off or is replaced", () => {
    const custom = { ...tap(NO_FILTERS, "when", "custom"), range: { from: "2027-05-01", to: "2027-05-31" } };
    expect(tap(custom, "when", "7d")).toEqual({ chosen: { when: ["7d"] } });
    expect(tap(custom, "when", "custom")).toEqual(NO_FILTERS);
  });

  it("narrows only its parent with a sub-choice, turning the parent on", () => {
    const state = taps(["kind", "note"], ["vital", "bp"]);
    expect(state.chosen).toEqual({ kind: ["note", "vital"], vital: ["bp"] });
  });

  it("drops a parent's sub-choices when the parent goes off", () => {
    const state = taps(["kind", "vital"], ["vital", "bp"], ["tag", "t1"], ["kind", "vital"]);
    expect(state.chosen).toEqual({ tag: ["t1"] });
  });

  it("ignores an unknown section or option", () => {
    const state = taps(["tag", "t1"]);
    expect(tap(state, "nope", "t1")).toBe(state);
    expect(tap(state, "tag", "nope")).toBe(state);
  });
});

describe("showOnly, clearSection and clearAll", () => {
  const busy = {
    ...taps(["kind", "note"], ["kind", "vital"], ["vital", "bp"], ["tag", "t1"], ["when", "custom"]),
    range: { from: "2027-05-01" },
  };

  it("replaces one section with one choice and keeps the others", () => {
    expect(showOnly(SHEET, busy, "kind", "dose")).toEqual({
      chosen: { kind: ["dose"], tag: ["t1"], when: ["custom"] },
      range: { from: "2027-05-01" },
    });
  });

  it("makes a sub-choice's parent its section's only choice", () => {
    expect(showOnly(SHEET, taps(["kind", "note"]), "vital", "temp").chosen).toEqual({
      kind: ["vital"],
      vital: ["temp"],
    });
  });

  it("clears one section with its sub-choices and range, or just a nested section", () => {
    expect(clearSection(SHEET, busy, "kind").chosen).toEqual({ tag: ["t1"], when: ["custom"] });
    expect(clearSection(SHEET, busy, "vital").chosen).toEqual({
      kind: ["note", "vital"],
      tag: ["t1"],
      when: ["custom"],
    });
    expect(clearSection(SHEET, busy, "when")).toEqual({
      chosen: { kind: ["note", "vital"], vital: ["bp"], tag: ["t1"] },
    });
    expect(clearAll()).toEqual(NO_FILTERS);
  });
});

describe("sectionsOn and foldedSummary", () => {
  it("counts sections with a choice on, not choices, ignoring unknown ids", () => {
    expect(sectionsOn(SHEET, NO_FILTERS)).toBe(0);
    const state = taps(["kind", "note"], ["kind", "vital"], ["vital", "bp"], ["tag", "t1"], ["tag", "t2"]);
    expect(sectionsOn(SHEET, state)).toBe(2);
    expect(sectionsOn(SHEET, { chosen: { tag: ["gone"] } })).toBe(0);
  });

  it("names what is on, sub-choices in their parent's place, and is empty with nothing on", () => {
    const state = taps(["kind", "dose"], ["kind", "vital"], ["vital", "temp"]);
    expect(foldedSummary(kind, state)).toEqual(["Temperature", "Doses"]);
    expect(foldedSummary(tag, state)).toEqual([]);
  });
});

describe("activeChips", () => {
  it("gives one chip per kind or tag, sub-choices in their parent's place, each x leading to the state without it", () => {
    const state = taps(["kind", "note"], ["kind", "vital"], ["vital", "bp"], ["tag", "t2"]);
    const chips = activeChips(SHEET, state);
    expect(chips.map((c) => c.id)).toEqual(["kind:note", "vital:bp", "tag:t2"]);
    expect(chips[1]?.without.chosen).toEqual({ kind: ["note", "vital"], tag: ["t2"] });
  });

  it("gives one chip per person section, holding its people, whose x clears the section", () => {
    const state = taps(["author", "u1"], ["author", "u2"], ["tag", "t1"]);
    const chips = activeChips(SHEET, state);
    expect(chips.map((c) => [c.type, c.id])).toEqual([
      ["people", "author"],
      ["choice", "tag:t1"],
    ]);
    const people = chips[0];
    expect(people?.type === "people" && people.people.map((p) => p.id)).toEqual(["u1", "u2"]);
    expect(people?.without.chosen).toEqual({ tag: ["t1"] });
  });

  it("carries the custom range on its chip", () => {
    const state = { ...taps(["when", "custom"]), range: { from: "2027-05-01", to: "2027-05-31" } };
    expect(activeChips(SHEET, state)).toEqual([
      expect.objectContaining({
        id: "when:custom",
        range: { from: "2027-05-01", to: "2027-05-31" },
        without: NO_FILTERS,
      }),
    ]);
  });
});

describe("readListChoices and writeListChoices", () => {
  const SPECS = [
    { section: "type", param: "type", pick: "any", values: ["a", "b", "c"] },
    { section: "status", param: "status", pick: "one", values: ["on", "off"] },
  ] as const;

  it("reads repeated values for pick any and the first valid one for pick one, dropping the rest", () => {
    expect(
      readListChoices("?type=b&q=x&type=zz&type=a&type=b&status=nope&status=off&status=on", SPECS),
    ).toEqual({ chosen: { type: ["b", "a"], status: ["off"] } });
    expect(readListChoices("?q=x", SPECS)).toEqual(NO_FILTERS);
  });

  it("writes each section where its parameter stood, new ones at the end, every other parameter kept", () => {
    const state = { chosen: { type: ["c", "a"], status: ["on", "off"] } };
    expect(writeListChoices("?q=x&type=b&who=me&type=a", SPECS, state)).toBe(
      "?q=x&type=c&type=a&who=me&status=on",
    );
    expect(writeListChoices("?type=b&q=x&status=off", SPECS, NO_FILTERS)).toBe("?q=x");
    expect(writeListChoices("", SPECS, NO_FILTERS)).toBe("");
    expect(writeListChoices("?q=x", SPECS, { chosen: { type: ["zz"] } })).toBe("?q=x");
  });
});

describe("keepAvailable (the sheet's sections without empty choices)", () => {
  const opt = (id: string) => ({ id, label: id });
  const [KIND, WHEN, BY, TAG, VITAL] = ["kind", "when", "by", "tag", "vital"];
  const [ANA, CAL, TAG_A, TAG_B] = ["ana", "cal", "tag-a", "tag-b"];
  const SECTIONS: FilterSheetSection[] = [
    {
      id: KIND,
      title: "Kind",
      pick: "any",
      options: [
        opt("note"),
        { ...opt("vital"), sub: { id: VITAL, title: "Vital type", pick: "any", options: [opt("weight")] } },
      ],
    },
    { id: WHEN, title: "When", pick: "one", options: [opt("7d"), opt("30d")] },
    { id: BY, title: "Logged by", pick: "any", people: true, options: [opt(ANA), opt(CAL)] },
    { id: TAG, title: "Tag", pick: "any", options: [opt(TAG_A), opt(TAG_B)] },
  ];
  const none = new Set<string>();
  const available = { [BY]: new Set([ANA]), [TAG]: new Set([TAG_A]), [VITAL]: none };
  const state = (chosen: FilterState["chosen"]): FilterState => ({ chosen });
  const ids = (sections: FilterSheetSection[]) =>
    Object.fromEntries(
      sections.map((s) => [
        s.id,
        s.options.map((o) => (o.sub ? `${o.id}>${o.sub.options.map((x) => x.id).join(",")}` : o.id)),
      ]),
    );

  it("drops a person, tag or type with no entries, and a section left empty", () => {
    expect(ids(keepAvailable(SECTIONS, { ...available, [TAG]: none }, state({})))).toEqual({
      [KIND]: ["note", "vital"],
      [WHEN]: ["7d", "30d"],
      [BY]: [ANA],
    });
  });

  it("keeps a choice that is on, with no entries", () => {
    const on = state({ [BY]: [CAL], [TAG]: [TAG_B], [VITAL]: ["weight"] });
    expect(ids(keepAvailable(SECTIONS, available, on))).toEqual({
      [KIND]: ["note", "vital>weight"],
      [WHEN]: ["7d", "30d"],
      [BY]: [ANA, CAL],
      [TAG]: [TAG_A, TAG_B],
    });
  });

  it("drops nothing before the answer", () => {
    expect(keepAvailable(SECTIONS, null, state({}))).toEqual(SECTIONS);
  });

  it("keeps every option of a section available doesn't name, Kind and When included", () => {
    const kept = keepAvailable(SECTIONS, { [BY]: new Set([ANA]) }, state({}));
    expect(kept.slice(0, 2)).toEqual(SECTIONS.slice(0, 2));
    expect(ids(kept)[TAG]).toEqual([TAG_A, TAG_B]);
  });
});
