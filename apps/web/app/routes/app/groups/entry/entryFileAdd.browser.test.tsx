import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";
import type { DocumentStore, SeededDocument } from "../profile/documentsWorld";

import { MAX_FILE_BYTES, MAX_FILE_SIZE_TEXT } from "@caretook/data/domain";
import { ERRORS } from "@caretook/data/errors";
import { profilePages } from "@caretook/data/i18n";
import { ImagePlus } from "lucide-react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fx, newId, TEST_GROUP, TEST_USER, at, hoursAgo } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import {
  documentHandlers,
  documentRows,
  drawnJpeg,
  newDocumentStore,
  sealDocument,
} from "../profile/documentsWorld";
import { DOCUMENT_ACCEPT } from "../profile/documents/DocumentForm";
import * as entryRoute from "./route";
import * as fileRoute from "./files/view/route";

// Adding a file on a note's or event's page: whoever may change the entry
// gets Add (offline too: profile/documents/documentWaiting) and the band even with no files, its
// compact Add one tap away; the chosen file is added under its own name and lists in the band. A
// refusal is a toast in the profile's words; a refusal from the server (an
// Easy helper on another's note) its message. A rescheduled event's files stay
// as they were, as its notes do: shown, with no Add, Rename or Remove. Fictional drawn
// images only, on the stand-in server.

const G = "/app/groups/:groupId";
const ROUTES: DeviceRoute[] = [
  { path: `${G}/entries/:entryId`, module: entryRoute },
  { path: `${G}/entries/:entryId/files/:documentId`, module: fileRoute },
];

const EVENT = fx.event({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb021",
  title: "Dermatology visit",
  occurredAt: at(),
});
const MY_NOTE = fx.note({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb022",
  title: "My note",
  text: "Rash on the arm.",
  occurredAt: at(),
});
const SOMEONE_ELSE = newId();
const THEIR_NOTE = fx.note({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb023",
  title: "Their note",
  text: "Slept well.",
  createdBy: SOMEONE_ELSE,
});
const MOVED_TO = fx.event({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb024",
  title: "Dermatology visit",
  occurredAt: at(),
});
const MOVED = fx.event({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb025",
  title: "Dermatology visit",
  occurredAt: hoursAgo(24),
  rescheduledTo: MOVED_TO.id,
  cancelledAt: hoursAgo(2),
});
const MOVED_FILE = {
  id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f51",
  kind: "entry",
  entryId: MOVED.id,
  name: "Referral",
} as const satisfies SeededDocument;
const MOVED_TO_FILE = {
  id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f52",
  kind: "entry",
  entryId: MOVED_TO.id,
  name: "Referral",
} as const satisfies SeededDocument;

const band = () => document.querySelector<HTMLElement>("[data-region=files]");
const addButton = () => band()?.querySelector<HTMLButtonElement>("button[data-add-document]") ?? null;
const input = () => band()?.querySelector<HTMLInputElement>("input[type=file]") ?? null;
const sheet = () => document.querySelector("[role=dialog] [data-document-view]");
const removeButton = () => sheet()?.querySelector("[data-remove-document]") ?? null;

/** `serverRole`: the role the server answers for, when the device hasn't heard of a change yet. */
const open = async (
  entry: { id: string },
  {
    role = "owner",
    serverRole = role,
    connected = true,
    seeds = [],
    url = appUrls.entry(TEST_GROUP.id, entry.id),
  }: {
    role?: string;
    serverRole?: string;
    connected?: boolean;
    seeds?: SeededDocument[];
    url?: string;
  } = {},
) => {
  const store = newDocumentStore();
  for (const seed of seeds) store.documents.push(await sealDocument(store, seed));
  store.entries = [
    { id: EVENT.id, createdBy: TEST_USER.id },
    { id: MY_NOTE.id, createdBy: TEST_USER.id },
    { id: THEIR_NOTE.id, createdBy: SOMEONE_ELSE },
    { id: MOVED.id, createdBy: TEST_USER.id },
    { id: MOVED_TO.id, createdBy: TEST_USER.id },
  ];
  const calls = apiCalls();
  let push = async () => {};
  const device = await renderWithDevice({
    route: ROUTES,
    url,
    role: role as GroupRole,
    connected,
    fixtures: [EVENT, MY_NOTE, THEIR_NOTE, MOVED, MOVED_TO, documentRows(store, role as GroupRole)],
    api: calls.record(documentHandlers(store, serverRole as GroupRole, () => push())),
  });
  push = () => device.sync(documentRows(store, role as GroupRole));
  return { ...device, store, calls };
};

