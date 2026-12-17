import type { DeviceRoute } from "../../../../test/device";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearToasts } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import * as settingsLayout from "../settings/layout/route";
import * as notSaved from "../settings/not-saved/route";
import { setUploadFailed } from "../../../../test/database";
import { renderWithDevice } from "../../../../test/device";
import { TEST_GROUP, TEST_RECIPIENT } from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";

// On a phone the header's sync warnings are one small badge with the count of
// changes waiting and not saved, named by the whole text, that opens the
// details and the not-saved link; the wide header's words are
// settings/not-saved's tests. The first failed upload shows a toast, once.

const NOT_SAVED = appUrls.settings("not-saved");
const ROUTES: DeviceRoute[] = [
  { path: "/app/settings", module: settingsLayout, children: [{ path: NOT_SAVED, module: notSaved }] },
];

const header = () => document.querySelector("body header")!;
const status = () => header().querySelector('[data-region="status"]')!;
const searchLink = () => page.getByRole("link", { name: "Search this care group" });
const failedToast = () => document.querySelector("[data-sync-failed-toast]");

const open = (width = 420) =>
  renderWithDevice({
    route: [PROBE, ...ROUTES],
    url: appUrls.timeline(TEST_GROUP.id),
    frame: true,
    connected: true,
    width,
  });

type Device = Awaited<ReturnType<typeof open>>;

/** Two notes waiting to upload and one change the server refused. */
const queueAndRefuse = async (device: Device) => {
  for (const title of ["One", "Two"])
    await device.db.powersync.execute(
      `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
       VALUES (uuid(), ?, ?, 'note', '2027-06-09T12:00:00.000000Z', ?)`,
      [TEST_GROUP.id, TEST_RECIPIENT.id, `Fictional note ${title}`],
    );
  await device.db.powersync.execute(
    `INSERT INTO unsaved_change (id, recorded_at, table_name, row_id, op, code, outcome, line_key)
     VALUES (uuid(), '2027-06-09T09:00:00.000Z', 'medication', ?, 'PATCH', 'permissions:unauthorized', 'refused', ?)`,
    ["0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0a01", "medication:0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0a01"],
  );
};

afterEach(() => clearToasts());

describe("the header's sync warning on a phone", () => {
  for (const width of [320, 420])
    test(`at ${width}: failing with changes waiting and not saved, one badge counts them, clear of search, and opens the details`, async () => {
      const device = await open(width);
      await queueAndRefuse(device);
      setUploadFailed(device.db, true);
      await device.settle();
      const warning = page.getByRole("button", { name: "Can't sync, retrying · 2 waiting · 1 not saved" });
      await expect.element(warning).toBeVisible();
      // One control, the badge with the count: no words, no separate link.
      expect(status().querySelectorAll("button, a")).toHaveLength(1);
      expect(status().querySelector("[data-sync-warning]")?.textContent).toBe("3");

      const shown = warning.element().getBoundingClientRect();
      const search = searchLink().element().getBoundingClientRect();
      expect(shown.right, "the badge before search").toBeLessThanOrEqual(search.left);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);

      await userEvent.click(warning);
      const details = page.getByRole("dialog", { name: "Sync status" });
      await expect.element(details).toBeVisible();
      const link = details.getByRole("link", { name: "1 not saved" });
      await expect.element(link).toHaveAttribute("href", NOT_SAVED);
      await userEvent.click(link);
      await expect.poll(() => device.location()).toBe(NOT_SAVED);
      await expect.element(details).not.toBeInTheDocument();
    });

  test("the first failed upload shows a toast; a retry failing again doesn't", async () => {
    const device = await open();
    await expect.element(searchLink()).toBeVisible();
    expect(failedToast()).toBeNull();
    setUploadFailed(device.db, true);
    await expect.poll(failedToast).not.toBeNull();

    clearToasts();
    setUploadFailed(device.db, false);
    await expect.poll(() => status().querySelector("[data-sync-warning]")).toBeNull();
    setUploadFailed(device.db, true);
    await expect.poll(() => status().querySelector("[data-sync-warning]")).not.toBeNull();
    await device.settle();
    expect(failedToast()).toBeNull();
  });
});
