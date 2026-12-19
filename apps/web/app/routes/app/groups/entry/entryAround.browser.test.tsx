import { useContext, useLayoutEffect } from "react";
import type { ContextType } from "react";
import {
  createBrowserRouter,
  RouterContextProvider,
  RouterProvider,
  UNSAFE_DataRouterContext,
  UNSAFE_FrameworkContext,
} from "react-router";
import type { RouteObject } from "react-router";
import { renderWithDevice } from "../../../../../test/device";
import type { DeviceRoute } from "../../../../../test/device";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { found, waitUntil, TEST_NOW } from "../../../../../test/found";
import * as timeline from "../timeline/route";
import { rowWith, TIMELINE_URL, world } from "../timeline/timelineWorld";
import * as entryRoute from "./route";
import { fx, TEST_GROUP, TEST_USER, hoursAgo } from "../../../../../test/fixtures";
import { FUTURE_DATE_MESSAGE } from "@caretook/data/domain";
import { entryPage, entrySections, events } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";

describe("entry back to timeline", () => {
  // The entry page's Back, on an entry opened from a filtered, scrolled
  // timeline, in a router on the browser's own history (the step back reads
  // its index): it steps back to that timeline, its filters kept, never
  // pushing a fresh one.

  const FILTERED = `${TIMELINE_URL}?kind=note`;

  let dataRouter: ContextType<typeof UNSAFE_DataRouterContext> = null;
  let framework: ContextType<typeof UNSAFE_FrameworkContext>;
  /** Keeps the device's routes and framework context, to run them again in a browser router. */
  function Contexts() {
    const ofRouter = useContext(UNSAFE_DataRouterContext);
    const ofFramework = useContext(UNSAFE_FrameworkContext);
    useLayoutEffect(() => {
      dataRouter = ofRouter;
      framework = ofFramework;
    }, [ofRouter, ofFramework]);
    return null;
  }
  const Timeline = timeline.default;
  function TimelineKeepingContexts(props: Parameters<typeof Timeline>[0]) {
    return (
      <>
        <Contexts />
        <Timeline {...props} />
      </>
    );
  }
  const ROUTES: DeviceRoute[] = [
    { path: "/app/groups/:groupId/timeline", module: { ...timeline, default: TimelineKeepingContexts } },
    { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute },
  ];

  const here = () => `${window.location.pathname}${window.location.search}`;
  const historyIdx = () => (window.history.state as { idx?: number } | null)?.idx;

  describe("the entry page's Back to the timeline it came from", () => {
    const start = { state: null as unknown, url: "" };
    let router: ReturnType<typeof createBrowserRouter> | null = null;
    beforeEach(() => {
      start.state = window.history.state as unknown;
      start.url = window.location.href;
    });
    afterEach(() => {
      router?.dispose();
      router = null;
      window.history.replaceState(start.state, "", start.url);
    });

    test("steps back to the filtered timeline instead of pushing a fresh one", async () => {
      const device = await renderWithDevice({ route: ROUTES, url: FILTERED, height: 500, fixtures: world() });
      const routes = dataRouter!.router.routes as RouteObject[];
      const context = framework;
      await device.screen.unmount();
      window.history.replaceState(null, "", FILTERED);
      router = createBrowserRouter(routes, { getContext: () => new RouterContextProvider() });
      await render(
        <UNSAFE_FrameworkContext.Provider value={context}>
          <RouterProvider router={router} />
        </UNSAFE_FrameworkContext.Provider>,
      );
      const row = await found(() => rowWith("Older note 9"));
      await waitUntil(
        () => document.documentElement.scrollHeight > innerHeight + 400,
        "a timeline to scroll",
      );
      window.scrollTo(0, 400);
      const opened = historyIdx();
      // Tapped where it is: a pointer click would scroll it into view.
      row.querySelector<HTMLAnchorElement>("a[data-entry-open]")!.click();
      await expect.poll(here).toMatch(/\/entries\/[0-9a-f-]{36}$/);

      const back = page.getByRole("main").getByRole("link", { name: "Timeline", exact: true });
      await expect.element(back).toHaveAttribute("href", FILTERED);
      await userEvent.click(back);
      await expect.poll(here).toBe(FILTERED);
      // The opener's own history entry, not a new one after the entry's.
      expect(historyIdx()).toBe(opened);
      await found(() => rowWith("Older note 9"));
    });
  });
});

