import type { DeviceRoute } from "../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../test/fixtures";
import type { SeededDocument } from "../profile/documentsWorld";

import { entryMembers, entrySections, profilePages } from "@caretook/data/i18n";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { forgetDeviceFiles, wait } from "~/lib/documents/deviceFiles";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fx, hoursAgo, TEST_GROUP, TEST_USER, at } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import {
  documentHandlers,
  documentRows,
  drawnJpeg,
  newDocumentStore,
  sealDocument,
} from "../profile/documentsWorld";
import * as entryRoute from "./route";
import * as fileRoute from "./files/view/route";

// A note's or event's Files band: the documents list's display on the entry
// page (right after People, always starting closed: with its stack, with only
// waiting files; empty, a writer's is no toggle but None and a compact Add), each file opening the profile's document sheet over the same server
// rules. Writers remove with Undo; a viewer opens and sees no Remove. A note
// with no files has no band for someone who can't add, and another entry's file isn't shown. Fictional
// drawn images only, on the stand-in server and store.

const G = "/app/groups/:groupId";
const ROUTES: DeviceRoute[] = [
  { path: `${G}/entries/:entryId`, module: entryRoute },
  { path: `${G}/entries/:entryId/files/:documentId`, module: fileRoute },
];

const NOTE = fx.note({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb011",
  title: "Call with the pharmacy",
  text: "They're out until Thursday.",
  occurredAt: at(),
});
const OTHER_NOTE = fx.note({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb012",
  title: "Slept well",
  text: "Fine.",
});
const FILE = {
  id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f21",
  kind: "entry",
  entryId: NOTE.id,
  name: "Lab report",
} as const satisfies SeededDocument;
const ELSEWHERE = {
  id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f22",
  kind: "entry",
  entryId: OTHER_NOTE.id,
  name: "Rash photo",
} as const satisfies SeededDocument;

const entryUrl = (id: string) => appUrls.entry(TEST_GROUP.id, id);
const band = () => document.querySelector<HTMLElement>("[data-region=files]");
const rowOf = (id: string) => band()?.querySelector(`[data-document="${id}"]`);
const sheet = () => document.querySelector("[role=dialog] [data-document-view]");

const toggle = () => band()?.querySelector<HTMLButtonElement>("[data-section-toggle]") ?? null;
/** Open the closed band with a tap on its heading. */
const openBand = async () => {
  const button = await found(toggle);
  if (button.getAttribute("aria-expanded") !== "true") await userEvent.click(button);
  await expect.poll(() => toggle()?.getAttribute("aria-expanded")).toBe("true");
};

const open = async (
  seeds: SeededDocument[],
  { role = "owner", url = entryUrl(NOTE.id), fixtures = [] as Fixtures } = {},
) => {
  const store = newDocumentStore();
  for (const seed of seeds) store.documents.push(await sealDocument(store, seed));
  const calls = apiCalls();
  let push = async () => {};
  const device = await renderWithDevice({
    route: ROUTES,
    url,
    role: role as GroupRole,
    connected: true,
    fixtures: [fixtures, NOTE, OTHER_NOTE, documentRows(store, role as GroupRole)],
    api: calls.record(documentHandlers(store, role as GroupRole, () => push())),
  });
  push = () => device.sync(documentRows(store, role as GroupRole));
  return { ...device, store };
};

const MANY = ["31", "32", "33", "34"].map((n, i): SeededDocument => ({
  id: `6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f${n}`,
  kind: "entry",
  entryId: NOTE.id,
  name: `Page ${i + 1}`,
  ...(i === 3 ? { mime: "application/pdf" as const } : {}),
}));

