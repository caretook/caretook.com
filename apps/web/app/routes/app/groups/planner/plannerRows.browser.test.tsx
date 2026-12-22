import { rgba } from "@caretook/ui/test";
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { Link, useNavigate } from "react-router";
import {
  todo,
  entryMember,
  entryNeed,
  fx,
  groupRole,
  TEST_USER,
  series,
  TEST_TIME_ZONE,
} from "../../../../../test/fixtures";
import { fixClock, found, waitUntil } from "../../../../../test/found";
import {
  NOW,
  openPlanner,
  PLANNER_ROUTES,
  PAST_URL,
  PLANNER_URL,
  TODOS_URL,
  CARDIOLOGY,
  entryUrl,
  itemEl,
  laTime,
  SAM,
  THERAPY,
  listed,
  PAST_NOTE,
  BLOOD_DRAW,
  HEARING,
} from "./plannerWorld";
import { entryMemberId } from "@caretook/data/schema";
import type { EntryMemberRole } from "@caretook/data/schema";
import type { Device } from "../../../../../test/device";
import { customRole, localDate } from "@caretook/data/domain";
import { entryMembers as words, planner } from "@caretook/data/i18n";
import { recordReads, PREVIEWS_SQL } from "../../../../../test/reads";
import { textOf } from "~/lib/i18n/text";
import { clearRecentActions } from "../../../../lib/app-shell/recentActions";
import { applyLanguage } from "~/lib/i18n/language";

