import type { DeviceRoute } from "../../../../../../test/device";
import type { RecordInput, UndoOutcome } from "../../../../../lib/app-shell/recentActions";

import { Link } from "react-router";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { frame, groupSettings } from "@caretook/data/i18n";
import { renderWithDevice } from "../../../../../../test/device";
import { fx, TEST_GROUP } from "../../../../../../test/fixtures";
import { fixClock, found, TEST_NOW } from "../../../../../../test/found";
import { appUrls } from "../../../../../lib/app-shell/appUrls";
import {
  clearRecentActions,
  RECENT_ACTION_MS,
  recentActions,
  recordAction,
  setRecentActionsDeps,
} from "../../../../../lib/app-shell/recentActions";
import * as settingsLayout from "../layout/route";
import * as recentPage from "./route";

// The Recent actions page in group settings: this group's actions newest
// first, each with how long ago and Undo; a failed undo leaves a row and a
// toast to try again. Other groups', quick entry's lines' and those past
// their 30 minutes aren't listed. The page has no loader of its own: for a group
// that isn't on the device, the group layout's loader shows the /app 404.

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/recent`, module: recentPage }] },
];
const OTHER_GROUP = "0b7d5f3e-61a2-4c8f-9d24-5e8a1c7b3f90";
const text = groupSettings.text.recent;

const open = () =>
  renderWithDevice({
    route: ROUTES,
    url: appUrls.groupSettings(TEST_GROUP.id, "recent"),
    role: "caretaker",
    fixtures: [fx.person({ name: "Sam Okafor" })],
  });

const ok = () => Promise.resolve<UndoOutcome>({ ok: true });
/** Record an action as done `ago` ms before now, with no toast unless asked. */
const record = (label: string, { ago = 0, ...extra }: Partial<RecordInput> & { ago?: number } = {}) => {
  setRecentActionsDeps({ now: () => Date.now() - ago });
  const action = recordAction({ groupId: TEST_GROUP.id, label, undo: ok, quiet: true, ...extra });
  setRecentActionsDeps();
  return action;
};

const rows = () => [...document.querySelectorAll<HTMLElement>("main [data-recent-action]")];
const labels = () => rows().map((r) => r.querySelector("[data-recent-label]")?.textContent);
const ago = () => rows().map((r) => r.querySelector("[data-recent-ago]")?.textContent);
const empty = () => document.querySelector("main [data-recent-empty]")?.textContent ?? null;
const undo = async (label: string) =>
  userEvent.click(
    await found(() =>
      rows()
        .find((r) => r.querySelector("[data-recent-label]")?.textContent === label)
        ?.querySelector("button"),
    ),
  );

afterEach(() => {
  clearRecentActions();
  setRecentActionsDeps();
});

describe("Recent actions", () => {
  test("lists the group's actions newest first with how long ago; one recorded while open joins; Undo runs once and drops its row; quick entry lines aren't listed; a failed undo keeps a row and toasts", async () => {
    record("Done: Call the pharmacy", { ago: 5 * 60_000 });
    record("Note deleted");
    record("Done: Another group's", { groupId: OTHER_GROUP });
    const device = await open();
    await expect.poll(labels).toEqual(["Note deleted", "Done: Call the pharmacy"]);
    expect(ago()).toEqual([text.justNow, text.minutesAgo.replace("{{minutes}}", "5")]);
    expect(empty()).toBeNull();

    // An action recorded while it's open joins the list.
    clearRecentActions();
    await expect.poll(empty).toBe(text.empty);
    record("Note deleted");
    await expect.poll(labels).toEqual(["Note deleted"]);

    // Undo runs that action's undo once and drops its row.
    clearRecentActions();
    const first = vi.fn(ok);
    const second = vi.fn(ok);
    record("Done: Call the pharmacy", { undo: first, ago: 60_000 });
    record("Note deleted", { undo: second });
    await expect.poll(labels).toEqual(["Note deleted", "Done: Call the pharmacy"]);
    await undo("Done: Call the pharmacy");
    await expect.poll(labels).toEqual(["Note deleted"]);
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
    await undo("Note deleted");
    await expect.poll(empty).toBe(text.empty);
    expect(second).toHaveBeenCalledOnce();

    // A quick entry line isn't listed; an offer of doses alone is.
    record("Saved 3 entries", { data: { doseIds: [], entryIds: ["e1", "e2", "e3"] } });
    record("Morning logged", { data: { doseIds: ["d1"], entryIds: [] } });
    record("Tylenol logged", { data: { doseIds: ["d2"] } });
    await expect.poll(labels).toEqual(["Tylenol logged", "Morning logged"]);
    // Only a quick entry line leaves the empty line.
    clearRecentActions();
    record("Saved 3 entries", { data: { doseIds: [], entryIds: ["e1"] } });
    await expect.poll(empty).toBe(text.empty);

    // A failed undo keeps a row to try again, and says so in a toast.
    clearRecentActions();
    const attempt = vi
      .fn<() => Promise<UndoOutcome>>()
      .mockResolvedValueOnce({ ok: false, error: "That to-do is gone." })
      .mockResolvedValueOnce({ ok: true });
    record("Done: Call the pharmacy", { undo: attempt });
    await undo("Done: Call the pharmacy");
    await expect.poll(() => attempt.mock.calls.length).toBe(1);
    await expect.element(device.screen.getByText("That to-do is gone.")).toBeVisible();
    await expect.poll(labels).toEqual(["Done: Call the pharmacy"]);
    await undo("Done: Call the pharmacy");
    await expect.poll(empty).toBe(text.empty);
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(recentActions(TEST_GROUP.id)).toEqual([]);
  });

  test("an action goes once it's 30 minutes old, while the page is open", async () => {
    fixClock(TEST_NOW);
    record("Done: Call the pharmacy", { ago: RECENT_ACTION_MS - 60_000 });
    record("Note deleted");
    await open();
    await expect.poll(labels).toEqual(["Note deleted", "Done: Call the pharmacy"]);
    vi.setSystemTime(TEST_NOW + 60_000);
    vi.advanceTimersByTime(15_000);
    await expect.poll(labels).toEqual(["Note deleted"]);
  });
});

describe("a group that isn't on the device", () => {
  const RECENT = appUrls.groupSettings(OTHER_GROUP, "recent");
  const notFound = () =>
    page.getByRole("heading", { level: 1, name: frame.text.error.notFoundTitle, exact: true });
  /** The /app 404, with a way back and none of the page. */
  const expectNotFound = async () => {
    await expect.element(notFound()).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: frame.text.error.back }))
      .toHaveAttribute("href", appUrls.home());
    expect(rows()).toEqual([]);
    expect(empty()).toBeNull();
  };

  test("a first load is Not found, listing none of the group's actions", async () => {
    record("Done: Another group's", { groupId: OTHER_GROUP });
    const device = await renderWithDevice({ route: ROUTES, url: RECENT, role: "caretaker" });
    await expectNotFound();
    expect(device.location()).toBe(RECENT);
  });

  test("a group whose rows are here but you're not in is Not found", async () => {
    record("Note deleted");
    const url = appUrls.groupSettings(TEST_GROUP.id, "recent");
    const device = await renderWithDevice({ route: ROUTES, url, role: null });
    await expectNotFound();
    expect(device.location()).toBe(url);
  });

  test("a link from your own group is Not found", async () => {
    record("Done: Another group's", { groupId: OTHER_GROUP });
    const linking: DeviceRoute = {
      path: "/app/groups/:groupId/timeline",
      module: { default: () => <Link to={RECENT}>Other group</Link> },
    };
    const url = appUrls.timeline(TEST_GROUP.id);
    await renderWithDevice({ route: [...ROUTES, linking], url, role: "caretaker" });
    await userEvent.click(page.getByRole("link", { name: "Other group" }));
    await expectNotFound();
  });
});
