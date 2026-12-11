import type { DeviceRoute } from "../../../../../../test/device";
import type { ProfileDevice } from "../profileWorld";

import { GROUP_STORAGE_LIMIT } from "@caretook/data/domain";
import { profilePages } from "@caretook/data/i18n";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { forgetDeviceFiles, waitingFile } from "~/lib/documents/deviceFiles";
import { drainOutbox } from "~/lib/documents/uploadOutbox";
import { getSync } from "~/lib/sync/index";
import { apiCalls } from "../../../../../../test/api";
import { renderWithDevice } from "../../../../../../test/device";
import { at, fx, TEST_GROUP, TEST_USER } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import * as entryRoute from "../../entry/route";
import { documentHandlers, documentRows, drawnJpeg, newDocumentStore, sealDocument } from "../documentsWorld";
import { openProfile, rowsFor } from "../profileWorld";

// Files added with no connection, on screen: the profile's Add sheet and a
// note's Files band both save offline, and the file shows at once as a row
// waiting to upload (its preview from this device); back online it becomes the
// ordinary row, the waiting one staying until then. A refused one says why and offers Remove, whose Undo brings it
// back. (A photo placed inside a note stays online only: entryPhotos.)
// Fictional drawn images only, on the stand-in server and store.

const text = profilePages.text.documents;
const NOTE = fx.note({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb0a1",
  title: "Fictional clinic visit",
  text: "Swelling went down.",
  occurredAt: at(),
});

let online = true;
beforeEach(async () => {
  online = true;
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
  await forgetDeviceFiles();
});
afterEach(async () => {
  delete (navigator as { onLine?: boolean }).onLine;
  await forgetDeviceFiles();
});

const section = () => document.querySelector<HTMLElement>("[data-section=documents]");
const band = () => document.querySelector<HTMLElement>("[data-region=files]");
/** The first waiting row inside `within`'s element, if both are there. */
const waitingRow = (within: () => HTMLElement | null) =>
  within()?.querySelector<HTMLElement>("[data-waiting-document]") ?? null;

/** Put `file` in the file input under `within`, as choosing it does. */
const pick = async (input: () => HTMLInputElement | null | undefined, file: File) => {
  const field = await found(input);
  const chosen = new DataTransfer();
  chosen.items.add(file);
  field.files = chosen.files;
  field.dispatchEvent(new Event("change", { bubbles: true }));
};

const photo = async (name: string) => new File([await drawnJpeg(640, 400)], name, { type: "image/jpeg" });

describe("a file added offline", () => {
  test("on the profile: Save works offline, the row waits with its preview until its ready row syncs down, and uploads once", async () => {
    online = false;
    // The server confirms without syncing the row down, until `arrive`.
    const held: { device?: ProfileDevice } = {};
    const device = await openProfile({
      url: appUrls.newDocument(TEST_GROUP.id),
      connected: false,
      api: {
        "documents.confirm": (input: unknown) => {
          const stored = held.device?.server.documents.documents.find(
            (d) => d.id === (input as { id: string }).id,
          );
          if (stored) stored.state = "ready";
          return null;
        },
      },
    });
    held.device = device;
    const arrive = () => device.sync(rowsFor(device.server, "owner"));
    await pick(
      () => document.querySelector<HTMLInputElement>("[data-document-form] input[type=file]"),
      await photo("card.jpg"),
    );
    await userEvent.click(page.getByRole("radio", { name: text.kinds.insurance }));
    await userEvent.click(page.getByRole("button", { name: "Save" }));

    const row = await found(() => waitingRow(section));
    expect(row.dataset.waitingState).toBe("waiting");
    expect(row.querySelector("[data-document-name]")?.textContent).toBe(text.kinds.insurance);
    await found(() => row.querySelector("img[data-document-preview]"));
    expect(device.calls.of("documents.begin")).toEqual([]);
    expect(section()?.querySelector("[data-no-documents]")).toBeNull();

    const id = row.dataset.waitingDocument ?? "";
    const rowsOf = () =>
      section()?.querySelectorAll(`[data-document="${id}"], [data-waiting-document="${id}"]`).length;
    online = true;
    device.connect(true);
    await drainOutbox(getSync(), TEST_USER.id);
    expect(device.calls.of("documents.confirm")).toHaveLength(1);
    // Uploaded, its row not here yet: it still shows, and a drain meanwhile doesn't upload it again.
    await drainOutbox(getSync(), TEST_USER.id);
    expect(waitingRow(section)?.dataset.waitingDocument).toBe(id);
    expect(rowsOf()).toBe(1);

    await arrive();
    await found(() => section()?.querySelector(`[data-document="${id}"]`));
    await expect.poll(() => waitingRow(section)).toBeNull();
    expect(rowsOf()).toBe(1);
    await drainOutbox(getSync(), TEST_USER.id);
    expect(await waitingFile(TEST_USER.id, id)).toBeNull();
    expect(device.calls.of("documents.begin")).toHaveLength(1);
  });

  test("on a note: Add works offline; refused, the row says why, Remove takes it away and Undo brings it back", async () => {
    online = false;
    const store = newDocumentStore();
    store.entries = [{ id: NOTE.id, createdBy: TEST_USER.id }];
    const calls = apiCalls();
    let push = async () => {};
    const device = await renderWithDevice({
      route: [{ path: "/app/groups/:groupId/entries/:entryId", module: entryRoute } satisfies DeviceRoute],
      url: appUrls.entry(TEST_GROUP.id, NOTE.id),
      role: "owner",
      fixtures: [NOTE],
      api: calls.record(documentHandlers(store, "owner", () => push())),
    });
    push = () => device.sync(documentRows(store, "owner"));

    await pick(
      () => band()?.querySelector<HTMLInputElement>("input[type=file]"),
      await photo("swelling.jpg"),
    );
    const row = await found(() => waitingRow(band));
    expect(row.dataset.waitingState).toBe("waiting");
    expect(row.querySelector("[data-document-name]")?.textContent).toBe("swelling.jpg");
    expect(calls.of("documents.begin")).toEqual([]);

    // The group's storage fills up before it's back online.
    const archive = await sealDocument(store, { kind: "other", name: "Fictional archive" });
    store.documents.push({ ...archive, fileBytes: GROUP_STORAGE_LIMIT });
    online = true;
    await drainOutbox(getSync(), TEST_USER.id);
    await expect.poll(() => waitingRow(band)?.dataset.waitingState).toBe("refused");
    expect(band()?.querySelector("[data-waiting-status]")?.textContent).toBe(text.waiting.refused.groupFull);

    // The band starts closed: open it to reach the row's remove.
    await userEvent.click(await found(() => band()?.querySelector<HTMLElement>("[data-section-toggle]")));
    await userEvent.click(
      page.getByRole("button", { name: text.waiting.removeLabel.replace("{{name}}", "swelling.jpg") }),
    );
    await expect.poll(() => waitingRow(band)).toBeNull();
    const label = profilePages.text.undo.documentRemoved.replace("{{name}}", "swelling.jpg");
    await userEvent.click(
      page.getByRole("alertdialog", { name: label }).getByRole("button", { name: "Undo" }),
    );
    await expect.poll(() => waitingRow(band)?.dataset.waitingState).toBe("refused");
  });

  test("offline, the profile's Add shows for a writer and opens the add sheet", async () => {
    online = false;
    await openProfile({ connected: false });
    const add = await found(() => section()?.querySelector<HTMLElement>("[data-add-document]"));
    await userEvent.click(add);
    await found(() => document.querySelector("[data-document-form] input[type=file]"));
  });
});
