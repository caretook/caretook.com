import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { recordLine } from "~/lib/assistant/recentLines";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { PROBE } from "../../../test/probe";
import { JOT } from "./quickEntryCopy";

// The quick entry sheet opens on the tap: its window and field are in the
// first render, before the device's rows (held here) or the suggestions
// (the recent lines, read once the box has painted) arrive.

const PROVIDERS_URL = `/app/groups/${TEST_GROUP.id}/providers`;

const quickButton = () => page.getByRole("button", { name: JOT, exact: true });
const sheet = () => page.getByRole("dialog", { name: JOT });
const box = () => sheet().getByRole("textbox", { name: "What happened?" });
const suggestions = () => sheet().getByRole("button", { name: "Suggestions", exact: true });
const lisinopril = () => sheet().getByRole("button", { name: "Lisinopril", exact: true });

type Reads = { executeReadOnly: (sql: string, params?: unknown[]) => Promise<unknown> };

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

afterEach(() => closeQuickEntry());

describe("the quick entry sheet's first open", () => {
  test("the window and its field show on the tap, before the device's rows and the suggestions", async () => {
    const device = await renderWithDevice({
      route: PROBE,
      url: PROVIDERS_URL,
      frame: true,
      fixtures: [fx.medication({ name: "Lisinopril" })],
    });
    await expect.element(quickButton()).toBeVisible();
    recordLine(TEST_USER.id, TEST_GROUP.id, "headache 3");
    const release = holdReads(device.db.powersync);
    try {
      // The tap, then React's flush of it (a microtask): no frame has run yet.
      quickButton()
        .element()
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await Promise.resolve();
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
});
