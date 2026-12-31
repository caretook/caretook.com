import type { ContextType } from "react";
import type { RouteObject } from "react-router";
import type { Device, DeviceRoute } from "../../../test/device";

import { frame, providers, todoPages } from "@caretook/data/i18n";
import { useContext, useLayoutEffect, useState } from "react";
import {
  createBrowserRouter,
  Link,
  RouterContextProvider,
  RouterProvider,
  UNSAFE_DataRouterContext,
  UNSAFE_FrameworkContext,
} from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Page } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { isTabTap } from "~/lib/app-shell/groupSections";
import { rememberGroup } from "~/lib/app-shell/lastGroup";
import { applyLanguage } from "~/lib/i18n/language";
import { textOf } from "~/lib/i18n/text";
import { useTodoLinkState } from "~/lib/todos/todoOrigin";
import * as todoRoute from "~/routes/app/groups/todo/route";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP, TEST_RECIPIENT, TEST_USER, todo } from "../../../test/fixtures";
import { PROBE } from "../../../test/probe";
import { PageBack } from "./PageBack";

// A page's Back in the real /app frame: in the header below `sm`, in the
// group menu's (or the title's) place, else above the heading; one link
// always; and whose page it is, for someone in several groups.

const presses: string[] = [];

/** A page with a Back whose label and handler change, and a way to a page with none. */
function Detail({ label = "Contacts" }: { label?: string }) {
  const [renamed, setRenamed] = useState(false);
  const shown = renamed ? "People" : label;
  return (
    <Page>
      <PageBack
        to={appUrls.timeline(TEST_GROUP.id)}
        label={shown}
        onClick={(event) => {
          event.preventDefault();
          presses.push(shown);
        }}
      />
      <h1>Detail</h1>
      <button type="button" onClick={() => setRenamed(true)}>
        Rename
      </button>
      <Link to={appUrls.timeline(TEST_GROUP.id)}>To the list</Link>
    </Page>
  );
}

const DETAIL_URL = `/app/groups/${TEST_GROUP.id}/detail`;
const SETTINGS_URL = "/app/settings/detail";
const routes = (label?: string): DeviceRoute[] => [
  { path: "/app/groups/:groupId/detail", module: { default: () => <Detail label={label} /> } },
  { path: SETTINGS_URL, module: { default: () => <Detail label={label} /> } },
  PROBE,
];

const OTHER = {
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b03",
  recipient: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c03",
};
/** A second group the user is in. */
const otherGroup = [
  fx.group({ id: OTHER.id, name: "Ellery Family" }),
  fx.recipient({ id: OTHER.recipient, groupId: OTHER.id, name: "Josephine Ellery" }),
  fx.member({ userId: TEST_USER.id, groupId: OTHER.id, role: "owner" }),
];

/** Stand in for an upload under way (PowerSync's `uploading`): the header's "Syncing…". */
const setUploading = ({ powersync }: Device["db"]) => {
  type Snapshot = { core: unknown; jsState: object; constructor: unknown };
  const sync = powersync as unknown as {
    currentStatus: Snapshot;
    iterateListeners: (cb: (listener: { statusChanged?: (status: unknown) => void }) => void) => void;
  };
  const now = sync.currentStatus;
  const Next = now.constructor as new (core: unknown, jsState: unknown) => Snapshot;
  const status = new Next(now.core, { ...now.jsState, uploading: true });
  sync.currentStatus = status;
  sync.iterateListeners((listener) => listener.statusChanged?.(status));
};

const backs = () => [...document.querySelectorAll<HTMLElement>("[data-page-back]")];
const header = () => document.querySelector<HTMLElement>("[data-app-header]")!;
const inBar = (name: string) => page.getByRole("banner").getByRole("link", { name, exact: true });
const menu = () => header().querySelector<HTMLElement>("button:has([data-group-name])");
const menuShows = () => menu()?.checkVisibility();
/** Where the page's Backs are: `["header"]` when the one link is there. */
const places = () => backs().map((el) => (header().contains(el) ? "header" : "page"));
const title = () => header().querySelector<HTMLElement>("[data-app-title]");
const groupName = () => header().querySelector<HTMLElement>("[data-back-group]");

/** The group's name is on screen: on the bar's line, not wrapped out of it. */
const nameShows = () => {
  const name = groupName();
  if (!name?.checkVisibility()) return false;
  return name.getBoundingClientRect().top < header().getBoundingClientRect().bottom - 8;
};
const labelCut = () => {
  const label = backs()[0]!.querySelector("span")!;
  return label.scrollWidth > label.clientWidth;
};