/** Put `file` in the band's picker, as choosing it does. */
const pick = async (file: File) => {
  const field = await found(input);
  const chosen = new DataTransfer();
  chosen.items.add(file);
  field.files = chosen.files;
  field.dispatchEvent(new Event("change", { bubbles: true }));
};

describe("the stand-in file store", () => {
  // A test can end with a preview's `links` call on its way, answered once the next device is open.
  test("an earlier test's late answer doesn't take this test's uploads", async () => {
    const handlers = (store: DocumentStore) => documentHandlers(store, "owner", () => Promise.resolve());
    handlers(newDocumentStore())["documents.links"]({ id: newId() });
    const mine = handlers(newDocumentStore());
    const file = { id: newId(), kind: "entry", entryId: EVENT.id, name: "Rash", mime: "image/jpeg" };
    const begun = mine["documents.begin"]({ ...file, fileBytes: 3, previewBytes: null, wrappedKey: "key" });
    if (begun instanceof Response) throw new Error("The stand-in refused the file");
    await fetch(begun.fileUploadUrl, { method: "PUT", body: new Uint8Array(3) });
    expect(await mine["documents.confirm"]({ id: file.id })).toMatchObject({ state: "ready" });
  });
});

describe("adding a file to an entry", () => {
  test("a writer adds a photo to an event: it lists in the band under its file name", async () => {
    const device = await open(EVENT);
    await found(band);
    await pick(new File([await drawnJpeg(640, 400)], "rash.jpg", { type: "image/jpeg" }));
    const row = await found(() => band()?.querySelector("[data-document]"));
    expect(row.querySelector("[data-document-name]")?.textContent).toBe("rash.jpg");
    expect(row.querySelector("[data-document-kind-label]")).toBeNull();
    expect(device.calls.of("documents.begin")).toMatchObject([{ kind: "entry", entryId: EVENT.id }]);
    expect(device.store.documents).toMatchObject([{ kind: "entry", entryId: EVENT.id, state: "ready" }]);
  });

  test("Add reads Add Image with the editor's add-image icon, opens the picker and adds the chosen file", async () => {
    const device = await open(EVENT);
    const add = await found(addButton);
    expect(add.getAttribute("aria-label")).toBe("Add Image");
    // The notes editor's toolbar, mounting once the editor exists, has an Add Image too: press the band's.
    const press = page.elementLocator(await found(band)).getByLabelText("Add Image", { exact: true });
    await expect.element(add).toBeVisible();
    const icon = document.createElement("div");
    icon.innerHTML = renderToStaticMarkup(createElement(ImagePlus));
    expect(add.querySelector("svg")?.innerHTML).toBe(icon.querySelector("svg")?.innerHTML);
    const field = await found(input);
    expect(field.accept).toBe(DOCUMENT_ACCEPT);
    let opened = 0;
    field.addEventListener("click", (e) => {
      e.preventDefault();
      opened += 1;
    });
    await found(() => document.querySelector("[data-add-photo]"));
    await userEvent.click(press);
    expect(opened).toBe(1);
    await pick(new File([await drawnJpeg(640, 400)], "scan.jpg", { type: "image/jpeg" }));
    await found(() => band()?.querySelector("[data-document]"));
    expect(device.store.documents).toMatchObject([{ kind: "entry", entryId: EVENT.id, state: "ready" }]);
  });

  test("an Easy helper has Add on their own note", async () => {
    await open(MY_NOTE, { role: "easy_helper" });
    await found(addButton);
  });

  test("an Easy helper adds a file to their own note", async () => {
    const device = await open(MY_NOTE, { role: "easy_helper" });
    await pick(new File([await drawnJpeg(640, 400)], "arm.jpg", { type: "image/jpeg" }));
    await found(() => band()?.querySelector("[data-document]"));
    expect(device.store.documents).toMatchObject([{ kind: "entry", entryId: MY_NOTE.id, state: "ready" }]);
  });

  test("a caretaker made an Easy helper, the device not yet told, is refused a file on another's note", async () => {
    const device = await open(THEIR_NOTE, { role: "caretaker", serverRole: "easy_helper" });
    await pick(new File([await drawnJpeg(640, 400)], "arm.jpg", { type: "image/jpeg" }));
    await found(() =>
      [...document.querySelectorAll("[role=alertdialog], [role=alert], [role=status]")].find((el) =>
        el.textContent?.includes(ERRORS["documentService:notAllowed"].message),
      ),
    );
    expect(device.calls.of("documents.begin")).toMatchObject([{ kind: "entry", entryId: THEIR_NOTE.id }]);
    expect(device.store.documents).toEqual([]);
    expect(band()?.querySelector("[data-document]")).toBeNull();
    await userEvent.click(document.body);
  });

  test("an Easy helper has no Files band on another's note", async () => {
    await open(THEIR_NOTE, { role: "easy_helper" });
    await found(() => document.querySelector("[data-region=title]"));
    expect(band()).toBeNull();
  });

  test("a viewer has no Add, and no band on a note with no files", async () => {
    await open(MY_NOTE, { role: "viewer" });
    await found(() => document.querySelector("[data-region=title]"));
    expect(band()).toBeNull();
  });

  test("a writer sees a rescheduled event's files, with no Add", async () => {
    await open(MOVED, { seeds: [MOVED_FILE] });
    await found(() => band()?.querySelector(`[data-document="${MOVED_FILE.id}"]`));
    expect(addButton()).toBeNull();
    expect(input()).toBeNull();
  });

  test("the event a visit moved to offers Add", async () => {
    await open(MOVED_TO);
    await found(addButton);
  });

  test("a writer opens a rescheduled event's file and sees it, with no Rename or Remove", async () => {
    await open(MOVED, {
      seeds: [MOVED_FILE],
      url: appUrls.entryFile(TEST_GROUP.id, MOVED.id, MOVED_FILE.id),
    });
    await found(() => sheet()?.querySelector("img[data-document-image]"));
    expect(removeButton()).toBeNull();
    expect(sheet()?.querySelector("[data-rename-document]")).toBeNull();
  });

  test("on the event a visit moved to, a writer's opened file offers Remove", async () => {
    await open(MOVED_TO, {
      seeds: [MOVED_TO_FILE],
      url: appUrls.entryFile(TEST_GROUP.id, MOVED_TO.id, MOVED_TO_FILE.id),
    });
    await found(removeButton);
  });

  test("a file over the limit is refused in the profile's words, with nothing sent", async () => {
    const device = await open(EVENT);
    const big = new Uint8Array(MAX_FILE_BYTES + 1);
    big.set(new TextEncoder().encode("%PDF-1.4\n"));
    await pick(new File([big], "scan.pdf", { type: "application/pdf" }));
    await found(() =>
      [...document.querySelectorAll("[role=alertdialog], [role=alert], [role=status]")].find((el) =>
        el.textContent?.includes(
          profilePages.text.documents.refused.tooLarge.replace("{{maxFileSize}}", MAX_FILE_SIZE_TEXT),
        ),
      ),
    );
    expect(device.calls.of("documents.begin")).toEqual([]);
    await userEvent.click(document.body);
  });
});