describe("an entry's Files band", () => {
  test("it comes right after People and before the editor, starts closed with three small previews and the count, and a tap opens the list", async () => {
    await open(MANY);
    const files = await found(band);
    const header = document.querySelector("main header");
    const regions = [...(header?.querySelectorAll("section[data-region]") ?? [])].map((s) =>
      s.getAttribute("data-region"),
    );
    expect(regions.at(-1)).toBe("files");
    const editor = await found(() => document.querySelector(".ProseMirror"));
    expect(files.compareDocumentPosition(editor)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(toggle()?.getAttribute("aria-expanded")).toBe("false");
    const stack = await found(() => files.querySelector("[data-section-summary] [data-file-stack]"));
    expect(stack.querySelectorAll("[data-stack-preview]")).toHaveLength(3);
    expect(stack.querySelector("[data-file-count]")?.textContent).toBe("4");
    expect(stack.querySelector("[role=img]")?.getAttribute("aria-label")).toBeTruthy();
    await openBand();
    expect(files.querySelectorAll("[data-document]")).toHaveLength(4);
  });

  test("a PDF shows as its icon in the stack", async () => {
    const [pdf] = [{ ...MANY[3]!, id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f41" }];
    await open([pdf]);
    const stack = await found(() => band()?.querySelector("[data-file-stack]"));
    expect(stack.querySelector("[data-stack-icon]")).not.toBeNull();
    expect(stack.querySelector("img")).toBeNull();
  });

  test("a viewer sees the note's file, without a kind, and opens it", async () => {
    const device = await open([FILE, ELSEWHERE], { role: "viewer" });
    const link = await found(() => rowOf(FILE.id)?.querySelector("a"));
    await openBand();
    expect(rowOf(ELSEWHERE.id) ?? null).toBeNull();
    expect(band()?.querySelector("[data-document-kind-label]")).toBeNull();
    await userEvent.click(link);
    const img = await found(() => sheet()?.querySelector<HTMLImageElement>("img[data-document-image]"));
    await expect.poll(() => img.complete && img.naturalWidth > 0).toBe(true);
    expect(device.location()).toBe(appUrls.entryFile(TEST_GROUP.id, NOTE.id, FILE.id));
    expect(document.querySelector("[data-remove-document]")).toBeNull();
  });

  test("a note with no files shows no band to someone who can't add", async () => {
    await open([ELSEWHERE], { role: "viewer" });
    await found(() => document.querySelector("[data-region=title]"));
    expect(band()).toBeNull();
  });

  test("a writer's empty band is no toggle: None and a compact Add Image that adds a file, then a closed toggle", async () => {
    const device = await open([]);
    const add = await found(() => band()?.querySelector<HTMLButtonElement>("button[data-add-document]"));
    await found(() => document.querySelector(".ProseMirror"));
    expect(toggle()).toBeNull();
    expect(band()?.textContent).toContain(entrySections.text.files.title);
    expect(band()?.textContent).toContain(entryMembers.text.sections.none);
    expect(add.getAttribute("aria-label")).toBe(entrySections.text.files.add);
    const field = await found(() => band()?.querySelector<HTMLInputElement>("input[type=file]"));
    const bytes = await drawnJpeg(640, 400);
    field.addEventListener("click", (e) => {
      e.preventDefault();
      const chosen = new DataTransfer();
      chosen.items.add(new File([bytes], "scan.jpg", { type: "image/jpeg" }));
      field.files = chosen.files;
      field.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await userEvent.click(add);
    // Shown only while closed: the band became a toggle and stayed closed.
    await found(() => band()?.querySelector("[data-section-summary] [data-file-stack]"));
    expect(toggle()?.getAttribute("aria-expanded")).toBe("false");
    expect(device.store.documents).toMatchObject([{ kind: "entry", entryId: NOTE.id, state: "ready" }]);
  });

  test("a writer's Remove takes the file off the band, and Undo brings it back", async () => {
    const device = await open([FILE], { url: appUrls.entryFile(TEST_GROUP.id, NOTE.id, FILE.id) });
    await found(sheet);
    await userEvent.click(page.getByRole("button", { name: profilePages.text.documents.view.remove }));
    await expect.poll(() => !sheet() && device.location()).toBe(entryUrl(NOTE.id));
    await expect.poll(() => rowOf(FILE.id) ?? null).toBeNull();

    const label = profilePages.text.undo.documentRemoved.replace("{{name}}", FILE.name);
    await userEvent.click(
      page.getByRole("alertdialog", { name: label }).getByRole("button", { name: "Undo" }),
    );
    await expect.poll(() => rowOf(FILE.id)).not.toBeNull();
    expect(device.store.documents.find((d) => d.id === FILE.id)?.deletedAt).toBeNull();
  });

  test("another entry's file sent to this entry's URL lands on the entry's page", async () => {
    const device = await open([ELSEWHERE], { url: appUrls.entryFile(TEST_GROUP.id, NOTE.id, ELSEWHERE.id) });
    await expect.poll(() => device.location()).toBe(entryUrl(NOTE.id));
  });

  describe("with a file waiting to upload", () => {
    let online = true;
    beforeEach(async () => {
      online = false;
      Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
      await forgetDeviceFiles();
    });
    afterEach(async () => {
      delete (navigator as { onLine?: boolean }).onLine;
      await forgetDeviceFiles();
    });

    /** A file already waiting on the device for the note, before its page loads. */
    const seedWaiting = async (name: string) => {
      const bytes = (n: number) => crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n)));
      const stored = await wait({
        userId: TEST_USER.id,
        id: crypto.randomUUID(),
        groupId: TEST_GROUP.id,
        mime: "image/jpeg",
        target: { entryId: NOTE.id },
        name,
        file: bytes(64),
        preview: null,
        fileKey: bytes(32),
      });
      expect(stored).toBe(true);
    };

    test("a note with only a waiting file starts closed, and a tap opens it on the waiting row", async () => {
      await seedWaiting("only.jpg");
      await open([]);
      const row = await found(() => band()?.querySelector<HTMLElement>("[data-waiting-document]"));
      expect(toggle()?.getAttribute("aria-expanded")).toBe("false");
      await openBand();
      await expect.element(page.elementLocator(row)).toBeVisible();
    });

    test("a note with a ready file stays closed with its stack, though a file waits", async () => {
      await seedWaiting("later.jpg");
      await open([FILE]);
      await found(() => band()?.querySelector("[data-section-summary] [data-file-stack]"));
      expect(toggle()?.getAttribute("aria-expanded")).toBe("false");
    });
  });
});

describe("an entry's removed files", () => {
  const REMOVED = { ...FILE, deletedAt: hoursAgo(72) };
  const removed = () => document.querySelector<HTMLElement>("[data-removed-toggle]");

  test("an owner brings one back to its note", async () => {
    const device = await open([REMOVED, { ...ELSEWHERE, deletedAt: REMOVED.deletedAt }]);
    await userEvent.click(await found(removed));
    expect(document.querySelectorAll("[data-removed-file]")).toHaveLength(1);
    await userEvent.click(await found(() => document.querySelector<HTMLElement>("[data-restore-file]")));
    await expect.poll(removed).toBeNull();
    expect(device.store.documents.find((d) => d.id === FILE.id)?.deletedAt).toBeNull();
    await openBand();
    await found(() => rowOf(FILE.id));
  });

  test("a rescheduled event, whose files can't change, has no such list", async () => {
    const moved = fx.event({ title: "Checkup", rescheduledTo: OTHER_NOTE.id, cancelledAt: hoursAgo(1) });
    const device = await open([FILE, { ...REMOVED, id: ELSEWHERE.id, entryId: moved.id }], {
      url: entryUrl(moved.id),
      fixtures: [moved],
    });
    await found(() => document.querySelector("main header"));
    await device.settle();
    expect(removed()).toBeNull();
  });

  test("a caretaker has no such list", async () => {
    const device = await open([REMOVED], { role: "caretaker" });
    await found(band);
    await device.settle();
    expect(removed()).toBeNull();
  });
});