/** What the bar shows that can be pressed, or that says something, with its box. */
const barParts = () =>
  [...header().querySelectorAll<HTMLElement>("a, button, [data-region=status] [role=status]:not(.sr-only)")]
    .concat(nameShows() ? [groupName()!] : [])
    .filter((el) => el.checkVisibility() && !el.closest("dialog"))
    .filter((el, _, all) => !all.some((outer) => outer !== el && outer.contains(el)))
    .map((el) => ({
      name: el.getAttribute("aria-label") ?? el.textContent,
      box: el.getBoundingClientRect(),
    }));

const expectFits = () => {
  const parts = barParts();
  const viewport = document.documentElement.clientWidth;
  for (const { name, box } of parts) {
    expect(box.left, `${name} on screen`).toBeGreaterThanOrEqual(0);
    expect(box.right, `${name} on screen`).toBeLessThanOrEqual(viewport);
  }
  const ordered = [...parts].sort((a, b) => a.box.left - b.box.left);
  ordered.slice(1).forEach((part, i) => {
    const before = ordered[i]!;
    expect(part.box.left, `${part.name} after ${before.name}`).toBeGreaterThanOrEqual(before.box.right - 0.5);
  });
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(viewport);
};

afterEach(async () => {
  presses.length = 0;
  document.documentElement.style.fontSize = "";
  vi.unstubAllEnvs();
  await applyLanguage("en");
});

describe("where a page's Back is", () => {
  test("below `sm` the one link is in the header in the group menu's place, which is back on a page with none", async () => {
    const device = await renderWithDevice({ route: routes(), url: DETAIL_URL, frame: true, width: 390 });
    await expect.poll(places).toEqual(["header"]);
    await expect.element(inBar("Contacts")).toBeVisible();
    await expect.poll(() => menu()).not.toBeNull();
    expect(menuShows()).toBe(false);
    expect(groupName(), "one group: whose page it is needs no saying").toBeNull();

    await userEvent.click(page.getByRole("link", { name: "To the list" }));
    await expect.poll(device.location).toBe(appUrls.timeline(TEST_GROUP.id));
    await expect.poll(() => backs().length).toBe(0);
    expect(menuShows()).toBe(true);
  });

  test("from `sm` it is in the page, the group menu shown; a resize moves it", async () => {
    await renderWithDevice({ route: routes(), url: DETAIL_URL, frame: true, width: 640 });
    await expect.poll(places).toEqual(["page"]);
    await expect.poll(menuShows).toBe(true);

    await page.viewport(600, 900);
    await expect.poll(places).toEqual(["header"]);
    expect(menuShows()).toBe(false);
    await page.viewport(640, 900);
    await expect.poll(places).toEqual(["page"]);
    expect(menuShows()).toBe(true);
  });

  test("in the header it has the page's latest label and press handler", async () => {
    await renderWithDevice({ route: routes(), url: DETAIL_URL, frame: true, width: 390 });
    await userEvent.click(inBar("Contacts"));
    await userEvent.click(page.getByRole("button", { name: "Rename" }));
    await userEvent.click(inBar("People"));
    expect(presses).toEqual(["Contacts", "People"]);
  });

  test("in the easy frame it takes the title's place", async () => {
    // At a page the easy roles may open.
    await renderWithDevice({
      route: { path: "/app/groups/:groupId/planner", module: { default: () => <Detail /> } },
      url: appUrls.planner(TEST_GROUP.id),
      frame: true,
      width: 390,
      role: "easy_helper",
    });
    await expect.poll(places).toEqual(["header"]);
    await expect.poll(() => title()?.checkVisibility()).toBe(false);
  });
});

describe("whose page it is, for someone in several groups", () => {
  test("a group's page names the group after Back, as plain text", async () => {
    await renderWithDevice({
      route: routes(),
      url: DETAIL_URL,
      frame: true,
      width: 390,
      fixtures: otherGroup,
    });
    await expect.poll(nameShows).toBe(true);
    expect(groupName()?.textContent).toBe("Grandma June");
    expect(groupName()?.closest("a, button")).toBeNull();
    expectFits();
  });

  test("an account settings page, whose header is the remembered group's, doesn't", async () => {
    rememberGroup(TEST_USER.id, TEST_GROUP.id);
    await renderWithDevice({
      route: routes(),
      url: SETTINGS_URL,
      frame: true,
      width: 390,
      fixtures: otherGroup,
    });
    await expect.poll(() => menu()).not.toBeNull();
    expect(places()).toEqual(["header"]);
    expect(groupName()).toBeNull();
  });
});

