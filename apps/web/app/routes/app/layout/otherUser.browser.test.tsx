import type { SyncDb } from "~/lib/sync";

import { useState } from "react";
import { createRoutesStub, Form, Link, RouterContextProvider, useRevalidator } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  cachedSessionUser,
  cacheSessionUser,
  CLOSE_WAIT_MS,
  pageLoad,
  sessionContext,
} from "~/lib/auth/session";
import { sessionChanged } from "~/lib/auth/sessionEpoch";
import { installTestDatabase } from "~/lib/sync";
import { setTestDatabaseFile } from "~/lib/sync/client";
import { holdCopy, OthersCopyError, releaseCopy } from "~/lib/sync/copyHold";
import { openTestDatabase, syncDown } from "../../../../test/database";
import { fx, flattenFixtures, TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { timerSoon } from "../../../../test/holdTimers";
import * as layout from "./route";

// A session check that finds another person while the frame shows the first:
// the page blanks, its database closes and /app loads afresh, whichever check
// it was. The real layout, middleware and `requireSession` in a router; the
// server's answer and the page load are stubbed.

type Person = Record<keyof typeof TEST_USER, string | null> & { id: string; name: string; email: string };
const FIRST: Person = { ...TEST_USER };
const SECOND: Person = {
  ...TEST_USER,
  id: "6a1f0c2e-7b3d-4e5f-8a9b-0c1d2e3f4a5b",
  name: "Fictional Relative",
  email: "relative@example.com",
};

/** What the server says of the cookie: whose session, or no answer. */
let server: { user: Person; session: string } | "offline";
/** The server's answers wait for this. */
let held: Promise<unknown>;
/** The loaders under the layout wait for this. */
let loading: Promise<unknown>;
/** Who each loader and action under the layout ran as. */
let ranAs: string[];
let db: SyncDb;
const load = vi.fn<(url: string) => void>();
const realReplace = pageLoad.replace;

const answer = async () => {
  await held;
  if (server === "offline") throw new TypeError("Failed to fetch");
  return Response.json({
    user: { ...server.user, emailVerified: true },
    session: { id: server.session, userId: server.user.id },
  });
};

const run =
  (what: string) =>
  async ({ context }: { context: Readonly<RouterContextProvider> }) => {
    const { user } = context.get(sessionContext);
    ranAs.push(`${what}:${user.id === FIRST.id ? "first" : "second"}`);
    await loading;
    return null;
  };

const OWNER_KEY = "caretook:sync-owner";
const KEPT_KEY = "caretook:sync-kept";
const TIMELINE = `/app/groups/${TEST_GROUP.id}/timeline`;

function Page() {
  const [text, setText] = useState("");
  const { revalidate } = useRevalidator();
  return (
    <main>
      <Link to={TIMELINE}>Go timeline</Link>
      <Link to={`${TIMELINE}/sheet`}>Go sheet</Link>
      <Link to={`${TIMELINE}?kind=symptom`}>Go filter</Link>
      <Link to={`/app/groups/${TEST_GROUP.id}/planner`}>Go planner</Link>
      <Link to="/app/settings">Go settings</Link>
      <Link to="/app/broken">Go broken</Link>
      <Link to="/sign-in">Go sign-in</Link>
      <button onClick={() => void revalidate()}>Revalidate</button>
      <Form method="post" action={TIMELINE}>
        <input aria-label="Draft" name="draft" value={text} onChange={(e) => setText(e.target.value)} />
        <button>Save draft</button>
      </Form>
    </main>
  );
}

const SignIn = () => <Link to={TIMELINE}>Open the app</Link>;

const open = async (at = TIMELINE) => {
  const Stub = createRoutesStub(
    [
      {
        id: "app",
        path: "/app",
        middleware: layout.clientMiddleware as never,
        loader: layout.clientLoader as never,
        Component: layout.default as never,
        ErrorBoundary: layout.ErrorBoundary as never,
        HydrateFallback: () => null,
        children: [
          { index: true, loader: run("home"), Component: Page },
          {
            path: "groups/:groupId/timeline",
            loader: run("timeline"),
            action: run("action"),
            Component: Page,
          },
          { path: "groups/:groupId/timeline/sheet", loader: run("sheet"), Component: Page },
          { path: "groups/:groupId/planner", loader: run("planner"), Component: Page },
          { path: "settings", loader: run("settings"), Component: Page },
          {
            path: "broken",
            loader: () => {
              throw new Error("Fictional failure");
            },
          },
        ],
      },
      { path: "/sign-in", Component: SignIn },
    ],
    new RouterContextProvider(),
  );
  await render(<Stub initialEntries={[at]} />);
};

const menuOf = (user: Person) => page.getByRole("button", { name: `Account menu for ${user.name}` });
const go = (name: string) => userEvent.click(page.getByRole("link", { name }));
/** The first person's session was last confirmed this many minutes ago. */
const confirmedAgo = (minutes: number) =>
  localStorage.setItem(`caretook:session-confirmed:${FIRST.id}`, String(Date.now() - minutes * 60_000));
/** Someone else signs in, in another tab: the cookie, and what that tab's check leaves on the device. */
const otherTabSignsIn = () => {
  server = { user: SECOND, session: "s2" };
  cacheSessionUser(SECOND);
  localStorage.setItem(`caretook:session-confirmed:${SECOND.id}`, String(Date.now()));
};

/** The page is blank, the first person's database closed, and /app is loading, once, as the second person's. */
const expectLeft = async () => {
  await expect.poll(() => load.mock.calls).toEqual([["/app"]]);
  expect(document.body.hidden).toBe(true);
  expect(document.title).toBe("Caretook");
  expect(db.powersync.closed).toBe(true);
  expect(ranAs.filter((r) => r.endsWith(":second"))).toEqual([]);
  expect(cachedSessionUser()?.id).toBe(SECOND.id);
};

beforeEach(async () => {
  server = { user: FIRST, session: "s1" };
  held = Promise.resolve();
  loading = Promise.resolve();
  ranAs = [];
  load.mockReset();
  pageLoad.replace = load;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const { pathname, origin } = new URL(new Request(input, init).url);
    if (pathname === "/api/auth/get-session") return answer();
    if (origin === location.origin && /^\/(rpc|api)\//.test(pathname)) throw new TypeError("Failed to fetch");
    return realFetch(input, init);
  };
  // Only what opens for the second person, where nobody's page is in the way.
  setTestDatabaseFile({
    dbFilename: `test-other-user-${crypto.randomUUID()}.sqlite`,
    enableMultiTabs: false,
    useWebWorker: false,
  });
  // Not an owner: an owner still setting up is sent to setup's first page.
  db = await openTestDatabase(FIRST.id);
  await syncDown(
    db,
    flattenFixtures([
      fx.user({ id: FIRST.id, name: FIRST.name }),
      fx.group(),
      fx.recipient(),
      fx.member({ userId: FIRST.id, role: "viewer" }),
    ]),
  );
  await installTestDatabase(db);
  // Each test is a page of its own: its first check waits for the server.
  sessionChanged();
  await open();
  await expect.element(menuOf(FIRST)).toBeVisible();
  ranAs = [];
});

afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup();
  releaseCopy(db.powersync);
  localStorage.removeItem(OWNER_KEY);
  localStorage.removeItem(KEPT_KEY);
  await installTestDatabase(null);
  await db.powersync.close().catch(() => undefined);
  setTestDatabaseFile(null);
  pageLoad.replace = realReplace;
  document.body.hidden = false;
});

