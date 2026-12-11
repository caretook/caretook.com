import { profilePages } from "@caretook/data/i18n";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { forgetDeviceFiles } from "~/lib/documents/deviceFiles";
import { runKeptFiles, type KeptFilesRun } from "~/lib/documents/keptFiles";
import { getSync } from "~/lib/sync/index";
import { TEST_GROUP, TEST_USER } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { openProfile } from "../profileWorld";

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
