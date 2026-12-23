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
  pastEndText,
  parseUpcomingFilters,
  pastTagChip,
  plannerEntryFilters,
  setShow,
  showsEntry,
  tabSearch,
  upcomingEntryFilters,
  upcomingSheetSections,
  upcomingSheetSpecs,
  upcomingSheetState,
  pastShowOnly,
  upcomingShowOnly,
  UPCOMING_SHOWS,
  type UpcomingShow,
} from "./upcomingFilters";

const A = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c00a1";
const B = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c00b2";
const T = "6f1c1d1e-0000-4000-8000-000000000001";
const U = "6f1c1d1e-0000-4000-8000-000000000002";
const URGENT = { id: T, name: "Urgent" };

describe("parseUpcomingFilters", () => {
  const NONE = { show: "all", authors: [], tags: [], view: "tree", who: "everyone" };

  it("reads one-value links as before: events only, todos only, the author, the tag, the view", () => {
    expect(parseUpcomingFilters(`?kind=event&author=${A}`)).toEqual({ ...NONE, show: "event", authors: [A] });
    expect(parseUpcomingFilters(`?show=todos&author=${A}`)).toEqual({ ...NONE, show: "todos", authors: [A] });
    expect(parseUpcomingFilters("")).toEqual(NONE);
    expect(parseUpcomingFilters(`?tag=${T}`).tags).toEqual([T]);
    expect(parseUpcomingFilters("?show=todos&subtasks=own")).toMatchObject({ show: "todos", view: "own" });
  });

  it("reads every author and tag, lower-cased and once each, a bad one dropped", () => {
    expect(
      parseUpcomingFilters(`?author=${A}&tag=${U}&author=${B.toUpperCase()}&author=x&tag=${T}&tag=${U}`),
    ).toMatchObject({ authors: [A, B], tags: [U, T] });
  });

  it("reads a kind Upcoming doesn't list as all", () => {
    for (const search of ["?kind=vital", "?kind=note", "?kind=nonsense", "?show=nonsense"])
      expect(parseUpcomingFilters(search).show).toBe("all");
    expect(parseUpcomingFilters(`?kind=vital&author=${A}`).authors).toEqual([A]);
  });

  it("reads who it's assigned to (?who=), an unknown one as everyone", () => {
    expect(parseUpcomingFilters("?who=mine").who).toBe("mine");
    expect(parseUpcomingFilters("?who=unassigned").who).toBe("unassigned");
    for (const search of ["", "?who=", "?who=everyone", "?who=nobody"])
      expect(parseUpcomingFilters(search).who).toBe("everyone");
  });

  it("lets todos only win over events when both are written, in either order", () => {
    expect(parseUpcomingFilters("?kind=event&show=todos").show).toBe("todos");
    expect(parseUpcomingFilters("?show=todos&kind=event").show).toBe("todos");
  });
});

