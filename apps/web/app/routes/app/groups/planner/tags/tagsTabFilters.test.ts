import { describe, expect, it } from "vitest";
import { groupTagItems } from "../../../../../lib/tags/tagItems.sync";
import {
  clearTagsTabFilters,
  filterTagRows,
  parseTagsTabFilters,
  setKind,
  setTagsTabQuery,
  tagsKindSection,
} from "./tagsTabFilters";

const TAGS = [
  { id: "bp", name: "Blood pressure", name_key: "blood pressure" },
  { id: "urgent", name: "Urgent", name_key: "urgent" },
  { id: "unused", name: "Unused", name_key: "unused" },
];

const ROWS = [
  { tag_id: "bp", id: "e1", type: "entry" as const },
  { tag_id: "bp", id: "m1", type: "medication" as const },
  { tag_id: "urgent", id: "t1", type: "todo" as const },
  { tag_id: "urgent", id: "t2", type: "todo" as const },
  { tag_id: "urgent", id: "e1", type: "entry" as const },
];

const tagIds = (q: string, kind: Parameters<typeof filterTagRows>[2]["kind"] = "all") =>
  filterTagRows(TAGS, ROWS, { q, kind }).tags.map((t) => t.id);

describe("parseTagsTabFilters", () => {
  it("reads each kind, and anything else as All", () => {
    for (const kind of ["entry", "todo", "provider", "medication"] as const)
      expect(parseTagsTabFilters(`?kind=${kind}&q=x`)).toEqual({ kind });
    for (const search of ["", "?kind=", "?kind=event", "?kind=condition", "?kind=ENTRY"])
      expect(parseTagsTabFilters(search)).toEqual({ kind: "all" });
  });
});

describe("setKind and Clear filters", () => {
  it("sets the kind and keeps the box's text; All drops ?kind=", () => {
    expect(setKind("?q=blood", "todo")).toBe("?q=blood&kind=todo");
    expect(setKind("?kind=todo&q=blood", "medication")).toBe("?kind=medication&q=blood");
    expect(setKind("?kind=todo&q=blood", "all")).toBe("?q=blood");
    expect(setKind("?kind=todo", "all")).toBe("");
  });

  it("removes ?kind= and keeps ?q=", () => {
    expect(clearTagsTabFilters("?kind=provider&q=urg")).toBe("?q=urg");
    expect(clearTagsTabFilters("?kind=provider")).toBe("");
  });
});

describe("setTagsTabQuery", () => {
  it("keeps ?kind= when the box's text changes or is cleared (B-1095)", () => {
    expect(setTagsTabQuery("?kind=todo", "urg")).toBe("?kind=todo&q=urg");
    expect(setTagsTabQuery("?kind=todo&q=urg", "  blood   pressure ")).toBe("?kind=todo&q=blood+pressure");
    expect(setTagsTabQuery("?kind=todo&q=urg", "")).toBe("?kind=todo");
    expect(setTagsTabQuery("?kind=medication&q=urg", "   ")).toBe("?kind=medication");
    expect(parseTagsTabFilters(setTagsTabQuery("?kind=provider", "x")).kind).toBe("provider");
  });

  it("sets and clears the text with no kind", () => {
    expect(setTagsTabQuery("", "knee")).toBe("?q=knee");
    expect(setTagsTabQuery("?q=knee", "")).toBe("");
  });
});

describe("tagsKindSection", () => {
  it("offers All, Timeline, Todos, Providers and Medications, All the default", () => {
    const section = tagsKindSection("?q=x", "todo");
    expect(section).toMatchObject({ title: "Show", current: "todo", defaultId: "all" });
    expect(section.options.map((o) => o.label)).toEqual([
      "All",
      "Timeline",
      "Todos",
      "Providers",
      "Medications",
    ]);
    expect(section.options.map((o) => o.search)).toEqual([
      "?q=x",
      "?q=x&kind=entry",
      "?q=x&kind=todo",
      "?q=x&kind=provider",
      "?q=x&kind=medication",
    ]);
  });
});

describe("filterTagRows", () => {
  it("keeps everything, unused tags included, with no text and All", () => {
    expect(filterTagRows(TAGS, ROWS, { q: "  ", kind: "all" })).toEqual({ tags: TAGS, rows: ROWS });
  });

  it("keeps the tags whose name has a word starting with the typed word", () => {
    expect(tagIds("press")).toEqual(["bp"]);
    expect(tagIds("BLOOD")).toEqual(["bp"]);
    expect(tagIds("u")).toEqual(["urgent", "unused"]);
    expect(tagIds("rgent")).toEqual([]);
    expect(filterTagRows(TAGS, ROWS, { q: "urg", kind: "all" }).rows.map((r) => r.id)).toEqual([
      "t1",
      "t2",
      "e1",
    ]);
  });

  it("keeps only the kind's rows and drops the tags without one", () => {
    const todos = filterTagRows(TAGS, ROWS, { q: "", kind: "todo" });
    expect(todos.tags.map((t) => t.id)).toEqual(["urgent"]);
    expect(todos.rows.map((r) => r.id)).toEqual(["t1", "t2"]);
    expect(tagIds("", "entry")).toEqual(["bp", "urgent"]);
    expect(tagIds("", "provider")).toEqual([]);
    // The totals follow the kind.
    const groups = groupTagItems(todos.tags, todos.rows);
    expect(groups.map((g) => [g.tag.id, g.total])).toEqual([["urgent", 2]]);
  });

  it("takes the text and the kind together", () => {
    expect(tagIds("blood", "entry")).toEqual(["bp"]);
    expect(tagIds("blood", "todo")).toEqual([]);
  });
});