describe("a navigation whose check finds another person", () => {
  for (const [what, link] of [
    ["within a page (its filters)", "Go filter"],
    ["between sections", "Go planner"],
    ["out of the group", "Go settings"],
  ] as const)
    test(`${what}: the page goes`, async () => {
      server = { user: SECOND, session: "s2" };
      confirmedAgo(16);
      await go(link);
      await expectLeft();
    });

  test("a revalidate: the page goes", async () => {
    server = { user: SECOND, session: "s2" };
    confirmedAgo(16);
    await userEvent.click(page.getByRole("button", { name: "Revalidate" }));
    await expectLeft();
  });

  test("a save: what was typed isn't saved as the second person's", async () => {
    await userEvent.fill(page.getByLabelText("Draft"), "Fictional unsaved text");
    server = { user: SECOND, session: "s2" };
    confirmedAgo(16);
    await userEvent.click(page.getByRole("button", { name: "Save draft" }));
    await expectLeft();
    expect(ranAs).toEqual([]);
  });

  test("another tab's sign-in, with the first person's check still fresh", async () => {
    otherTabSignsIn();
    await go("Go planner");
    await expectLeft();
  });

  test("another tab's sign-in, offline", async () => {
    otherTabSignsIn();
    server = "offline";
    await go("Go planner");
    await expectLeft();
  });

  test("from the error page, which has the frame's place", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await go("Go broken");
    await expect.element(menuOf(FIRST)).not.toBeInTheDocument();
    server = { user: SECOND, session: "s2" };
    confirmedAgo(16);
    await userEvent.click(page.getByRole("link").first());
    await expectLeft();
  });

  test("a slow check: the first person's page stays until it answers, and nothing loads meanwhile", async () => {
    let release = () => undefined as void;
    held = new Promise<void>((resolve) => (release = resolve));
    server = { user: SECOND, session: "s2" };
    confirmedAgo(16);
    await go("Go planner");
    await go("Go settings");
    expect(ranAs).toEqual([]);
    expect(load).not.toHaveBeenCalled();
    release();
    await expectLeft();
  });
});