describe("the tightest bar", () => {
  /** A long name for whose page it is, in one of two groups. */
  const longName = [
    ...otherGroup,
    fx.recipient({ name: "June Moreno", preferredName: "Great-Grandmother Josephine Alexandra" }),
  ];

  test("at 320, in Spanish at large text and offline: the name goes before the label is cut, and Back is one 44px target", async () => {
    await applyLanguage("es");
    document.documentElement.style.fontSize = "125%";
    const label = textOf(todoPages)("page.back.labResults");
    const device = await renderWithDevice({
      route: routes(label),
      url: DETAIL_URL,
      frame: true,
      width: 320,
      connected: true,
      bareDevice: true,
      fixtures: [fx.group(), fx.member({ userId: TEST_USER.id, role: "owner" }), longName],
    });
    await expect.poll(() => groupName()).not.toBeNull();
    const fixed = () =>
      ["search", "user"].map((region) =>
        Math.round(header().querySelector(`[data-region=${region}]`)!.getBoundingClientRect().left),
      );
    const before = fixed();
    device.connect(false);
    await expect
      .poll(() => header().querySelector("[data-region=status] [role=status]:not(.sr-only)"))
      .not.toBeNull();
    expect(labelCut()).toBe(true);
    expect(nameShows()).toBe(false);
    expectFits();
    expect(fixed()).toEqual(before);

    const back = backs()[0]!;
    const box = back.getBoundingClientRect();
    const y = box.top + box.height / 2;
    for (const x of [box.left + 2, box.left + box.width / 2, box.right - 2])
      for (const dy of [-21, 0, 21])
        expect(back.contains(document.elementFromPoint(x, y + dy)), `a tap at ${x}, ${dy}`).toBe(true);
    expect(box.width).toBeGreaterThanOrEqual(44);

    // The same places on a page with no Back.
    await userEvent.click(page.getByRole("link", { name: "To the list" }));
    await expect.poll(() => backs().length).toBe(0);
    expect(fixed()).toEqual(before);
  });

  test("Syncing, an icon alone beside Back: a button named once and on hover, 44px to a tap between Back's and search's, which says the word", async () => {
    const t = textOf(frame);
    const device = await renderWithDevice({
      // Long enough to fill the bar: search is right after the icon.
      route: routes("Everything about the morning medications"),
      url: DETAIL_URL,
      frame: true,
      width: 320,
      connected: true,
    });
    await expect.poll(places).toEqual(["header"]);
    setUploading(device.db);
    const mark = page.getByRole("banner").getByRole("button", { name: t("sync.syncing") });
    await expect.element(mark).toBeVisible();
    const status = header().querySelector<HTMLElement>("[data-region=status]")!;
    expect(status.innerText.trim(), "no word on screen, nor for a screen reader beside the name").toBe("");
    const back = backs()[0]!;
    const box = back.getBoundingClientRect();
    for (const dy of [-21, 0, 21])
      expect(
        back.contains(document.elementFromPoint(box.right - 2, box.top + box.height / 2 + dy)),
        `a tap at Back's end, ${dy}`,
      ).toBe(true);

    const icon = mark.element().getBoundingClientRect();
    const [x, y] = [icon.left + icon.width / 2, icon.top + icon.height / 2];
    for (const [dx, dy] of [
      [-21, 0],
      [-10, 0],
      [21, 0],
      [0, -21],
      [0, 21],
    ] as const) {
      const under = document.elementFromPoint(x + dx, y + dy);
      expect(mark.element().contains(under), `a tap at ${dx}, ${dy}`).toBe(true);
      expect(under?.closest("[title]")?.getAttribute("title"), `hover at ${dx}, ${dy}`).toBe(
        t("sync.syncing"),
      );
    }

    await userEvent.click(mark);
    const panel = page.getByRole("dialog", { name: t("sync.details") });
    await expect.element(panel.getByText(t("sync.syncing"))).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(panel).not.toBeInTheDocument();
    await expect.element(mark).toHaveFocus();
  });

  // The demo's bar is the fullest: its logo and Ask to join beside the rest.
  for (const language of ["en", "es"] as const)
    test(`the demo at 320 in ${language}, a change on its way up: Back's label still reads`, async () => {
      await applyLanguage(language);
      vi.stubEnv("DEMO_BUILD", "true");
      const device = await renderWithDevice({
        route: routes(textOf(providers)("title")),
        url: DETAIL_URL,
        frame: true,
        width: 320,
        connected: true,
      });
      const label = () => backs()[0]?.querySelector("span");
      const free = label()?.clientWidth ?? 0;
      setUploading(device.db);
      await expect
        .poll(() => header().querySelector("[data-region=status] [role=status] .badge"))
        .not.toBeNull();
      // Most of the word, not an arrow alone.
      expect((label()?.clientWidth ?? 0) / free).toBeGreaterThan(0.5);
      expectFits();
    });

  test("the demo at 320, offline with changes waiting: Back's label still reads", async () => {
    vi.stubEnv("DEMO_BUILD", "true");
    const device = await renderWithDevice({
      route: routes(textOf(providers)("title")),
      url: DETAIL_URL,
      frame: true,
      width: 320,
      connected: true,
    });
    for (let n = 0; n < 3; n++)
      await device.db.powersync.execute(
        `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
         VALUES (uuid(), ?, ?, 'note', '2027-06-09T12:00:00.000000Z', 'Fictional note')`,
        [TEST_GROUP.id, TEST_RECIPIENT.id],
      );
    device.connect(false);
    await expect.poll(() => header().querySelector("[data-sync-warning]")?.textContent).toBe("3");
    const label = backs()[0]?.querySelector("span");
    // Most of the word, as with a change on its way up.
    expect((label?.clientWidth ?? 0) / (label?.scrollWidth ?? 1)).toBeGreaterThan(0.5);
    expectFits();
  });

  test("the demo at 320: its logo, Back and the rest fit", async () => {
    vi.stubEnv("DEMO_BUILD", "true");
    const device = await renderWithDevice({
      route: routes(),
      url: DETAIL_URL,
      frame: true,
      width: 320,
      connected: true,
      fixtures: otherGroup,
    });
    device.connect(false);
    await expect
      .poll(() => header().querySelector("[data-region=status] [role=status]:not(.sr-only)"))
      .not.toBeNull();
    await expect.poll(() => header().querySelector("[data-logo]")?.checkVisibility()).toBe(true);
    expect(places()).toEqual(["header"]);
    expectFits();
  });
});

