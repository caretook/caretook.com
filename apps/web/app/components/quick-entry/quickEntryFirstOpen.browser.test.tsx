import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { recordLine } from "~/lib/assistant/recentLines";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { PROBE } from "../../../test/probe";
import { JOT } from "./quickEntryCopy";
import { IDLE_TIMEOUT_MS } from "./useQuickEntryWarm";

// The quick entry sheet opens on the tap: its window and field are in the
// first render, before the device's rows (held here) or the suggestions
// (the recent lines, read once the box has painted) arrive. The box's device
// reads open ahead of the tap (on idle, or as Jot is pressed), so its rows
// are there at once.

const PROVIDERS_URL = `/app/groups/${TEST_GROUP.id}/contacts`;

const quickButton = () => page.getByRole("button", { name: JOT, exact: true });
const sheet = () => page.getByRole("dialog", { name: JOT });
const box = () => sheet().getByRole("textbox", { name: "What happened?" });
const suggestions = () => sheet().getByRole("button", { name: "Suggestions", exact: true });
const lisinopril = () => sheet().getByRole("button", { name: "Lisinopril", exact: true });

type Reads = { executeReadOnly: (sql: string, params?: unknown[]) => Promise<unknown> };
type Watches = { watch: (sql: string, ...rest: unknown[]) => unknown };

/** Hold every local read until `release` (PowerSync runs each watch through `executeReadOnly`). */
const holdReads = (powersync: unknown) => {
  const internals = powersync as Reads;
  const run = internals.executeReadOnly;
  let release = () => undefined as void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  internals.executeReadOnly = async (sql, params) => {
    await gate;
    return run(sql, params);
  };
  return () => {
    internals.executeReadOnly = run;
    release();
  };
};

/** Record each watch opened from now on (every live query opens one). */
const recordWatches = (powersync: unknown) => {
  const internals = powersync as Watches;
  const watch = internals.watch;
  const opened: string[] = [];
  internals.watch = function (this: unknown, sql, ...rest) {
    opened.push(sql);
    return watch.call(this, sql, ...rest);
  };
  return { opened, stop: () => (internals.watch = watch) };
};

/** The tap: a click, then React's flush of it (a microtask), with no frame run yet. */
const tapJot = async () => {
  quickButton()
    .element()
    .dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await Promise.resolve();
};

type Idle = (run: () => void, options?: IdleRequestOptions) => number;
const idleWindow = window as unknown as { requestIdleCallback: Idle };
const pageIdle = idleWindow.requestIdleCallback;
/** A page that's never idle: only an opener (or the open itself) readies the sheet. */
const neverIdle = () => {
  idleWindow.requestIdleCallback = () => 0;
};
beforeEach(() => {
  idleWindow.requestIdleCallback = pageIdle;
});
afterEach(() => {
  idleWindow.requestIdleCallback = pageIdle;
  closeQuickEntry();
});

const render = () =>
  renderWithDevice({
    route: PROBE,
    url: PROVIDERS_URL,
    frame: true,
    fixtures: [fx.medication({ name: "Lisinopril" })],
  });

/** A medication's name completes with every read held: its row was read before the tap. */
const completesWithReadsHeld = async (device: Awaited<ReturnType<typeof render>>) => {
  const watches = recordWatches(device.db.powersync);
  const release = holdReads(device.db.powersync);
  try {
    await tapJot();
    expect(box().query()).not.toBeNull();
    await userEvent.fill(box(), "lisi");
    await expect.element(lisinopril()).toBeVisible();
    // The box joined the watches that were open: it opened none of its own.
    expect(watches.opened).toEqual([]);
  } finally {
    release();
    watches.stop();
  }
};

describe("the quick entry sheet's first open", () => {
  test("the window and its field show on the tap, before the device's rows and the suggestions", async () => {
    neverIdle();
    const device = await render();
    await expect.element(quickButton()).toBeVisible();
    recordLine(TEST_USER.id, TEST_GROUP.id, "headache 3");
    const release = holdReads(device.db.powersync);
    try {
      await tapJot();
      expect(sheet().query()).not.toBeNull();
      expect(box().query()).not.toBeNull();
      expect(suggestions().query()).toBeNull();

      // The recent lines follow the first paint, with the rows still held.
      await expect.element(suggestions()).toBeVisible();
      // A medication's name completes only once its row is read.
      await userEvent.fill(box(), "lisi");
      expect(lisinopril().query()).toBeNull();
    } finally {
      release();
    }
    await expect.element(lisinopril()).toBeVisible();
  });

  test("the box's reads open while the page is idle, so its rows are there on the tap", async () => {
    // The page's idle moment comes when the test says: a page kept busy (a loaded machine) can go the whole test
    // without one.
    const waiting: { run: () => void; by?: number }[] = [];
    idleWindow.requestIdleCallback = (run, options) => waiting.push({ run, by: options?.timeout });
    const device = await render();
    await expect.element(quickButton()).toBeVisible();
    expect(waiting.map(({ by }) => by)).toContain(IDLE_TIMEOUT_MS);
    waiting.forEach(({ run }) => run());
    await device.settle();
    await completesWithReadsHeld(device);
  });

  test("pressing Jot opens the box's reads before its click, on a page never idle", async () => {
    neverIdle();
    const device = await render();
    await expect.element(quickButton()).toBeVisible();
    quickButton()
      .element()
      .dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    await device.settle();
    await completesWithReadsHeld(device);
  });
});
