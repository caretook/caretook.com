import type { DeviceRoute } from "../../../test/device";

import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearUndo } from "~/lib/medications/passUndo";
import * as settingsIndex from "~/routes/app/settings/index/route";
import * as settingsLayout from "~/routes/app/settings/layout/route";
import { rgba } from "../../../test/contrast";
import { renderWithDevice } from "../../../test/device";
import { waitUntil } from "../../../test/found";
import { fx, TEST_GROUP } from "../../../test/fixtures";
import { PROBE } from "../../../test/probe";
import { sheetFits } from "../../../test/sheet";
import { closeQuickEntry, openQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { savedText } from "./quickEntryCards";
import { QUICK_ENTRY_PLACEHOLDER, READER_REFUSAL } from "./quickEntryCopy";

// Quick entry from any group page: the frame's
// header button opens the group layout's sheet, which holds the same box as
// the timeline's. The real frame around the probe (test/probe.tsx) at a
// group page that isn't the timeline; the settings pages for outside a group.

const PROVIDERS_URL = `/app/groups/${TEST_GROUP.id}/providers`;
const TIMELINE_URL = `/app/groups/${TEST_GROUP.id}/timeline`;

const ROUTES: DeviceRoute[] = [
  PROBE,
  {
    path: "/app/settings",
    module: settingsLayout,
    children: [{ path: "/app/settings", id: "settings-index", module: settingsIndex }],
  },
];

const open = (options: Parameters<typeof renderWithDevice>[0] = {}) =>
  renderWithDevice({
    route: ROUTES,
    url: PROVIDERS_URL,
    frame: true,
    fixtures: [fx.note({ text: "Slept well" })],
    ...options,
  });

const quickButton = () => page.getByRole("button", { name: "Jot", exact: true });
const searchLink = () => page.getByRole("link", { name: "Search this care group" });
const sheet = () => page.getByRole("dialog", { name: "Jot" });
const sheetOpen = () => !!document.querySelector("[role=dialog]");
const box = () => sheet().getByRole("textbox", { name: "What happened?" });
const cards = () => [...document.querySelectorAll<HTMLElement>("[role=dialog] [data-quick-card]")];
const saveButton = () => sheet().getByRole("button", { name: "Save", exact: true });
const undoToast = (message: string) => page.getByRole("alertdialog", { name: message });
/** Type a line and wait for its cards to read as these kinds. */
const type = async (line: string, kinds: string[]) => {
  await userEvent.fill(box(), line);
  await waitUntil(
    () =>
      cards()
        .map((c) => c.dataset.quickCard)
        .join() === kinds.join(),
    "the cards",
  );
  await sheetFits();
};
const vitals = (device: Awaited<ReturnType<typeof open>>) =>
  device.query<{ id: string; deleted_at: string | null }>(
    "SELECT id, deleted_at FROM timeline_entry WHERE kind = 'vital'",
  );

const openSheet = async () => {
  await userEvent.click(quickButton());
  await expect.element(sheet()).toBeVisible();
};

afterEach(async () => {
  await page.viewport(420, 900);
  clearUndo();
  closeQuickEntry();
});

describe("the quick entry sheet", () => {
  test("the header button opens it on a group page; Save closes it, and the toast's Undo removes every entry of the line, its to-do too", async () => {
    const device = await open();
    const live = async () => [
      ...(await vitals(device)),
      ...(await device.query<{ id: string; deleted_at: string | null }>("SELECT id, deleted_at FROM todo")),
    ];
    await expect.element(page.getByText(PROVIDERS_URL)).toBeVisible();
    await openSheet();
    // Opened by the button, not a key: the box still takes focus.
    await expect.poll(() => document.activeElement).toBe(box().element());
    await expect.element(box()).toHaveAttribute("placeholder", QUICK_ENTRY_PLACEHOLDER);

    await type("bp 120/80, t: call the pharmacy", ["vital", "todo"]);
    await userEvent.click(sheet().getByRole("button", { name: "Save all 2", exact: true }));
    await waitUntil(() => !sheetOpen(), "the sheet to close");
    const shown = undoToast(savedText(2, 1));
    await expect.element(shown).toBeVisible();
    expect((await live()).map((row) => row.deleted_at)).toEqual([null, null]);
    // On the same page, the toast alone offering Undo.
    expect(device.location()).toBe(PROVIDERS_URL);
    expect(document.querySelector("[data-pass-undo-button]")).toBeNull();

    await userEvent.click(shown.getByRole("button", { name: "Undo" }));
    await expect.poll(async () => (await live()).filter((row) => row.deleted_at === null)).toEqual([]);
    expect(await live()).toHaveLength(2);
    await expect.element(shown).not.toBeInTheDocument();
  });

  test("a refused save leaves it open with its text, and no toast; Escape closes it", async () => {
    const device = await open();
    await openSheet();
    await type("bp 120/80", ["vital"]);
    // The clock goes back: the card's time is now ahead, which the write refuses.
    vi.setSystemTime(Date.now() - 2 * 3_600_000);
    await userEvent.click(saveButton());
    await waitUntil(() => cards()[0]?.querySelector("[data-quick-blocking]"), "why the card was refused");
    await sheetFits();
    await expect.element(box()).toHaveValue("bp 120/80");
    expect(document.querySelector("[data-undo-toast]")).toBeNull();
    expect(await vitals(device)).toEqual([]);

    await userEvent.click(box());
    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !sheetOpen(), "the sheet to close");
    await expect.element(quickButton()).toBeVisible();
  });

  test('a reader gets no button; opened another way, "bp 120/80" shows no Save, only why', async () => {
    const device = await open({ role: "viewer" });
    await expect.element(page.getByText(/· reader/)).toBeVisible();
    expect(quickButton().query()).toBeNull();
    openQuickEntry();
    await expect.element(sheet()).toBeVisible();
    await userEvent.fill(box(), "bp 120/80");
    await expect.element(sheet().getByText(READER_REFUSAL)).toBeVisible();
    expect(cards()).toEqual([]);
    expect(saveButton().query()).toBeNull();
    expect(await vitals(device)).toEqual([]);
  });

  test("a card keeps 16px from the sheet's sides on a phone, 44px from sm; its icon is round and Edit is bordered beside the Make it chips", async () => {
    await open();
    await openSheet();
    await type("call the pharmacy tomorrow", ["todo"]);
    const sides = () => {
      const panel = document.querySelector('[data-sheet="panel"]')!.getBoundingClientRect();
      const card = cards()[0]!.getBoundingClientRect();
      return [card.left - panel.left, panel.right - card.right].map(Math.round);
    };
    await expect.poll(sides).toEqual([16, 16]);
    await page.viewport(800, 900);
    await expect.poll(sides).toEqual([44, 44]);

    const chip = cards()[0]!.querySelector('[data-quick-save-card] [aria-hidden="true"]')!;
    expect(parseFloat(getComputedStyle(chip).borderTopLeftRadius)).toBeGreaterThanOrEqual(
      chip.getBoundingClientRect().width / 2,
    );

    const edit = sheet()
      .getByRole("button", { name: /^Edit / })
      .element();
    expect(parseFloat(getComputedStyle(edit).borderTopWidth)).toBeGreaterThan(0);
    expect(rgba(getComputedStyle(edit).borderTopColor)[3]).toBeGreaterThan(0);
    const other = sheet()
      .getByRole("button", { name: /^Make it / })
      .elements()[0]!;
    const middle = (el: Element) => el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2;
    expect(Math.abs(middle(edit) - middle(other))).toBeLessThanOrEqual(2);
    expect(edit.getBoundingClientRect().left).toBeGreaterThan(other.getBoundingClientRect().right);
  });

  test("the easy frame has no button", async () => {
    await open({ role: "easy_viewer", url: TIMELINE_URL });
    await expect.element(searchLink()).toBeVisible();
    await expect.poll(() => page.getByRole("button", { name: /switch care group$/ }).query()).toBeNull();
    expect(quickButton().query()).toBeNull();
  });

  test("there is no button outside a group", async () => {
    await open({ url: "/app/settings" });
    await expect.element(page.getByRole("button", { name: /^Account menu/ })).toBeVisible();
    expect(searchLink().query()).toBeNull();
    expect(quickButton().query()).toBeNull();
  });
});
