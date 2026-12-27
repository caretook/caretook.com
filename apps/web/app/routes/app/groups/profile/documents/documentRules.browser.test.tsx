import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test, afterEach, beforeEach } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { recipientDocumentText, TEST_GROUP, TEST_USER } from "../../../../../../test/fixtures";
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

describe("the text read from a file", () => {
  const PAPER = { id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f91", kind: "other", name: "Visit report" } as const;
  const text = profilePages.text.documents.view;
  const read = () => document.querySelector<HTMLDetailsElement>("[role=dialog] [data-document-text]");
  const words = () => read()?.querySelector("[data-document-words]");
  const part = () => read()?.querySelector("[data-document-text-part]")?.textContent;

  test("nothing without one; then it stands closed under the file, and says when it is a part", async () => {
    const device = await openProfile({ url: appUrls.document(TEST_GROUP.id, PAPER.id), documents: [PAPER] });
    await found(() => document.querySelector("[role=dialog] [data-document-image]"));
    expect(read()).toBeNull();

    const row = { id: PAPER.id, text: "Rest at home.", pages: 34, pagesRead: 20 };
    await device.sync(recipientDocumentText(row));
    await expect.poll(() => read()?.open).toBe(false);
    await userEvent.click(page.getByText(text.readText));
    await expect.element(words() as HTMLElement).toBeVisible();
    expect(words()?.textContent).toBe("Rest at home.");
    expect(part()).toBe("20 of its 34 pages were read.");

    await device.sync(recipientDocumentText({ ...row, pages: 2, pagesRead: 2 }));
    await expect.poll(part).toBeUndefined();
    await device.sync(recipientDocumentText({ ...row, pages: 2, pagesRead: 2, cut: 1 }));
    await expect.poll(part).toBe(text.textCut);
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
