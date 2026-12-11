import { readEntryPeople } from "@caretook/data/domain";
import { ENGLISH, planner, wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { readListChoices, writeListChoices } from "../../../../components/ui/filterModel";
import {
  emptyPastText,
  emptyUpcomingText,
  onlyQueryChanged,
  parsePastFilters,
  parseUpcomingFilters,
  pastBySpec,
  pastTagChip,
  plannerEntryFilters,
  plannerQueryOf,
  setShow,
  showsEntry,
  tabSearch,
  upcomingFilterSections,
} from "./upcomingFilters";

const A = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c00a1";
const B = "1c2d3e4f-5a6b-4c7d-8e9f-a0b1c2d3e4f5";
const T = "6f1c1d1e-0000-4000-8000-000000000001";
const T2 = "6f1c1d1e-0000-4000-8000-000000000002";
const URGENT = { id: T, name: "Urgent" };

describe("parseUpcomingFilters", () => {
  it("reads events only (?kind=event), todos only (?show=todos) and the author", () => {
    expect(parseUpcomingFilters(`?kind=event&author=${A}`)).toEqual({
      kind: "event",
      author: A,
      show: "event",
      todosOnly: false,
      tag: null,
      view: "tree",
      who: "everyone",
    });
    expect(parseUpcomingFilters(`?show=todos&author=${A}`)).toEqual({
      kind: null,
      author: A,
      show: "todos",
      todosOnly: true,
      tag: null,
      view: "tree",
      who: "everyone",
    });
    expect(parseUpcomingFilters("")).toEqual({
      kind: null,
      author: null,
      show: "all",
      todosOnly: false,
      tag: null,
      view: "tree",
      who: "everyone",
    });
    expect(parseUpcomingFilters(`?tag=${T}`).tag).toBe(T);
    // The todo view.
    expect(parseUpcomingFilters("?show=todos&subtasks=own")).toMatchObject({ show: "todos", view: "own" });
  });

  it("reads a kind Upcoming doesn't list as All", () => {
    for (const search of ["?kind=vital", "?kind=note", "?kind=nonsense", "?show=nonsense"])
      expect(parseUpcomingFilters(search)).toMatchObject({ kind: null, show: "all", todosOnly: false });
    expect(parseUpcomingFilters(`?kind=vital&author=${A}`).author).toBe(A);
  });

  it("reads who it's assigned to (?who=), an unknown one as everyone", () => {
    expect(parseUpcomingFilters("?who=mine").who).toBe("mine");
    expect(parseUpcomingFilters("?who=unassigned").who).toBe("unassigned");
    for (const search of ["", "?who=", "?who=everyone", "?who=nobody"])
      expect(parseUpcomingFilters(search).who).toBe("everyone");
  });

  it("lets todos only win over events when both are written", () => {
    expect(parseUpcomingFilters("?kind=event&show=todos")).toMatchObject({ kind: null, show: "todos" });
  });
});

describe("parsePastFilters", () => {
  it("keeps only the authors and tags (Past lists events)", () => {
    expect(parsePastFilters(`?kind=note&show=todos&author=${A}`)).toEqual({ authors: [A], tags: [] });
    expect(parsePastFilters(`?tag=${T}`)).toEqual({ authors: [], tags: [T] });
    expect(parsePastFilters("")).toEqual({ authors: [], tags: [] });
  });

  it("reads several authors and tags in the order written, lower-cased and once each", () => {
    expect(
      parsePastFilters(`?author=${A}&tag=${T}&author=${B.toUpperCase()}&tag=${T2}&author=${A}&tag=${T}`),
    ).toEqual({ authors: [A, B], tags: [T, T2] });
  });

  it("drops a value that isn't an id and keeps the rest", () => {
    expect(parsePastFilters(`?author=nobody&author=${A}&author=&tag=x&tag=${T}`)).toEqual({
      authors: [A],
      tags: [T],
    });
  });
});

describe("plannerQueryOf", () => {
  it("reads ?q= tidied, empty without it", () => {
    expect(plannerQueryOf("?q=%20eye%20%20doctor%20&author=x")).toBe("eye doctor");
    expect(plannerQueryOf(`?author=${A}`)).toBe("");
  });
});

describe("plannerEntryFilters", () => {
  it("is one narrow condition over Logged by and Tag, any of each, with author and tag left null", () => {
    const filters = plannerEntryFilters([A, B], [T, T2], [T, T2.toUpperCase()]);
    expect(filters).toMatchObject({ kind: null, author: null, tag: null });
    expect(filters.narrow?.sql).toContain("timeline_entry.created_by IN (?, ?)");
    expect(filters.narrow?.sql).toContain("l.tag_id IN (?, ?)");
    expect(filters.narrow?.params).toEqual([A, B, T, T2]);
  });

  it("is one value as before, and no condition with none", () => {
    expect(plannerEntryFilters([A], [], []).narrow?.params).toEqual([A]);
    expect(plannerEntryFilters([], [], []).narrow).toBeNull();
  });

  it("drops a tag the group doesn't have (and keeps the author)", () => {
    expect(plannerEntryFilters([A], [T], [T2]).narrow?.params).toEqual([A]);
    expect(plannerEntryFilters([], [T], [T2]).narrow).toBeNull();
  });
});

describe("pastBySpec", () => {
  it("reads and writes several ?author= values, keeping the other parameters", () => {
    const spec = [pastBySpec([A, B])];
    expect(readListChoices(`?author=${A}&q=x&author=${B}&author=nobody`, spec).chosen).toEqual({
      author: [A, B],
    });
    expect(readListChoices(`?author=${A}`, spec).chosen).toEqual({ author: [A] });
    expect(writeListChoices(`?tag=${T}&author=${A}&q=x`, spec, { chosen: { author: [A, B] } })).toBe(
      `?tag=${T}&author=${A}&author=${B}&q=x`,
    );
    expect(writeListChoices(`?author=${A}&author=${B}&tag=${T}`, spec, { chosen: {} })).toBe(`?tag=${T}`);
  });
});

describe("setShow", () => {
  it("sets one choice, drops the other's parameter and keeps the rest", () => {
    expect(setShow(`?author=${A}`, "event")).toBe(`?kind=event&author=${A}`);
    expect(setShow(`?kind=event&author=${A}`, "todos")).toBe(`?show=todos&author=${A}`);
    expect(setShow(`?show=todos&x=1`, "event")).toBe("?kind=event&x=1");
    expect(setShow(`?show=todos&author=${A}`, "all")).toBe(`?author=${A}`);
    expect(setShow("?kind=event", "all")).toBe("");
  });
});

/** What a tab link carries: each parameter's values (a single one as a string), nothing for the rest. */
const carried = (search: string, tab: "planner" | "past") => {
  const params = tabSearch(search, tab);
  return Object.fromEntries(
    [...new Set(params.keys())].map((key) => {
      const all = params.getAll(key);
      return [key, all.length === 1 ? all[0] : all];
    }),
  );
};

describe("tabSearch", () => {
  it("carries what Upcoming shows and the author to the Planner tab, and only the author to Past", () => {
    expect(carried(`?kind=event&author=${A}&q=x`, "planner")).toEqual({ kind: "event", author: A });
    expect(carried(`?show=todos&author=${A}`, "planner")).toEqual({ show: "todos", author: A });
    expect(carried(`?kind=event&show=todos&author=${A}`, "past")).toEqual({ author: A });
    expect(carried("?kind=vital", "planner")).toEqual({});
    // The tag goes to both tabs.
    expect(carried(`?tag=${T}`, "planner").tag).toBe(T);
    expect(carried(`?show=todos&tag=${T}`, "past")).toEqual({ tag: T });
  });

  it("carries every author and tag, in order, to both tabs; a bad id goes", () => {
    const search = `?author=${A}&tag=${T}&author=${B}&tag=${T2}&author=nobody&q=x`;
    for (const tab of ["planner", "past"] as const)
      expect(carried(search, tab)).toEqual({ author: [A, B], tag: [T, T2] });
    expect(tabSearch(`?kind=event&author=${A}&author=${B}`, "planner").toString()).toBe(
      `kind=event&author=${A}&author=${B}`,
    );
  });

  it("carries the todo view, ?subtasks=own, to both tabs (Past shows none, but the way back keeps it)", () => {
    expect(carried("?show=todos&subtasks=own&q=x", "planner")).toEqual({ show: "todos", subtasks: "own" });
    expect(carried("?show=todos&subtasks=own", "past")).toEqual({ subtasks: "own" });
    expect(carried("?subtasks=flat", "planner").subtasks).toBeUndefined();
  });

  it("carries who (?who=) to both tabs, everyone and an unknown one as none", () => {
    for (const tab of ["planner", "past"] as const) {
      expect(carried("?who=mine", tab).who).toBe("mine");
      expect(carried("?who=unassigned&q=x", tab).who).toBe("unassigned");
      for (const search of ["?who=everyone", "?who=nobody", ""])
        expect(carried(search, tab).who).toBeUndefined();
    }
  });
});

describe("empty states", () => {
  it("names what is on", () => {
    expect(emptyUpcomingText("all")).toBe("No upcoming events or todos.");
    expect(emptyUpcomingText("event")).toBe("No upcoming events.");
    expect(emptyUpcomingText("todos", "Alex Rivera")).toBe("No upcoming todos by Alex Rivera.");
    expect(emptyPastText()).toBe("No past events yet.");
    expect(emptyPastText("Alex Rivera")).toBe("No past events by Alex Rivera.");
  });

  it("names the search box's text", () => {
    expect(emptyUpcomingText("all", null, " eye ")).toBe("No upcoming events or todos matching “eye”.");
    expect(emptyUpcomingText("event", "Alex Rivera", "eye")).toBe(
      "No upcoming events by Alex Rivera matching “eye”.",
    );
    expect(emptyPastText(null, "eye")).toBe("No past events matching “eye”.");
    expect(emptyPastText("Alex Rivera", "eye")).toBe("No past events by Alex Rivera matching “eye”.");
  });
});

describe("onlyQueryChanged", () => {
  const url = (path: string) => new URL(path, "https://caretook.test");
  it("is true when only ?q= changed on the same path", () => {
    expect(onlyQueryChanged(url("/p?author=a"), url("/p?author=a&q=eye"))).toBe(true);
    expect(onlyQueryChanged(url("/p?q=ey"), url("/p?q=eye"))).toBe(true);
    expect(onlyQueryChanged(url("/p?q=eye"), url("/p?author=a&q=eye"))).toBe(false);
    expect(onlyQueryChanged(url("/p?q=eye"), url("/p/past?q=eye"))).toBe(false);
  });
});

describe("the Planner's filter options (tags)", () => {
  it("Upcoming has Show and Subtasks without tags, and Show, Tag, Subtasks with them", () => {
    expect(upcomingFilterSections("", "all", []).map((s) => s.id)).toEqual(["show", "subtasks"]);
    const sections = upcomingFilterSections(`?kind=event&tag=${T}`, "event", [URGENT]);
    expect(sections.map((s) => [s.id, s.current])).toEqual([
      ["show", "event"],
      ["tag", T],
      ["subtasks", "tree"],
    ]);
    expect(sections[1]!.options.map((o) => [o.label, o.search])).toEqual([
      ["Any", "?kind=event"],
      ["Urgent", `?kind=event&tag=${T}`],
    ]);
    // Show's choices keep the tag.
    expect(sections[0]!.options.find((o) => o.id === "todos")?.search).toBe(`?show=todos&tag=${T}`);
  });

  it("Upcoming's Subtasks section is the todo lists' one: its options keep the filters", () => {
    const search = `?show=todos&tag=${T}&subtasks=own`;
    const sections = upcomingFilterSections(search, "todos", [URGENT], "own");
    const view = sections.at(-1)!;
    expect(view).toMatchObject({ id: "subtasks", title: "Subtasks", current: "own" });
    expect(view.chipLabel).toBe("Subtasks on their own");
    expect(view.options.map((o) => [o.label, o.search])).toEqual([
      ["In their tree", `?show=todos&tag=${T}`],
      ["On their own", search],
    ]);
    // Show's choices keep the view.
    expect(sections[0]!.options.find((o) => o.id === "all")?.search).toBe(`?tag=${T}&subtasks=own`);
    // Without `view`, it's read from the search.
    expect(upcomingFilterSections("?subtasks=own", "all", []).at(-1)?.current).toBe("own");
  });

  it("Past carries the tags as one chip: its x drops every ?tag=, Undo puts them back, and none without one", () => {
    const [one] = pastTagChip([URGENT]);
    expect(one).toMatchObject({ id: "tag", label: "Urgent", name: "Urgent: clear this filter" });
    expect(one!.remove(`?author=${A}&tag=${T}`)).toBe(`?author=${A}`);
    expect(one!.restore(`?author=${A}`)).toBe(`?author=${A}&tag=${T}`);
    const [two] = pastTagChip([URGENT, { id: T2, name: "Knee" }]);
    expect(two!.label).toBe("Urgent and Knee");
    expect(two!.remove(`?tag=${T}&q=x&tag=${T2}`)).toBe("?q=x");
    expect(two!.restore("?q=x")).toBe(`?q=x&tag=${T}&tag=${T2}`);
    expect(pastTagChip([])).toEqual([]);
  });

  it("empty states name the tag", () => {
    expect(emptyUpcomingText("all", null, "", "Urgent")).toBe("No upcoming events or todos tagged “Urgent”.");
    expect(emptyPastText(null, "", "Urgent")).toBe("No past events tagged “Urgent”.");
  });
});

describe("the Assigned to filter", () => {
  it("has its section after Show only when given who, its options keeping the filters", () => {
    const search = `?kind=event&tag=${T}&who=mine`;
    expect(upcomingFilterSections(search, "event", [URGENT]).map((s) => s.id)).toEqual([
      "show",
      "tag",
      "subtasks",
    ]);
    const sections = upcomingFilterSections(search, "event", [URGENT], "tree", "mine");
    expect(sections.map((s) => [s.id, s.current])).toEqual([
      ["show", "event"],
      ["who", "mine"],
      ["tag", T],
      ["subtasks", "tree"],
    ]);
    expect(sections[1]!.options.map((o) => [o.id, o.search])).toEqual([
      ["everyone", `?kind=event&tag=${T}`],
      ["mine", search],
      ["unassigned", `?kind=event&tag=${T}&who=unassigned`],
    ]);
    // Show's choices keep who.
    expect(sections[0]!.options.find((o) => o.id === "all")?.search).toBe(`?tag=${T}&who=mine`);
  });

  describe("showsEntry", () => {
    const SAM = "u-sam";
    const ANA = "u-ana";
    const driver = (userId: string) => ({
      id: "l1",
      role: "driver",
      userId,
      name: null,
      claimed: true,
    });
    const shows = (links: ReturnType<typeof driver>[], needed: string[], canNeed = true) => {
      const read = readEntryPeople({
        entry: { kind: "event", createdBy: ANA, details: null },
        links,
        needs: needed.map((role) => ({ role })),
        memberIds: new Set([SAM, ANA]),
        canNeed,
      });
      return (["everyone", "mine", "unassigned"] as const).filter((who) => showsEntry(who, read, SAM));
    };

    it("a need I fill: everyone and mine", () => {
      expect(shows([driver(SAM)], ["driver"])).toEqual(["everyone", "mine"]);
    });
    it("a need someone else fills: everyone only", () => {
      expect(shows([driver(ANA)], ["driver"])).toEqual(["everyone"]);
    });
    it("an open need: everyone and unassigned", () => {
      expect(shows([], ["driver"])).toEqual(["everyone", "unassigned"]);
    });
    it("no need and nobody on it: everyone only", () => {
      expect(shows([], [])).toEqual(["everyone"]);
    });
    it("a cancelled event I'm on is mine, and its open role needs nobody", () => {
      expect(shows([driver(SAM)], ["going"], false)).toEqual(["everyone", "mine"]);
      expect(shows([], ["driver"], false)).toEqual(["everyone"]);
    });
  });

  describe("the empty text", () => {
    const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");

    it("says everyone's as before", () => {
      for (const show of ["all", "event", "todos"] as const)
        expect(emptyUpcomingText(show, "Alex Rivera", "eye", "Urgent", "everyone")).toBe(
          emptyUpcomingText(show, "Alex Rivera", "eye", "Urgent"),
        );
    });

    it("says whose, with all that is on", () => {
      expect(emptyUpcomingText("event", null, " ", null, "mine")).toBe(
        "No upcoming events are assigned to you.",
      );
      expect(emptyUpcomingText("all", "Alex Rivera", " eye ", "Urgent", "unassigned")).toBe(
        "No upcoming events or todos by Alex Rivera tagged “Urgent” matching “eye” need someone.",
      );
      expect(emptyUpcomingText("todos", null, "", "Urgent", "mine", SPANISH)).toBe(
        "No tienes tareas próximas asignadas con la etiqueta “Urgent”.",
      );
      expect(emptyUpcomingText("event", null, "eye", null, "unassigned", SPANISH)).toBe(
        "No hay eventos próximos que coincidan con “eye” y que necesiten a alguien.",
      );
    });

    const ON = [
      "plain",
      "author",
      "tag",
      "text",
      "authorTag",
      "authorText",
      "tagText",
      "authorTagText",
    ] as const;
    const cases = (["mine", "unassigned"] as const).flatMap((who) =>
      (["all", "event", "todos"] as const).flatMap((show) => ON.map((on) => ({ who, show, on }))),
    );
    it.each(cases)("picks $who.$show.$on, in both languages", ({ who, show, on }) => {
      const author = on.startsWith("author") ? "Alex Rivera" : null;
      const tag = /tag/i.test(on) ? "Urgent" : null;
      const text = /text/i.test(on) ? "eye" : "";
      const say = (words = ENGLISH) => emptyUpcomingText(show, author, text, tag, who, words);
      expect(say()).toBe(
        planner.text.emptyUpcoming[who][show][on]
          .replace("{{author}}", author ?? "")
          .replace("{{tag}}", tag ?? "")
          .replace("{{text}}", text),
      );
      for (const value of [author, tag, text]) if (value) expect(say(SPANISH)).toContain(value);
      expect(say(SPANISH)).not.toMatch(/{{|^No upcoming/);
    });
  });
});