describe("planner add todo", () => {
  // The Planner's Add > Todo from Upcoming or Past (B-689): a save always lands
  // on the Todos tab, showing the new todo; Cancel and Escape go back to the
  // tab it was opened from. Other openers of the sheet (a todo's page here)
  // still come back where they were after a save.

  const addButton = () => page.getByRole("button", { name: "Add", exact: true });
  const sheet = () => page.getByRole("dialog", { name: "Add a todo" });
  const tabLink = (label: string) =>
    [
      ...document.querySelectorAll<HTMLAnchorElement>(
        'main nav[aria-label="Upcoming, past, todos or tags"] a',
      ),
    ].find((a) => a.textContent?.trim() === label);
  const tabCurrent = (label: string) => tabLink(label)?.getAttribute("aria-current");
  const undatedTitles = () =>
    [...document.querySelectorAll('[data-todo-section="undated"] [data-todo-title]')].map((el) =>
      el.textContent?.trim(),
    );

  const openAddTodo = async () => {
    await userEvent.click(addButton());
    await userEvent.click(page.getByRole("menuitem", { name: "Todo" }));
    await expect.element(sheet()).toBeInTheDocument();
  };

  beforeEach(() => fixClock(NOW));
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("Add > Todo from the Planner", () => {
    test("from Upcoming, a save lands on Todos with the new todo; from Upcoming, Cancel goes back to Upcoming; from Past, Escape goes back to Past", async () => {
      const device = await openPlanner({ role: "caretaker", url: PLANNER_URL });
      await openAddTodo();
      await userEvent.click(sheet().getByRole("button", { name: "Cancel" }));
      await expect.poll(() => device.location()).toBe(PLANNER_URL);
      await expect.poll(() => tabCurrent("Upcoming")).toBe("page");
      expect(document.querySelector('[role="dialog"]')).toBeNull();

      await userEvent.click(await found(() => tabLink("Past")));
      await expect.poll(() => device.location()).toBe(PAST_URL);
      await openAddTodo();
      await userEvent.keyboard("{Escape}");
      await expect.poll(() => device.location()).toBe(PAST_URL);
      await expect.poll(() => tabCurrent("Past")).toBe("page");
      expect(document.querySelector('[role="dialog"]')).toBeNull();

      await userEvent.click(await found(() => tabLink("Upcoming")));
      await expect.poll(() => device.location()).toBe(PLANNER_URL);
      await expect.poll(() => tabCurrent("Upcoming")).toBe("page");
      await openAddTodo();
      await userEvent.fill(sheet().getByRole("textbox", { name: "Todo" }), "Order the Upcoming refill");
      await userEvent.click(sheet().getByRole("button", { name: "Add todo" }));
      await expect.poll(() => device.location()).toBe(TODOS_URL);
      await expect.poll(undatedTitles).toContain("Order the Upcoming refill");
      expect(tabCurrent("Todos")).toBe("page");
      expect(document.querySelector('[role="dialog"]')).toBeNull();
    });

    test("a todo's page Edit still comes back to the page after a save", async () => {
      const t = todo({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d41", title: "Refill the pill box" });
      const pageUrl = `${TODOS_URL}/${t.id}`;
      const device = await openPlanner({ role: "caretaker", url: pageUrl, extra: [t] });
      // Edit lives in the header's ⋯ (B-1022).
      await userEvent.click(page.getByRole("button", { name: "Actions for Refill the pill box" }));
      await userEvent.click(page.getByRole("menuitem", { name: "Edit" }));
      const edit = page.getByRole("dialog", { name: "Edit todo" });
      await expect.element(edit).toBeInTheDocument();
      await userEvent.fill(edit.getByRole("textbox", { name: "Todo" }), "Refill the weekly pill box");
      await userEvent.click(edit.getByRole("button", { name: "Save" }));
      await expect.poll(() => device.location()).toBe(pageUrl);
      await expect
        .element(page.getByRole("heading", { name: "Refill the weekly pill box", level: 1 }))
        .toBeInTheDocument();
    });
  });
});

test("Call and Directions: outlined and 44px tall for an easy role, neither for a caretaker", async () => {
  fixClock(NOW);
  onTestFinished(() => void vi.useRealTimers());
  const looks = async () => {
    await waitUntil(() => itemEl(CARDIOLOGY.id)?.querySelectorAll("[data-action]").length === 2, "both");
    return [...itemEl(CARDIOLOGY.id)!.querySelectorAll<HTMLElement>("[data-action]")].map((el) => ({
      kind: el.dataset.action,
      edge: rgba(getComputedStyle(el).borderTopColor)[3] > 0,
      tall: el.getBoundingClientRect().height >= 44,
    }));
  };
  const easy = await openPlanner({ role: "easy_viewer" });
  expect(await looks()).toEqual([
    { kind: "call", edge: true, tall: true },
    { kind: "map", edge: true, tall: true },
  ]);
  await easy.screen.unmount();
  await openPlanner({ role: "caretaker" });
  expect(await looks()).toEqual([
    { kind: "call", edge: false, tall: false },
    { kind: "map", edge: false, tall: false },
  ]);
});

describe("planner custom role", () => {
  // A group's own role on the Planner's rows: the people in it and its open
  // need by its name, one read of the group's roles for the whole list, and a
  // viewer taking it. The device is offline throughout.
  // Every name is made up.

  const INTERPRETER = groupRole("Interpreter");
  const ROLE = customRole(INTERPRETER.row.id);
  // Built-ins alone are typed on a fixture's row.
  const AS_ROW = ROLE as string as EntryMemberRole;

  const { claim } = words.text;
  const fill = (text: string, values: Record<string, string | number>) =>
    text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => String(values[key] ?? ""));
  const NAMED = { role: "Interpreter" };

  const NEEDED = entryNeed(CARDIOLOGY.id, AS_ROW);
  const SAMS = entryMember(THERAPY.id, AS_ROW, { userId: SAM.id });
  const MINE = entryMemberId(CARDIOLOGY.id, ROLE, TEST_USER.id);

  const REGION = (id: string = CARDIOLOGY.id) => itemEl(id)?.querySelector("[data-entry-people]") ?? null;
  const OPEN = (id?: string) => REGION(id)?.querySelector<HTMLElement>(`[data-open-need="${ROLE}"]`) ?? null;
  const CLAIM = (id?: string) => OPEN(id)?.querySelector<HTMLElement>("[data-claim]") ?? null;
  const toastOf = (text: string) => page.getByRole("alertdialog", { name: fill(text, NAMED) });
  const undo = (text: string) => userEvent.click(toastOf(text).getByRole("button", { name: "Undo" }));
  const rowsOn = (device: Device) =>
    device.query<{ id: string; claimed: number }>(
      "SELECT id, claimed FROM timeline_entry_member WHERE entry_id = ? ORDER BY id",
      [CARDIOLOGY.id],
    );

  beforeEach(() => fixClock(NOW));
  afterEach(() => vi.useRealTimers());

  test("a person in it shows; its open need reads its name; a viewer takes it on the card, with Undo", async () => {
    const device = await openPlanner({ role: "viewer", extra: [INTERPRETER, NEEDED, SAMS] });
    const button = await found(CLAIM);
    expect(button.textContent).toBe(fill(claim.one, NAMED));
    const held = await found(() => REGION(THERAPY.id)?.querySelector("[data-people-stack=roles]"));
    expect(held.querySelector("[role=group]")?.getAttribute("aria-label")).toBe("Sam Okafor");
    // The roles show their holders only, no count.
    expect(held.querySelector("[data-people-count]")).toBeNull();

    await userEvent.click(button);
    await waitUntil(() => !OPEN(), "the open need taken");
    expect(await rowsOn(device)).toEqual([{ id: MINE, claimed: 1 }]);
    await undo(claim.claimed);
    await found(CLAIM);
    expect(await rowsOn(device)).toEqual([]);
    expect(device.location()).toBe(PLANNER_URL);
  });

  test("many rows: one read of the group's roles", async () => {
    const count = 20;
    const visits = Array.from({ length: count }, (_, i) =>
      fx.event({ title: `Visit ${i}`, occurredAt: laTime(4 + i, 9) }),
    );
    const reads = recordReads("FROM group_role ");
    await openPlanner({
      role: "viewer",
      extra: [INTERPRETER, ...visits.flatMap((visit) => [visit, entryNeed(visit.id, AS_ROW)])],
    });
    await waitUntil(
      () => document.querySelectorAll(`[data-open-need="${ROLE}"] [data-claim]`).length === count,
      "every row's claim",
    );
    // The loader's read and the live answers are all of one statement.
    expect(new Set(reads.map(({ sql, params }) => JSON.stringify([sql, params]))).size).toBe(1);
    expect(reads.every(({ ids }) => ids.length === 1 && ids[0] === INTERPRETER.row.id)).toBe(true);
  });
});

describe("planner documents", () => {
  // Upcoming and Past read only their own entries' documents (B-313): never
  // the group's notes, nor the other tab's events. Their text still matches
  // the search box.

  const SOON = fx.event({
    title: "Audiology visit",
    occurredAt: laTime(1, 15),
    text: "Bring the old hearing aids.",
  });
  const GONE_BY = fx.event({
    title: "Vision check",
    occurredAt: laTime(-2, 11),
    text: "New lenses ordered.",
  });
  const PAST_NOTE_2 = fx.note({ occurredAt: laTime(-1, 12), text: "Asked about the garden." });
  const extra = [SOON, GONE_BY, PAST_NOTE_2];

  const search = async (text: string) => {
    await userEvent.clear(page.getByRole("searchbox"));
    await userEvent.type(page.getByRole("searchbox"), text);
  };

  beforeEach(() => fixClock(NOW));
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("the Planner's note previews", () => {
    test("Upcoming: only its events' documents; their text is still searched", async () => {
      const reads = recordReads(PREVIEWS_SQL);
      await openPlanner({ extra });
      await waitUntil(() => listed().some((r) => r.id === SOON.id), "the Planner");
      expect(reads.length).toBeGreaterThanOrEqual(2);
      for (const read of reads) {
        expect(read.ids).toContain(SOON.id);
        for (const id of [GONE_BY.id, PAST_NOTE_2.id, PAST_NOTE.id]) expect(read.ids).not.toContain(id);
      }

      await search("hearing aids");
      await waitUntil(() => listed().length === 1 && listed()[0]!.id === SOON.id, "the match by its text");
    });

    test("Past: only past events' documents; their text is still searched", async () => {
      const reads = recordReads(PREVIEWS_SQL);
      await openPlanner({ url: PAST_URL, extra });
      await waitUntil(() => listed().some((r) => r.id === GONE_BY.id), "the Past tab");
      expect(reads.length).toBeGreaterThanOrEqual(2);
      for (const read of reads) {
        expect(read.ids).toContain(GONE_BY.id);
        for (const id of [SOON.id, PAST_NOTE_2.id, PAST_NOTE.id]) expect(read.ids).not.toContain(id);
      }

      await search("lenses");
      await waitUntil(() => listed().length === 1 && listed()[0]!.id === GONE_BY.id, "the match by its text");
    });
  });
});

describe("planner past todos", () => {
  // The Past tab's todos: done todo trees among the past events, each on the
  // day it was completed, newest first, and Upcoming's Show (Events, Todos) in
  // its filter sheet. Which trees and which day are lib/todos/plannerTodos.ts's
  // unit tests; this is what's on the screen.

  /** Done yesterday at 9 AM, after the 8 AM blood draw; due the week before. */
  const PICKED_UP = todo({
    title: "Pick up the walker",
    dueOn: "2026-11-10",
    doneAt: laTime(-1, 9),
    doneBy: TEST_USER.id,
  });
  /** Done two days ago: a day with no event. */
  const FAXED = todo({ title: "Fax the form", doneAt: laTime(-2, 12), doneBy: TEST_USER.id });
  /** Open and overdue: Upcoming's, never Past's. */
  const LATE = todo({ title: "Call the pharmacy", dueOn: "2026-11-12" });
  const EXTRA = [PICKED_UP, FAXED, LATE];

  /** The first `n` listed items, events by id and todo trees as `todo:<id>`, with their day. */
  const items = (n: number) =>
    [...document.querySelectorAll<HTMLElement>("main [data-upcoming-list] [data-day]")]
      .flatMap((day) =>
        [...day.querySelectorAll<HTMLElement>("[data-upcoming-item], [data-planner-tree]")].map((el) => [
          day.dataset.day,
          el.dataset.upcomingItem ??
            `todo:${el.querySelector<HTMLElement>("[data-planner-todo]")?.dataset.plannerTodo}`,
        ]),
      )
      .slice(0, n);
  const todoRows = () => document.querySelectorAll("main [data-planner-todo]").length;
  const eventRows = () => document.querySelectorAll("main [data-upcoming-item]").length;
  const filterButton = () => page.getByRole("button", { name: /^Filter(, \d+ on)?$/ });
  const sheet = () => page.getByRole("dialog", { name: "Filter past events and todos" });
  const TABS = 'main nav[aria-label="Upcoming, past, todos or tags"]';
  const tab = (label: string) =>
    [...document.querySelectorAll<HTMLAnchorElement>(`${TABS} a`)].find(
      (a) => a.textContent?.trim() === label,
    )!;
  /** A name that says "events" names the todos too. */
  const notEventsOnly = (name: string | null | undefined) =>
    !/events/i.test(name ?? "") || /todos/i.test(name ?? "");

  beforeEach(() => fixClock(NOW));

  describe("todos on the Past tab", () => {
    test("a done todo shows on the day it was done among the past events, newest first; an open one doesn't; the list's heading and the filter sheet's name don't say events only; the sheet's Show: Todos hides the events, Events hides the todos", async () => {
      const device = await openPlanner({ url: PAST_URL, extra: EXTRA });
      await expect
        .poll(() => items(4))
        .toEqual([
          ["2026-11-17", `todo:${PICKED_UP.id}`],
          ["2026-11-17", BLOOD_DRAW.id],
          ["2026-11-16", `todo:${FAXED.id}`],
          ["2026-11-15", HEARING.id],
        ]);
      expect(document.querySelector(`[data-planner-todo="${LATE.id}"]`)).toBeNull();

      await expect.poll(todoRows).toBe(2);
      const heading = textOf(planner)("list.past");
      const sheetName = textOf(planner)("filters.past");
      expect([notEventsOnly(heading), notEventsOnly(sheetName)]).toEqual([true, true]);
      await expect.element(page.getByRole("region", { name: heading, exact: true })).toBeInTheDocument();
      await userEvent.click(filterButton());
      await expect.element(page.getByRole("dialog", { name: sheetName })).toBeVisible();
      await userEvent.keyboard("{Escape}");
      await expect.element(sheet()).not.toBeInTheDocument();

      await expect.poll(todoRows).toBe(2);
      expect(eventRows()).toBeGreaterThan(0);

      const choose = async (option: string) => {
        await userEvent.click(filterButton());
        await expect.element(sheet()).toBeVisible();
        await userEvent.click(sheet().getByRole("button", { name: option, exact: true }));
        await userEvent.keyboard("{Escape}");
        await expect.element(sheet()).not.toBeInTheDocument();
      };
      await choose("Todos");
      await expect.poll(() => device.location()).toBe(`${PAST_URL}?show=todos`);
      await expect.poll(eventRows).toBe(0);
      expect(todoRows()).toBe(2);

      await choose("Events");
      await expect.poll(() => device.location()).toBe(`${PAST_URL}?kind=event`);
      await expect.poll(todoRows).toBe(0);
      expect(eventRows()).toBeGreaterThan(0);
    });

    test("Show: Todos on Upcoming stays Todos on Past, and back", async () => {
      const device = await openPlanner({ url: `${PLANNER_URL}?show=todos`, extra: EXTRA });
      await expect.poll(() => tab("Past")?.getAttribute("href")).toBe(`${PAST_URL}?show=todos`);
      await userEvent.click(tab("Past"));
      await expect.poll(() => device.location()).toBe(`${PAST_URL}?show=todos`);
      await expect.poll(todoRows).toBe(2);
      expect(eventRows()).toBe(0);

      await userEvent.click(tab("Upcoming"));
      await expect.poll(() => device.location()).toBe(`${PLANNER_URL}?show=todos`);
      await expect.poll(() => tab("Upcoming").getAttribute("aria-current")).toBe("page");
      await expect.poll(todoRows).toBeGreaterThan(0);
      expect(eventRows()).toBe(0);
    });
  });
});

describe("planner spanish", () => {
  // The Planner in Spanish: a day heading, a repeating visit's mark, the todo tick's undo message, the
  // empty lists under a filter, and the Past tab's end.

  const DIALYSIS = series({ startsOn: "2026-11-16", title: "Dialysis" });
  const VISIT = fx.event({
    title: "Dialysis",
    occurredAt: laTime(1, 6),
    endsAt: laTime(1, 10),
    seriesId: DIALYSIS.id,
    seriesDay: "2026-11-19",
    text: "",
  });
  const MINE = todo({
    title: "Pick up the walker",
    dueOn: localDate(NOW, TEST_TIME_ZONE),
    assigneeId: TEST_USER.id,
  });

  const MAIN = () => document.querySelector("main")?.textContent ?? "";

  beforeEach(async () => {
    fixClock(NOW);
    await applyLanguage("es");
  });
  afterEach(() => {
    vi.useRealTimers();
    clearRecentActions();
  });

  test("a day heading, a repeat mark and the tick's undo message are Spanish; an empty Upcoming under a search names it in Spanish", async () => {
    await openPlanner({ extra: [DIALYSIS, VISIT, MINE] });
    const headings = () => [...document.querySelectorAll("[data-day] h3")].map((h) => h.textContent);
    await expect.poll(headings).toContain("Hoy");
    expect(headings()).toContain("Mañana");
    expect(document.querySelector("[data-repeat-mark]")?.textContent).toBe("Se repite");
    expect(document.querySelector("nav[aria-label]")?.textContent).toContain("Próximos");

    await userEvent.click(page.getByRole("checkbox", { name: /Pick up the walker/ }));
    const toast = page.getByRole("alertdialog", { name: "Hecha: Pick up the walker" });
    await expect.element(toast).toBeInTheDocument();
    await expect.element(toast.getByRole("button", { name: "Deshacer" })).toBeInTheDocument();

    await userEvent.fill(page.getByRole("searchbox"), "zzz");
    await expect.poll(MAIN).toContain("No hay eventos ni tareas próximos que coincidan con “zzz”.");
  });

  test("an empty Past under a search names it in Spanish", async () => {
    await openPlanner({ url: `${PAST_URL}?q=zzz` });
    await expect.poll(MAIN).toContain("No hay eventos pasados ni tareas hechas que coincidan con “zzz”.");
  });
});

describe("a long Upcoming opened by a tap", () => {
  /** In the entry page's place: a way to the Planner, and a step back in history. */
  function Entry() {
    const navigate = useNavigate();
    return (
      <main>
        <Link to={PLANNER_URL}>Open the Planner</Link>
        <button type="button" onClick={() => void navigate(-1)}>
          Go back
        </button>
      </main>
    );
  }
  const items = () => [...document.querySelectorAll("main [data-upcoming-item]")];
  /** Each count of rows the list has had, and where its first row was then. */
  const watch = () => {
    const seen: { count: number; top: number }[] = [];
    const observer = new MutationObserver(() => {
      const rows = items();
      if (rows.length && rows.length !== seen.at(-1)?.count)
        seen.push({ count: rows.length, top: rows[0]!.getBoundingClientRect().top });
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return { seen, stop: () => observer.disconnect() };
  };

  beforeEach(() => fixClock(NOW));
  afterEach(() => vi.useRealTimers());

  test("shows a screenful first, then the rest below it, nothing moving; Back has every row at once", async () => {
    const visits = Array.from({ length: 40 }, (_, i) =>
      fx.event({ title: `Visit ${i}`, occurredAt: laTime(7 + i, 9) }),
    );
    await openPlanner({
      route: PLANNER_ROUTES.map((route) =>
        route.path.endsWith("/entries/:entryId") ? { ...route, module: { default: Entry } } : route,
      ),
      url: entryUrl(CARDIOLOGY.id),
      extra: visits,
    });
    const opening = watch();
    await userEvent.click(page.getByRole("link", { name: "Open the Planner" }));
    await waitUntil(() => items().length > visits.length, "every row");
    opening.stop();
    const [first, ...rest] = opening.seen;
    expect(rest.length).toBeGreaterThan(0);
    for (const { count, top } of rest) {
      expect(count).toBeGreaterThan(first?.count ?? Infinity);
      expect(top).toBe(first?.top);
    }

    const all = items().length;
    await userEvent.click(
      await found(() =>
        document.querySelector(
          "main [data-upcoming-item] a[data-entry-open], main [data-upcoming-item] a[href*='/entries/']",
        ),
      ),
    );
    const back = page.getByRole("button", { name: "Go back" });
    await expect.element(back).toBeVisible();
    const returning = watch();
    await userEvent.click(back);
    await waitUntil(() => items().length > 0, "the Planner again");
    returning.stop();
    expect(returning.seen.map(({ count }) => count)).toEqual([all]);
  });
});