describe("entry saved toast", () => {
  // A new event's or note's first save shows a toast, "Event saved" or "Note
  // saved" (B-693), through the shared queue, so it outlives the URL replace
  // from /entries/new to /entries/:id. Once: later changes show none, and a
  // failed first save shows none (its error stays inline). It never takes the
  // editor's focus.

  const GROUP = TEST_GROUP.id;
  const NEW = (kind: "event" | "note") => `/app/groups/${GROUP}/entries/new?kind=${kind}`;
  const ON_ENTRY = /\/entries\/[0-9a-f-]{36}$/;
  const ROUTE = { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute };

  const TITLE = () => document.querySelector<HTMLTextAreaElement>("main header textarea");
  const EDITOR = () => document.querySelector<HTMLElement>(".ProseMirror");
  const editorFocused = () => !!document.activeElement?.classList.contains("ProseMirror");
  const toasts = () => [...document.querySelectorAll<HTMLElement>('[role="alertdialog"]')];

  describe("a new entry's first save", () => {
    test('a new event\'s first save shows "Event saved" once; a second change shows no toast', async () => {
      const device = await renderWithDevice({ route: ROUTE, url: NEW("event") });
      (await found(TITLE)).focus();
      await userEvent.keyboard("Dentist");
      (await found(TITLE)).blur();
      await expect.poll(() => device.location()).toMatch(ON_ENTRY);
      await expect.poll(toasts).toHaveLength(1);

      // A second change (the text) autosaves with no toast.
      await userEvent.click(await found(EDITOR));
      await userEvent.keyboard("Bring the insurance card");
      await device.settle();
      await expect.poll(async () => (await device.query("SELECT id FROM note_document")).length).toBe(1);
      (await found(TITLE)).focus();
      await userEvent.keyboard(" checkup");
      (await found(TITLE)).blur();
      await expect
        .poll(
          async () => (await device.query<{ title: string }>("SELECT title FROM timeline_entry"))[0]?.title,
        )
        .toBe("Dentist checkup");
      await device.settle();
      expect(toasts()).toHaveLength(1);
    });

    test('a new note\'s first typed text shows "Note saved" and the editor keeps focus', async () => {
      const device = await renderWithDevice({ route: ROUTE, url: NEW("note") });
      await waitUntil(editorFocused, "the editor's focus");
      await userEvent.keyboard("Slept well");
      await expect.poll(() => device.location()).toMatch(ON_ENTRY);
      await expect.poll(toasts).toHaveLength(1);
      expect(editorFocused()).toBe(true);
      // Typing goes on into the note.
      await userEvent.keyboard(" all night");
      await expect.poll(() => EDITOR()?.textContent).toContain("Slept well all night");
      expect(editorFocused()).toBe(true);
      expect(toasts()).toHaveLength(1);
    });

    test("a failed first save shows no toast; its error stays inline", async () => {
      // A group with no care recipient yet: an entry can't be saved.
      const device = await renderWithDevice({
        route: ROUTE,
        url: NEW("event"),
        bareDevice: true,
        fixtures: [fx.group(), fx.member({ userId: TEST_USER.id, role: "owner" })],
      });
      (await found(TITLE)).focus();
      await userEvent.keyboard("Dentist");
      (await found(TITLE)).blur();
      await waitUntil(() => !!document.querySelector('main [role="alert"]'), "the inline error");
      await device.settle();
      expect(device.location()).toBe(NEW("event"));
      expect(toasts()).toEqual([]);
    });
  });
});