test("a background check that finds another person: the page goes", async () => {
  server = { user: SECOND, session: "s2" };
  confirmedAgo(5);
  await go("Go planner");
  await expectLeft();
});

test("a database that won't close doesn't keep the page", async () => {
  // How long the page waits for it.
  timerSoon(CLOSE_WAIT_MS);
  const closing = vi.spyOn(db.powersync, "disconnect").mockReturnValue(new Promise(() => undefined));
  server = { user: SECOND, session: "s2" };
  confirmedAgo(16);
  await go("Go planner");
  await expect.poll(() => load.mock.calls).toEqual([["/app"]]);
  expect(document.body.hidden).toBe(true);
  closing.mockRestore();
});

test("the same person signed in again: the page stays, and so does what's typed; the same person offline: the page stays", async () => {
  await userEvent.fill(page.getByLabelText("Draft"), "Fictional unsaved text");
  server = { user: FIRST, session: "s2" };
  confirmedAgo(16);
  await go("Go filter");
  await expect.poll(() => localStorage.getItem("caretook:session-id")).toBe("s2");
  await expect.poll(() => ranAs).toEqual(["timeline:first"]);
  await expect.element(menuOf(FIRST)).toBeVisible();
  await expect.element(page.getByLabelText("Draft")).toHaveValue("Fictional unsaved text");
  expect(load).not.toHaveBeenCalled();
  expect(db.powersync.closed).toBe(false);
  // Then the same person with the server out of reach: the page stays too.
  server = "offline";
  confirmedAgo(16);
  await go("Go planner");
  await expect.poll(() => ranAs).toEqual(["timeline:first", "planner:first"]);
  expect(load).not.toHaveBeenCalled();
});

test("a page that shows nobody opens for whoever signs in, with no load", async () => {
  await go("Go sign-in");
  await expect.element(page.getByRole("link", { name: "Open the app" })).toBeVisible();
  server = { user: SECOND, session: "s2" };
  sessionChanged();
  await go("Open the app");
  await expect.element(menuOf(SECOND)).toBeVisible();
  expect(ranAs).toEqual(["timeline:second"]);
  expect(load).not.toHaveBeenCalled();
  expect(document.body.hidden).toBe(false);
});

