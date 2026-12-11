import { readEntryPeople } from "@caretook/data/domain";
import { ENGLISH, planner, wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import {
  emptyPastText,
  emptyUpcomingText,
  onlyQueryChanged,
  parsePastFilters,
  parseUpcomingFilters,
  pastTagChip,
  plannerEntryFilters,
  setShow,
  showsEntry,
  tabSearch,
  upcomingFilterSections,
} from "./upcomingFilters";

const A = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c00a1";
const B = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c00b2";
const T = "6f1c1d1e-0000-4000-8000-000000000001";
const U = "6f1c1d1e-0000-4000-8000-000000000002";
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
  it("reads every author and tag, lower-cased and once each; a one-value link as before; anything else dropped", () => {
    expect(parsePastFilters(`?kind=note&show=todos&author=${A}`)).toEqual({ authors: [A], tags: [] });
    expect(parsePastFilters(`?tag=${T}`)).toEqual({ authors: [], tags: [T] });
    expect(
      parsePastFilters(
        `?author=${B.toUpperCase()}&author=nobody&author=${A}&author=${B}&tag=${U}&tag=x&tag=${T}&q=hi`,
      ),
    ).toEqual({ authors: [B, A], tags: [U, T] });
    expect(parsePastFilters("")).toEqual({ authors: [], tags: [] });
  });
});

describe("plannerEntryFilters", () => {
  it("narrows by any of the authors and any of the group's own tags, the single fields left null", () => {
    const filters = plannerEntryFilters([A, B], [T, U], [T.toUpperCase()]);
    expect(filters).toMatchObject({ kind: null, author: null, tag: null });
    // A tag the group doesn't have is dropped; the group's own id is what's matched.
    expect(filters.narrow?.params).toEqual([A, B, T.toUpperCase()]);
    expect(filters.narrow?.sql).toContain("created_by IN (?, ?)");
    expect(filters.narrow?.sql).toContain("tag_id IN (?)");
    expect(plannerEntryFilters([], [U], [T]).narrow).toBeNull();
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

describe("tabSearch", () => {
  const to = (search: string, tab: "planner" | "past") => tabSearch(search, tab).toString();
  it("carries what Upcoming shows and the author to the Planner tab, and only the author to Past", () => {
    expect(to(`?kind=event&author=${A}&q=x`, "planner")).toBe(`kind=event&author=${A}`);
    expect(to(`?show=todos&author=${A}`, "planner")).toBe(`show=todos&author=${A}`);
    expect(to(`?kind=event&show=todos&author=${A}`, "past")).toBe(`author=${A}`);
    expect(to("?kind=vital", "planner")).toBe("");
    // The tag goes to both tabs.
    expect(to(`?tag=${T}`, "planner")).toBe(`tag=${T}`);
    expect(to(`?show=todos&tag=${T}`, "past")).toBe(`tag=${T}`);
  });

  it("carries every author and tag to both tabs, a bad one dropped", () => {
    for (const tab of ["planner", "past"] as const)
      expect(to(`?author=${A}&tag=${T}&author=${B}&author=x&tag=${U}`, tab)).toBe(
        `author=${A}&author=${B}&tag=${T}&tag=${U}`,
      );
  });

  it("carries the todo view, ?subtasks=own, to both tabs (Past shows none, but the way back keeps it)", () => {
    expect(to("?show=todos&subtasks=own&q=x", "planner")).toBe("show=todos&subtasks=own");
    expect(to("?show=todos&subtasks=own", "past")).toBe("subtasks=own");
    expect(to("?subtasks=flat", "planner")).toBe("");
  });

  it("carries who (?who=) to both tabs, everyone and an unknown one as none", () => {
    for (const tab of ["planner", "past"] as const) {
      expect(to("?who=mine", tab)).toBe("who=mine");
      expect(to("?who=unassigned&q=x", tab)).toBe("who=unassigned");
      for (const search of ["?who=everyone", "?who=nobody", ""]) expect(to(search, tab)).toBe("");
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

  it("Past carries its tags as one chip, and none without one; x drops every tag, Undo puts them back", () => {
    const [chip, ...rest] = pastTagChip([URGENT, { id: U, name: "Care home move" }]);
    expect(rest).toEqual([]);
    expect(chip).toMatchObject({
      id: "tag",
      label: "Urgent or Care home move",
      name: "Urgent or Care home move: clear this filter",
    });
    expect(chip!.remove(`?tag=${T}&author=${A}&tag=${U}`)).toBe(`?author=${A}`);
    expect(chip!.restore(`?author=${A}&q=x`)).toBe(`?author=${A}&q=x&tag=${T}&tag=${U}`);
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