describe("lab results", () => {
  // The lab results page on the test device: a note's page with its own words.
  // The draft, its time (past only, all day), its first save with no title, its
  // sections and a todo added there; and what a viewer gets. What the page does
  // for every kind is entry.browser.test.tsx's. The report is made up.

  const ROUTE = { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute };
  const entryUrl = (id: string) => `/app/groups/${TEST_GROUP.id}/entries/${id}`;
  const { heading, editorLabel, actionsLabel } = entryPage.text;

  /** Named in the text typed, so the With section suggests it. */
  const QUILL = fx.provider({ name: "Quill Lab", type: "lab" });

  const h1 = () => document.querySelector("h1")?.textContent;
  const region = (name: string) => document.querySelector(`main header [data-region="${name}"]`);
  const EDITOR = () => document.querySelector<HTMLElement>(".ProseMirror");
  const TIME = () => document.querySelector<HTMLTimeElement>("main header time");
  const CHIP_DIALOG = () =>
    document.querySelector<HTMLElement>(`[role=dialog][aria-label="${entrySections.text.time.dialog}"]`);
  const DAY = () => CHIP_DIALOG()?.querySelector<HTMLElement>('[data-type="day"]');
  const TODOS = () => document.querySelector<HTMLElement>("[data-entry-todos]");

  test("a draft: past days only, all day, no repeat, end or place, nothing written until text; then saved untitled as Lab results, with Files, With and Todos", async () => {
    const device = await renderWithDevice({
      route: ROUTE,
      url: entryUrl("new?kind=labResults"),
      fixtures: [QUILL],
    });
    await found(EDITOR);
    expect(h1()).toBe(heading.newLabResults);
    expect(region("place")).toBeNull();
    expect(document.querySelector("[data-repeat-button]")).toBeNull();

    // A day ahead is refused, and Done stays open; the day before is taken, as a day alone.
    await userEvent.click(page.getByRole("button", { name: entrySections.text.time.change }));
    (await found(DAY)).focus();
    await userEvent.keyboard("{ArrowUp}");
    await waitUntil(() => !!CHIP_DIALOG()?.textContent.includes(FUTURE_DATE_MESSAGE), "the message");
    await expect
      .element(page.getByRole("button", { name: events.text.schedule.addEnd }))
      .not.toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await device.settle();
    expect(CHIP_DIALOG()).not.toBeNull();
    (await found(DAY)).focus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    await userEvent.click(await found(() => CHIP_DIALOG()?.querySelector("input[type=checkbox]")));
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await waitUntil(() => !CHIP_DIALOG(), "the time, closed");
    const day = TIME()?.dateTime;
    expect(Date.parse(day ?? "")).toBeLessThan(TEST_NOW);
    expect(await device.queued()).toEqual([]);

    await userEvent.click(await found(EDITOR));
    await userEvent.keyboard("Quill Lab says iron is a little low");
    await expect.poll(() => device.location()).toMatch(/\/entries\/[0-9a-f-]{36}$/);
    await expect.poll(h1).toBe(entryKind.labResults);
    const rows = await device.query<{ id: string; occurred_at: string }>(
      `SELECT e.id, e.kind, e.title, e.all_day, e.occurred_at, d.id = e.id AS documented
     FROM timeline_entry e LEFT JOIN note_document d ON d.entry_id = e.id`,
    );
    expect(rows).toMatchObject([{ kind: "labResults", title: null, all_day: 1, documented: 1 }]);
    expect(Date.parse(rows[0]?.occurred_at ?? "")).toBe(Date.parse(day ?? ""));

    await waitUntil(() => !!region("files") && !!region("with") && !!TODOS(), "Files, With and Todos");
    await expect.element(page.getByRole("button", { name: actionsLabel.labResults })).toBeVisible();
    const field = await found(() => TODOS()?.querySelector<HTMLInputElement>("[data-todo-quick-add] input"));
    await userEvent.click(field);
    await userEvent.keyboard("Ask about the iron{Enter}");
    await waitUntil(() => !!TODOS()?.querySelector("[data-todo-title]"), "the todo, listed");
    expect(await device.query("SELECT entry_id FROM timeline_entry_todo")).toEqual([
      { entry_id: rows[0]?.id },
    ]);
  });

  test("a viewer reads the text and gets no controls", async () => {
    const lab = fx.labResults({ text: "Iron is a little low", occurredAt: hoursAgo(4) });
    const device = await renderWithDevice({
      route: ROUTE,
      url: entryUrl(lab.id),
      role: "viewer",
      fixtures: [lab],
    });
    await waitUntil(() => !!EDITOR()?.textContent.includes("Iron is a little low"), "the text");
    await device.settle();
    expect(h1()).toBe(entryKind.labResults);
    expect(EDITOR()?.getAttribute("contenteditable")).toBe("false");
    expect(document.querySelector(`[aria-label="${editorLabel.labResults}"]`)).not.toBeNull();
    expect(
      document.querySelector(
        `main header textarea, main header button[aria-label="${entrySections.text.time.change}"], [data-add-file], [data-todo-quick-add], [role=toolbar]`,
      ),
    ).toBeNull();
  });
});

describe("entry via", () => {
  // The "via" tag (connectors) on the entry page: a note or event a member
  // added through their own AI assistant says so after its time in the
  // header ("via Claude", `data-via`); one without has none.

  const ROUTES = [{ path: "/app/groups/:groupId/entries/:entryId", module: entryRoute }];
  const entryUrl = (id: string) => `/app/groups/${TEST_GROUP.id}/entries/${id}`;

  const VIA = fx.event({ title: "Cardiology follow-up", occurredAt: hoursAgo(2), via: "Claude" });
  const PLAIN = fx.note({ title: "Lunch", text: "Soup", occurredAt: hoursAgo(3) });
  const open = (id: string) => renderWithDevice({ route: ROUTES, url: entryUrl(id), fixtures: [VIA, PLAIN] });

  const tag = () => document.querySelector<HTMLElement>("main header [data-via]");

  describe("the via tag on the entry page", () => {
    test("shows after the time for an entry added through an assistant", async () => {
      await open(VIA.id);
      await expect.element(page.getByRole("heading", { name: /Cardiology follow-up/ })).toBeInTheDocument();
      await expect.poll(() => tag()?.dataset.via).toBe("Claude");
      expect(tag()?.closest('[data-region="time"]')).not.toBeNull();
    });

    test("shows nothing for an entry without one", async () => {
      await open(PLAIN.id);
      await expect.element(page.getByRole("heading", { name: /Lunch/ })).toBeInTheDocument();
      expect(tag()).toBeNull();
      expect(document.querySelector('[data-region="via"]')).toBeNull();
    });
  });
});
