import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test, afterEach, beforeEach } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { TEST_GROUP, TEST_USER } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { openProfile, rowsFor } from "../profileWorld";
import { forgetDeviceFiles } from "~/lib/documents/deviceFiles";
import { runKeptFiles } from "~/lib/documents/keptFiles";
import type { KeptFilesRun } from "~/lib/documents/keptFiles";
import { getSync } from "~/lib/sync/index";

describe("document disturbing", () => {
  // A marked photo shown with Show stays shown only under the reason it was
  // shown for: a reason changed elsewhere puts the warning back with the new
  // reason. Fictional drawn images only, on the stand-in server and store.

  const PHOTO = {
    id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f71",
    kind: "other",
    name: "Rash photo",
    disturbingReason: "Skin rash",
  } as const;
  const NEW_REASON = "Open wound";

  const text = profilePages.text.documents.disturbing;
  const sheet = () => document.querySelector("[role=dialog] [data-document-view]");
  const image = () => sheet()?.querySelector<HTMLImageElement>("img[data-document-image]") ?? null;
  const reasonShown = () =>
    sheet()?.querySelector("[data-disturbing-warning] [data-disturbing-reason]")?.textContent ?? null;

  describe("the opened file's disturbing warning", () => {
    test("a reason changed elsewhere while the picture is shown hides it behind the new reason", async () => {
      const device = await openProfile({
        url: appUrls.document(TEST_GROUP.id, PHOTO.id),
        documents: [PHOTO],
      });
      await expect.poll(reasonShown).toBe(PHOTO.disturbingReason);
      await userEvent.click(page.getByRole("button", { name: text.show }));
      await found(image);

      const stored = device.server.documents.documents.find((d) => d.id === PHOTO.id);
      expect(stored).toBeDefined();
      stored!.disturbingReason = NEW_REASON;
      await device.sync(rowsFor(device.server, "owner"));

      await expect.poll(reasonShown).toBe(NEW_REASON);
      expect(image()).toBeNull();
    });
  });
});

describe("document keep", () => {
  // "Keep on this device": the switch on a file's sheet (not for a default kind,
  // which shows it's kept), and the row's mark once the file is on the device.
  // Fictional drawn images only, on the stand-in server and store.

  const LAB = { id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f81", kind: "other", name: "Lab report" } as const;
  const DNR = { id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f82", kind: "directive", name: "DNR 2026" } as const;
  const text = profilePages.text.documents.view;

  const sheet = () => document.querySelector("[role=dialog] [data-document-view]");
  const row = (id: string) => document.querySelector(`[data-document="${id}"]`);
  const mark = (id: string) => row(id)?.querySelector("[data-on-device]") ?? null;

  let run: KeptFilesRun | null = null;
  beforeEach(() => forgetDeviceFiles());
  afterEach(() => {
    run?.stop();
    run = null;
  });

  describe("keeping a file on this device", () => {
    test("the switch lists the file as kept and marks its row; off removes both", async () => {
      await openProfile({ url: appUrls.document(TEST_GROUP.id, LAB.id), documents: [LAB, DNR] });
      run = runKeptFiles(getSync(), TEST_USER.id);
      const keep = page.getByRole("switch", { name: text.keep });
      await expect.element(keep).not.toBeChecked();
      await userEvent.click(keep);
      await expect.element(keep).toBeChecked();
      await run.settled();
      await expect.poll(() => mark(LAB.id) !== null).toBe(true);

      await userEvent.click(keep);
      await expect.element(keep).not.toBeChecked();
      await run.settled();
      await expect.poll(() => mark(LAB.id)).toBeNull();
    });

    test("a default kind shows it's on this device, with no switch", async () => {
      await openProfile({ url: appUrls.document(TEST_GROUP.id, DNR.id), documents: [LAB, DNR] });
      run = runKeptFiles(getSync(), TEST_USER.id);
      await found(() => sheet()?.querySelector("[data-document-on-device]"));
      expect(sheet()?.querySelector("[role=switch]")).toBeNull();
      await run.settled();
      await expect.poll(() => mark(DNR.id) !== null).toBe(true);
    });
  });
});