describe("a real page's step back in history", () => {
  // In a router on the browser's own history: the to-do's Back reads its index.
  const FILTERED = `${appUrls.timeline(TEST_GROUP.id)}?kind=note`;
  const CONTACT = `${appUrls.providers(TEST_GROUP.id)}/0b7e4a52-0000-4000-8000-000000000002`;
  const TODO = todo({ title: "Refill the pill box" });

  let dataRouter: ContextType<typeof UNSAFE_DataRouterContext> = null;
  let framework: ContextType<typeof UNSAFE_FrameworkContext>;
  /** A stand-in timeline that opens the to-do, and keeps the device's routes to run them again. */
  function Opener() {
    const ofRouter = useContext(UNSAFE_DataRouterContext);
    const ofFramework = useContext(UNSAFE_FrameworkContext);
    useLayoutEffect(() => {
      dataRouter = ofRouter;
      framework = ofFramework;
    }, [ofRouter, ofFramework]);
    const state = useTodoLinkState();
    return (
      <Link to={appUrls.todo(TEST_GROUP.id, TODO.id)} state={state}>
        Open the todo
      </Link>
    );
  }
  const here = () => `${window.location.pathname}${window.location.search}`;
  const historyIdx = () => (window.history.state as { idx?: number } | null)?.idx;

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

  test("a to-do opened from the filtered timeline: Back in the header is that timeline's own history entry", async () => {
    const device = await renderWithDevice({
      route: [
        { path: "/app/groups/:groupId/timeline", module: { default: Opener } },
        { path: "/app/groups/:groupId/todos/:todoId", module: todoRoute },
      ],
      url: FILTERED,
      frame: true,
      fixtures: [TODO],
    });
    const routes = dataRouter?.router.routes as RouteObject[];
    const context = framework;
    await device.screen.unmount();
    window.history.replaceState(null, "", FILTERED);
    router = createBrowserRouter(routes, { getContext: () => new RouterContextProvider() });
    await render(
      <UNSAFE_FrameworkContext.Provider value={context}>
        <RouterProvider router={router} />
      </UNSAFE_FrameworkContext.Provider>,
    );
    const open = page.getByRole("link", { name: "Open the todo" });
    await expect.element(open).toBeVisible();
    const opened = historyIdx();
    await userEvent.click(open);
    await expect.poll(places).toEqual(["header"]);
    expect(historyIdx()).not.toBe(opened);
    await userEvent.click(inBar("Timeline"));
    await expect.poll(here).toBe(FILTERED);
    expect(historyIdx()).toBe(opened);
  });

  // Else the phone's Back, there, would reopen the page just left.
  test("the page it opens is marked as one its tab opened", async () => {
    window.history.replaceState(null, "", CONTACT);
    router = createBrowserRouter([
      { path: CONTACT, element: <PageBack to={appUrls.providers(TEST_GROUP.id)} label="Contacts" /> },
      { path: appUrls.providers(TEST_GROUP.id), element: <p>The list</p> },
    ]);
    await render(<RouterProvider router={router} />);
    await userEvent.click(page.getByRole("link", { name: "Contacts" }));
    await expect.element(page.getByText("The list")).toBeVisible();
    expect(isTabTap((window.history.state as { usr?: unknown }).usr)).toBe(true);
  });
});
