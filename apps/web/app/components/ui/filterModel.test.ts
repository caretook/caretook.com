import { describe, expect, it, vi } from "vitest";
import type { FilterSection, FilterSheetSection, FilterState } from "./filterModel";
import type { MenuSection } from "./menuModel";

import {
  activeChips,
  clearAll,
  clearSection,
  CLEAR_FILTERS_ID,
  filterButtonName,
  filterChips,
  filterCount,
  filterMenuEntries,
  foldedSummary,
  NO_FILTERS,
  readListChoices,
  sectionsOn,
  showOnly,
  toggle,
  writeListChoices,
} from "./filterModel";
import { SEPARATOR } from "./menuModel";

// A medications-like list: Status and Type, each "all" by default. Searches are plain strings.
const status = (current: string): FilterSection => ({
  id: "status",
  title: "Status",
  current,
  defaultId: "all",
  options: [
    { id: "all", label: "All", search: "?q=met" },
    { id: "current", label: "Current", search: "?q=met&status=current" },
    { id: "completed", label: "Completed", search: "?q=met&status=completed" },
  ],
});
const type = (current: string, chipLabel?: string): FilterSection => ({
  id: "type",
  title: "Type",
  current,
  defaultId: "all",
  chipLabel,
  options: [
    { id: "all", label: "All types", search: "?q=met&status=current" },
    { id: "otc", label: "Over the counter", search: "?q=met&status=current&type=otc" },
  ],
});
const CLEAR = "?q=met";

describe("filterCount and filterButtonName", () => {
  it("counts the sections off their default", () => {
    expect(filterCount([status("all"), type("all")])).toBe(0);
    expect(filterCount([status("current"), type("all")])).toBe(1);
    expect(filterCount([status("current"), type("otc")])).toBe(2);
  });

  it("reads a current that isn't an option as the default", () => {
    expect(filterCount([status("bogus")])).toBe(0);
    expect(filterChips([status("bogus")])).toEqual([]);
  });

  it("names the button Filter, or Filter, N on", () => {
    expect(filterButtonName(0)).toBe("Filter");
    expect(filterButtonName(2)).toBe("Filter, 2 on");
  });
});

describe("filterChips", () => {
  it("makes no chip for a section on its default", () => {
    expect(filterChips([status("all"), type("all")])).toEqual([]);
  });

  it("makes a chip per section off its default, in section order, clearing to that section's default search", () => {
    expect(filterChips([status("current"), type("otc")])).toEqual([
      {
        id: "status",
        label: "Current",
        name: "Current: clear this filter",
        to: { search: "?q=met" },
        current: true,
      },
      {
        id: "type",
        label: "Over the counter",
        name: "Over the counter: clear this filter",
        to: { search: "?q=met&status=current" },
        current: true,
      },
    ]);
  });

  it("uses the section's chipLabel when given", () => {
    const [chip] = filterChips([type("otc", "OTC")]);
    expect(chip).toMatchObject({ label: "OTC", name: "OTC: clear this filter" });
  });

  it("appends the extra chips, not counted, with a default or given name", () => {
    const sections = [status("current")];
    const chips = filterChips(sections, [
      { id: "author", label: "By Ann", search: "?status=current" },
      { id: "other", label: "Other", search: "", name: "Other: clear it" },
    ]);
    expect(chips.map((c) => [c.id, c.name, c.to])).toEqual([
      ["status", "Current: clear this filter", { search: "?q=met" }],
      ["author", "By Ann: clear this filter", { search: "?status=current" }],
      ["other", "Other: clear it", { search: "" }],
    ]);
    expect(filterCount(sections)).toBe(1);
  });
});

describe("filterMenuEntries", () => {
  const sectionsOf = (entries: ReturnType<typeof filterMenuEntries>) =>
    entries.filter((e): e is MenuSection => !!e && "type" in e && e.type === "section");

  it("has a titled single-selection section per filter, the current option selected", () => {
    const entries = filterMenuEntries([status("current"), type("all")], CLEAR, () => undefined);
    const sections = sectionsOf(entries);
    expect(sections.map((s) => [s.id, s.title, s.selection?.selected])).toEqual([
      ["status", "Status", "status:current"],
      ["type", "Type", "type:all"],
    ]);
    expect(sections[1]!.items).toEqual([
      { id: "type:all", label: "All types" },
      { id: "type:otc", label: "Over the counter" },
    ]);
  });

  it("goes to an option's search when it's chosen", () => {
    const go = vi.fn();
    const [first] = sectionsOf(filterMenuEntries([status("all")], CLEAR, go));
    first!.selection!.onChange("status:completed");
    expect(go).toHaveBeenCalledWith("?q=met&status=completed");
  });

  it("has no Clear filters with nothing on", () => {
    const entries = filterMenuEntries([status("all"), type("all")], CLEAR, () => undefined);
    expect(entries).toHaveLength(2);
    expect(entries).not.toContain(SEPARATOR);
  });

  it("ends with a separator and Clear filters (to the clear search) while any filter is on", () => {
    const go = vi.fn();
    const entries = filterMenuEntries([status("all"), type("otc")], CLEAR, go);
    expect(entries).toHaveLength(4);
    expect(entries[2]).toBe(SEPARATOR);
    const clear = entries[3] as { id: string; label: string; onAction: () => void };
    expect([clear.id, clear.label]).toEqual([CLEAR_FILTERS_ID, "Clear filters"]);
    clear.onAction();
    expect(go).toHaveBeenCalledWith(CLEAR);
  });
});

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