describe("another tab makes the device's file someone else's, with nothing done here", () => {
  /** As another tab's change of the file's owner, which this one hears of. */
  const setOwner = (owner: string) => {
    localStorage.setItem(OWNER_KEY, owner);
    window.dispatchEvent(new StorageEvent("storage", { key: OWNER_KEY, newValue: owner }));
  };
  const queued = async () => (await db.powersync.get<{ n: number }>("SELECT count(*) AS n FROM ps_crud")).n;
  /** What a check asking the server would show: the page is still the first person's. */
  const expectStayed = async () => {
    await go("Go planner");
    await expect.poll(() => ranAs).toEqual(["planner:first"]);
    expect(load).not.toHaveBeenCalled();
    expect(document.body.hidden).toBe(false);
    expect(db.powersync.closed).toBe(false);
  };

  beforeEach(() => {
    localStorage.setItem(OWNER_KEY, FIRST.id);
    holdCopy(db.powersync, FIRST.id, () => Promise.resolve());
  });

  for (const online of [true, false])
    test(`${online ? "online" : "offline"}: the page goes at once, asking nobody`, async () => {
      await userEvent.fill(page.getByLabelText("Draft"), "Fictional unsaved text");
      otherTabSignsIn();
      if (!online) server = "offline";
      held = new Promise(() => undefined);
      setOwner(SECOND.id);
      expect(document.body.hidden).toBe(true);
      await expectLeft();
      // Nothing of the first person's went over, nor does the file become a kept one.
      expect(localStorage.getItem(OWNER_KEY)).toBe(SECOND.id);
      expect(localStorage.getItem(KEPT_KEY)).toBeNull();
      expect(ranAs).toEqual([]);
    });

  test("a write under way as it changes is refused, not queued in the second person's file", async () => {
    otherTabSignsIn();
    const before = await queued();
    const close = vi.spyOn(db.powersync, "close").mockResolvedValue();
    localStorage.setItem(OWNER_KEY, SECOND.id);
    const write = db.powersync.execute("INSERT INTO todo (id, title) VALUES (uuid(), 'Fictional')");
    setOwner(SECOND.id);
    await expect(write).rejects.toBeInstanceOf(OthersCopyError);
    await expect.poll(() => load.mock.calls).toEqual([["/app"]]);
    expect(await queued()).toBe(before);
    close.mockRestore();
  });

  test("from the error page, which has the frame's place", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await go("Go broken");
    await expect.element(menuOf(FIRST)).not.toBeInTheDocument();
    otherTabSignsIn();
    setOwner(SECOND.id);
    await expectLeft();
  });

  test("while it's being wiped for them the page stays: a load now could wipe it twice", async () => {
    otherTabSignsIn();
    setOwner(`leaving:${FIRST.id}`);
    expect(load).not.toHaveBeenCalled();
    expect(document.body.hidden).toBe(false);
    setOwner(SECOND.id);
    await expectLeft();
  });

  test("a page that shows nobody does nothing", async () => {
    await go("Go sign-in");
    await expect.element(page.getByRole("link", { name: "Open the app" })).toBeVisible();
    otherTabSignsIn();
    setOwner(SECOND.id);
    await go("Open the app");
    await expect.element(menuOf(SECOND)).toBeVisible();
    expect(load).not.toHaveBeenCalled();
    expect(document.body.hidden).toBe(false);
  });

  test("the same person signing in there: the page stays, and so does what's typed", async () => {
    await userEvent.fill(page.getByLabelText("Draft"), "Fictional unsaved text");
    server = { user: FIRST, session: "s2" };
    setOwner(FIRST.id);
    await expect.element(page.getByLabelText("Draft")).toHaveValue("Fictional unsaved text");
    await expectStayed();
  });

  test("a sign-out there, or a single tab: the page stays until its next check", async () => {
    localStorage.removeItem(OWNER_KEY);
    window.dispatchEvent(new StorageEvent("storage", { key: OWNER_KEY, newValue: null }));
    await expectStayed();
  });
});