describe("upcomingEntryFilters", () => {
  it("asks the entry queries for events only under Events, and narrows by the authors alone", () => {
    expect(upcomingEntryFilters({ show: "event", authors: [] }).kind).toBe("event");
    for (const show of ["all", "todos"] as const)
      expect(upcomingEntryFilters({ show, authors: [] }).kind).toBeNull();
    const filters = upcomingEntryFilters(parseUpcomingFilters(`?author=${A}&author=${B}&tag=${T}`));
    expect(filters).toMatchObject({ author: null, tag: null });
    expect(filters.narrow?.params).toEqual([A, B]);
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
  const to = (search: string, _tab?: "planner" | "past") => tabSearch(search).toString();
  it("carries what it shows and the author, never the text; Todos wins over Events", () => {
    expect(to(`?kind=event&author=${A}&q=x`)).toBe(`kind=event&author=${A}`);
    expect(to(`?show=todos&author=${A}`)).toBe(`show=todos&author=${A}`);
    expect(to(`?kind=event&show=todos&author=${A}`)).toBe(`show=todos&author=${A}`);
    expect(to("?kind=vital")).toBe("");
    expect(to(`?show=todos&tag=${T}`)).toBe(`show=todos&tag=${T}`);
  });

  it("carries every author and tag to both tabs, a bad one dropped", () => {
    for (const tab of ["planner", "past"] as const)
      expect(to(`?author=${A}&tag=${T}&author=${B}&author=x&tag=${U}`, tab)).toBe(
        `author=${A}&author=${B}&tag=${T}&tag=${U}`,
      );
  });

  it("carries the todo view, ?subtasks=own, to both tabs (Past shows none, but the way back keeps it)", () => {
    expect(to("?show=todos&subtasks=own&q=x", "planner")).toBe("show=todos&subtasks=own");
    expect(to("?show=todos&subtasks=own", "past")).toBe("show=todos&subtasks=own");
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
    expect(emptyPastText()).toBe("No past events or done todos yet.");
    expect(emptyPastText("Alex Rivera", "", null, "event")).toBe("No past events by Alex Rivera.");
  });

  it("names the search box's text", () => {
    expect(emptyUpcomingText("all", null, " eye ")).toBe("No upcoming events or todos matching “eye”.");
    expect(emptyUpcomingText("event", "Alex Rivera", "eye")).toBe(
      "No upcoming events by Alex Rivera matching “eye”.",
    );
    expect(emptyPastText(null, "eye")).toBe("No past events or done todos matching “eye”.");
    expect(emptyPastText("Alex Rivera", "eye", null, "event")).toBe(
      "No past events by Alex Rivera matching “eye”.",
    );
  });
});

describe("Past's words follow Show", () => {
  // B-2588: under All, Past lists done todos too, so its end line and empty
  // states can't be the events-only ones (in either language).
  it("the end line and empty state name todos unless Show is Events", () => {
    for (const words of [ENGLISH, wordsOf(serverText("es", { throwOnMissing: true }), "es")]) {
      const end = (show: UpcomingShow) => pastEndText(show, words);
      const empty = (show: UpcomingShow) => emptyPastText("Alex Rivera", "eye", "Urgent", show, words);
      expect(new Set(UPCOMING_SHOWS.map(end)).size).toBe(3);
      expect(new Set(UPCOMING_SHOWS.map(empty)).size).toBe(3);
      expect(pastEndText(undefined, words)).toBe(end("all"));
    }
    expect(pastEndText("all")).toBe("That's the first event or done todo");
    expect(pastEndText("event")).toBe("That's the first event");
    expect(emptyPastText(null, "", null, "todos")).toBe("No done todos yet.");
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

describe("Upcoming's filter sheet", () => {
  const TAGS = [URGENT, { id: U, name: "Care home move" }];

  it("has Show, Assigned to, then Tag only when the group has tags, then Subtasks; Show has no All", () => {
    expect(upcomingSheetSections([]).map((s) => s.id)).toEqual(["show", "who", "subtasks"]);
    const sections = upcomingSheetSections(TAGS);
    expect(sections.map((s) => [s.id, s.pick])).toEqual([
      ["show", "one"],
      ["who", "one"],
      ["tag", "any"],
      ["subtasks", "one"],
    ]);
    expect(sections[0]?.options.map((o) => [o.id, o.label])).toEqual([
      ["event", "Events"],
      ["todos", "Todos"],
    ]);
  });

  it("its state is what the URL reads, the group's tags only", () => {
    const search = `?show=todos&who=mine&tag=${T}&tag=${A}&subtasks=own`;
    const filters = parseUpcomingFilters(search);
    expect(upcomingSheetState(filters, [URGENT])).toEqual({
      chosen: { show: ["todos"], who: ["mine"], tag: [T], subtasks: ["own"] },
    });
    // The bar's own reading of the URL agrees.
    expect(readListChoices(search, upcomingSheetSpecs(TAGS))).toEqual(upcomingSheetState(filters, [URGENT]));
    expect(upcomingSheetState(parseUpcomingFilters(""), [])).toEqual({ chosen: {} });
  });

  it("writes Show to ?kind=event or ?show=todos, dropping the other, and keeps the author, the text and the rest", () => {
    const specs = upcomingSheetSpecs(TAGS);
    const write = (search: string, chosen: Record<string, string[]>) =>
      writeListChoices(search, specs, { chosen });
    expect(write(`?author=${A}&q=eye`, { show: ["event"] })).toBe(`?author=${A}&q=eye&kind=event`);
    expect(write(`?kind=event&author=${A}`, { show: ["todos"] })).toBe(`?author=${A}&show=todos`);
    expect(write(`?show=todos&author=${A}&tag=${T}`, { tag: [T, U] })).toBe(`?author=${A}&tag=${T}&tag=${U}`);
    // An unknown kind drops on any change.
    expect(write("?kind=vital", {})).toBe("");
  });
});

describe("Upcoming's row links", () => {
  it("an avatar shows that one person, in place of any others, the tags kept; where you are when it already does", () => {
    expect(upcomingShowOnly.author(`?author=${A}&author=${B}&tag=${T}&tag=${U}`, B.toUpperCase())).toBe(
      `?author=${B}&tag=${T}&tag=${U}`,
    );
    expect(upcomingShowOnly.author(`?tag=${T}&tag=${U}`, A)).toBe(`?tag=${T}&tag=${U}&author=${A}`);
    expect(upcomingShowOnly.author(`?author=${A}&q=x`, A)).toBe(`?author=${A}&q=x`);
  });

  it("the kind icon shows events only, every author and tag kept", () => {
    expect(upcomingShowOnly.kind(`?author=${A}&author=${B}&tag=${T}&tag=${U}`, "event")).toBe(
      `?kind=event&author=${A}&author=${B}&tag=${T}&tag=${U}`,
    );
    expect(upcomingShowOnly.kind(`?tag=${T}&kind=event`, "event")).toBe(`?tag=${T}&kind=event`);
  });
});

describe("Past's row links", () => {
  it("an avatar shows that one person in place of any others, every tag kept", () => {
    expect(pastShowOnly.author(`?author=${A}&author=${B}&tag=${T}&tag=${U}`, B)).toBe(
      `?author=${B}&tag=${T}&tag=${U}`,
    );
  });

  it("the kind icon shows events only (Past lists todos too), every tag kept", () => {
    expect(pastShowOnly.kind(`?tag=${T}&tag=${U}`, "event")).toBe(`?kind=event&tag=${T}&tag=${U}`);
  });
});

describe("the Planner's tags", () => {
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
    expect(emptyPastText(null, "", "Urgent")).toBe("No past events or done todos tagged “Urgent”.");
  });
});

describe("the Assigned to filter", () => {
  describe("showsEntry", () => {
    const SAM = "u-sam";
    const ANA = "u-ana";
    const driver = (userId: string) => ({
      id: "l1",
      role: "driver",
      userId,
      name: null,
      contactId: null,
      contact: null,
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