describe("another tab makes the file someone else's while this page is still loading", () => {
  /** The page's own loader waits for this: the database is open, the frame not up yet. */
  let mount: () => void;
  let connects: number;
  const setOwner = (owner: string | null, { heard = true } = {}) => {
    if (owner === null) localStorage.removeItem(OWNER_KEY);
    else localStorage.setItem(OWNER_KEY, owner);
    if (heard) hear();
  };
  const hear = () => window.dispatchEvent(new StorageEvent("storage", { key: OWNER_KEY }));
  const queued = async () => (await db.powersync.get<{ n: number }>("SELECT count(*) AS n FROM ps_crud")).n;
  const hold = () =>
    holdCopy(db.powersync, FIRST.id, () => {
      connects++;
      return Promise.resolve();
    });
  /** The page loads: the first person's database is open and held, and the frame waits for `mount`. */
  const loadPage = async (at?: string) => {
    sessionChanged();
    loading = new Promise<void>((resolve) => (mount = resolve));
    await open(at);
    await expect.poll(() => ranAs).toEqual(["timeline:first"]);
    expect(document.querySelector("main")).toBeNull();
  };
  /** Whether the second person's row was ever on a page that isn't blank. */
  const watchRows = () => {
    let seen = false;
    const look = () => (seen ||= !document.body.hidden && document.body.innerText.includes("Second"));
    const observer = new MutationObserver(look);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    return () => (observer.disconnect(), seen);
  };
  const expectStayed = async () => {
    await expect.element(menuOf(FIRST)).toBeVisible();
    expect(load).not.toHaveBeenCalled();
    expect(document.body.hidden).toBe(false);
    expect(db.powersync.closed).toBe(false);
  };

  beforeEach(async () => {
    await cleanup();
    connects = 0;
    localStorage.setItem(OWNER_KEY, FIRST.id);
    hold();
  });
  afterEach(() => {
    loading = Promise.resolve();
  });

  for (const heard of [true, false])
    test(`${heard ? "already heard of" : "not heard of until later"}: the frame leaves as it mounts, once`, async () => {
      await loadPage();
      await syncDown(
        db,
        flattenFixtures([fx.recipient({ name: "Second Person", preferredName: "Second Person" })]),
      );
      otherTabSignsIn();
      const realClose = db.powersync.close.bind(db.powersync);
      let queuedAtClose = -1;
      const close = vi.spyOn(db.powersync, "close").mockImplementation(async (...how) => {
        // The change again, as it's leaving already.
        hear();
        queuedAtClose = await queued();
        await realClose(...how);
      });
      setOwner(SECOND.id, { heard });
      expect(load).not.toHaveBeenCalled();
      const sawRows = watchRows();
      mount();
      await expectLeft();
      expect(sawRows()).toBe(false);
      expect(close).toHaveBeenCalledTimes(1);
      expect(load).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem(OWNER_KEY)).toBe(SECOND.id);
      expect(localStorage.getItem(KEPT_KEY)).toBeNull();
      expect(queuedAtClose).toBe(0);
      expect(connects).toBe(1);
    });

  test("while it's being wiped for them, only once the wipe ends", async () => {
    await loadPage();
    otherTabSignsIn();
    setOwner(`leaving:${FIRST.id}`);
    mount();
    await expectStayed();
    setOwner(SECOND.id);
    await expectLeft();
  });

  test("the same person, in two tabs: the page stays", async () => {
    await loadPage();
    setOwner(FIRST.id);
    mount();
    await expectStayed();
  });

  test("theirs again before the frame is up: the page stays, and syncs", async () => {
    await loadPage();
    setOwner(SECOND.id);
    setOwner(FIRST.id);
    mount();
    await expectStayed();
    expect(connects).toBe(2);
  });

  test("an unknown owner: the page stays", async () => {
    await loadPage();
    setOwner(null);
    mount();
    await expectStayed();
  });

  test("an owner that couldn't be stored as it opened: the page stays, or it would load without end", async () => {
    releaseCopy(db.powersync);
    localStorage.setItem(OWNER_KEY, SECOND.id);
    hold();
    await loadPage();
    mount();
    await expectStayed();
  });

  test("a copy let go of: the page stays", async () => {
    releaseCopy(db.powersync);
    setOwner(SECOND.id);
    await loadPage();
    mount();
    await expectStayed();
  });

  test("the error page instead of the frame, and a page with no frame: each stays, showing nobody", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    localStorage.setItem(OWNER_KEY, SECOND.id);
    sessionChanged();
    await open("/app/broken");
    await expect.element(page.getByRole("link").first()).toBeVisible();
    expect(load).not.toHaveBeenCalled();
    expect(document.body.hidden).toBe(false);
    await cleanup();
    setOwner(SECOND.id);
    await open("/sign-in");
    await expect.element(page.getByRole("link", { name: "Open the app" })).toBeVisible();
    expect(load).not.toHaveBeenCalled();
    expect(document.body.hidden).toBe(false);
  });
});
