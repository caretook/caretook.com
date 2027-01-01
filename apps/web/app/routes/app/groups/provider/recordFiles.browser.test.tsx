import type { FileNoteSubject, FileOwner } from "@caretook/data/domain";
import type { DeviceRoute } from "../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../test/fixtures";
import type { SeededDocument } from "../profile/documentsWorld";

import { encodeNoteDoc, NOTE_FRAGMENT, NOTE_PHOTO_NODE, noteText } from "@caretook/data/domain";
import { profilePages } from "@caretook/data/i18n";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as Y from "yjs";
import { appUrls } from "~/lib/app-shell/appUrls";
import { forgetDeviceFiles } from "~/lib/documents/deviceFiles";
import { drainOutbox } from "~/lib/documents/uploadOutbox";
import { getSync } from "~/lib/sync";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, newId, TEST_GROUP, TEST_USER, todo } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import * as medicationRoute from "../medication/route";
import * as periodRoute from "../period/route";
import {
  documentHandlers,
  documentRows,
  drawnJpeg,
  newDocumentStore,
  sealDocument,
  tinyPdf,
} from "../profile/documentsWorld";
import * as todoRoute from "../todo/route";
import * as fileRoute from "./files/view/route";
import * as providerRoute from "./route";

// The files of the four records with notes (a provider, a medication, a care
// period, a todo): the notes' add-photo places one and lists it in the page's
// Files, which takes PDFs too; each opens in its sheet over the page.
// Fictional drawn images only, on the stand-in server and store.

const G = "/app/groups/:groupId";
const PROVIDER = fx.provider({ name: "Dr. Imogen Vale" });
const MEDICATION = fx.medication({ name: "Zinc", strength: "50 mg" });
const PERIOD = fx.period({ type: "home" });
const TODO = todo({ title: "Pick up the walker" });

const RECORDS = [
  { subject: "provider", record: PROVIDER, path: "contacts/:providerId", module: providerRoute },
  { subject: "medication", record: MEDICATION, path: "medications/:medicationId", module: medicationRoute },
  { subject: "carePeriod", record: PERIOD, path: "periods/:periodId", module: periodRoute },
  { subject: "todo", record: TODO, path: "todos/:todoId", module: todoRoute },
] as const satisfies readonly (Omit<DeviceRoute, "path"> & {
  subject: FileNoteSubject;
  record: { id: string };
  path: string;
})[];
const ROUTES: DeviceRoute[] = RECORDS.flatMap(({ path, module }) => [
  // Its own not-found, under the test's location probe.
  { path: `${G}/${path}`, module: { ...module, ErrorBoundary: () => <p data-page-missing="" /> } },
  { path: `${G}/${path}/files/:documentId`, module: fileRoute },
]);
const ownerOf = ({ subject, record }: (typeof RECORDS)[number]) =>
  ({ noteOf: { subject, id: record.id } }) satisfies FileOwner;
const ON_PROVIDER = ownerOf(RECORDS[0]);
const pageUrl = (owner: FileOwner) => appUrls.fileOwner(TEST_GROUP.id, owner);

const open = async (
  url: string,
  {
    role = "caretaker",
    seeds = [],
    fixtures = [PROVIDER, MEDICATION, PERIOD, TODO],
  }: { role?: GroupRole; seeds?: SeededDocument[]; fixtures?: Fixtures } = {},
) => {
  const store = newDocumentStore();
  for (const seed of seeds) store.documents.push(await sealDocument(store, seed));
  let push = async () => {};
  const device = await renderWithDevice({
    route: ROUTES,
    url,
    role,
    connected: true,
    fixtures: [fixtures, documentRows(store, role)],
    api: documentHandlers(store, role, () => push()),
  });
  push = () => device.sync(documentRows(store, role));
  return { ...device, store };
};

/** A record's notes: a line of text, then the photo `id`. */
const notesWithPhoto = (subject: FileNoteSubject, ownerId: string, id: string) => {
  const doc = new Y.Doc();
  const text = new Y.XmlText();
  const paragraph = new Y.XmlElement("paragraph");
  paragraph.push([text]);
  const photo = new Y.XmlElement(NOTE_PHOTO_NODE);
  doc.getXmlFragment(NOTE_FRAGMENT).push([paragraph, photo]);
  text.insert(0, "Ask at the side door.");
  photo.setAttribute("id", id);
  return fx.document({ ownerId, subject, text: noteText(doc), snapshot: encodeNoteDoc(doc) });
};

const band = () => document.querySelector<HTMLElement>("main [data-region=files]");
const listed = () =>
  [...(band()?.querySelectorAll("[data-document]") ?? [])].map((row) => row.getAttribute("data-document"));
const toggle = () => band()?.querySelector<HTMLButtonElement>("[data-section-toggle]") ?? null;
const sheet = () => document.querySelector("[role=dialog] [data-document-view]");
/** The notes' drawn photos (decrypted and loaded), by file id. */
const drawn = () =>
  [...document.querySelectorAll<HTMLImageElement>(".ProseMirror img[data-note-photo-preview]")]
    .filter((img) => img.complete && img.naturalWidth > 0)
    .map((img) => img.dataset.notePhoto);

/** Choosing `file` in the phone's picker, once `input`'s button opens it. */
const picks = (input: HTMLInputElement, file: File) =>
  vi.spyOn(input, "click").mockImplementation(() => {
    const chosen = new DataTransfer();
    chosen.items.add(file);
    input.files = chosen.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });

describe.each(RECORDS)("a $subject's page", (record) => {
  const owner = ownerOf(record);

  test("a writer places a photo in the notes: it shows there and in Files, and opens in its sheet", async () => {
    const device = await open(pageUrl(owner));
    const input = await found(() => document.querySelector<HTMLInputElement>("input[data-photo-input]"));
    picks(input, new File([await drawnJpeg(640, 400)], "door.jpg", { type: "image/jpeg" }));
    await userEvent.click(await found(() => document.querySelector("[data-add-photo]")));
    await waitUntil(() => drawn().length === 1, "the photo's preview in the notes");
    const [id = ""] = drawn();
    // The notes' own change reaches the server first, then the file.
    await expect.poll(() => device.queued()).not.toEqual([]);
    await device.db.powersync.execute("DELETE FROM ps_crud");
    await drainOutbox(getSync(), TEST_USER.id);
    await expect
      .poll(() => device.store.documents)
      .toMatchObject([{ id, kind: "note", noteOf: owner.noteOf }]);
    await expect.poll(listed).toEqual([id]);
    await userEvent.click(await found(() => document.querySelector(`[data-note-photo-link="${id}"]`)));
    await found(sheet);
    expect(device.location()).toBe(appUrls.ownerFile(TEST_GROUP.id, owner, id));
  });

  test("a viewer sees the photo in the notes and in Files, with no way to add or remove one", async () => {
    const id = newId();
    await open(pageUrl(owner), {
      role: "viewer",
      seeds: [{ id, kind: "note", noteOf: owner.noteOf, name: "Side door" }],
      fixtures: [record.record, notesWithPhoto(record.subject, record.record.id, id)],
    });
    await waitUntil(() => drawn().length === 1, "the photo's preview in the notes");
    expect(listed()).toEqual([id]);
    expect(document.querySelector("[data-add-photo], [data-add-document]")).toBeNull();
    await userEvent.click(await found(() => document.querySelector(`[data-note-photo-link="${id}"]`)));
    await found(sheet);
    expect(document.querySelector("[data-remove-document]")).toBeNull();
  });
});

describe("with no connection", () => {
  let online = false;
  beforeEach(async () => {
    online = false;
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
    await forgetDeviceFiles();
  });
  afterEach(async () => {
    delete (navigator as { onLine?: boolean }).onLine;
    await forgetDeviceFiles();
  });

  test("a photo alone in a provider's notes shows at once, saves the notes, and uploads later", async () => {
    const device = await open(pageUrl(ON_PROVIDER));
    const input = await found(() => document.querySelector<HTMLInputElement>("input[data-photo-input]"));
    picks(input, new File([await drawnJpeg(640, 400)], "door.jpg", { type: "image/jpeg" }));
    await userEvent.click(await found(() => document.querySelector("[data-add-photo]")));
    await waitUntil(() => drawn().length === 1, "the photo's preview in the notes");
    const [id = ""] = drawn();
    await expect
      .poll(() => device.query("SELECT id FROM note_document WHERE provider_id = ?", [PROVIDER.id]))
      .toHaveLength(1);

    // The notes reach the server first, then the file.
    await device.db.powersync.execute("DELETE FROM ps_crud");
    online = true;
    await drainOutbox(getSync(), TEST_USER.id);
    await found(() => document.querySelector(`[data-note-photo-link="${id}"]`));
    expect(device.store.documents).toMatchObject([{ id, noteOf: ON_PROVIDER.noteOf, state: "ready" }]);
  });
});

describe("a provider's Files", () => {
  test("a PDF added there opens in its sheet, and closing returns to the page with Files open", async () => {
    const device = await open(pageUrl(ON_PROVIDER));
    const input = await found(() => band()?.querySelector<HTMLInputElement>("input[data-file-input]"));
    picks(input, new File([tinyPdf()], "directions.pdf", { type: "application/pdf" }));
    await userEvent.click(await found(() => band()?.querySelector("[data-add-document]")));
    await userEvent.click(await found(toggle));
    await userEvent.click(await found(() => band()?.querySelector("[data-document] a")));
    await found(sheet);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => !sheet() && device.location()).toBe(pageUrl(ON_PROVIDER));
    await expect.poll(() => toggle()?.getAttribute("aria-expanded")).toBe("true");
    expect(listed()).toHaveLength(1);
  });

  test("a photo taken out of the notes stays in Files, where Remove has Undo", async () => {
    const id = newId();
    const device = await open(pageUrl(ON_PROVIDER), {
      seeds: [{ id, kind: "note", noteOf: ON_PROVIDER.noteOf, name: "Side door" }],
      fixtures: [PROVIDER, notesWithPhoto("provider", PROVIDER.id, id)],
    });
    await waitUntil(() => drawn().length === 1, "the photo's preview in the notes");
    (await found(() => document.querySelector<HTMLElement>(".ProseMirror"))).focus();
    await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}{Backspace}");
    await expect.poll(() => document.querySelector(".ProseMirror [data-note-photo]")).toBeNull();
    expect(listed()).toEqual([id]);

    await userEvent.click(await found(toggle));
    await userEvent.click(await found(() => band()?.querySelector("[data-document] a")));
    await found(sheet);
    await userEvent.click(page.getByRole("button", { name: profilePages.text.documents.view.remove }));
    await expect.poll(() => !sheet() && listed()).toEqual([]);
    const label = profilePages.text.undo.documentRemoved.replace("{{name}}", "Side door");
    await userEvent.click(
      page.getByRole("alertdialog", { name: label }).getByRole("button", { name: "Undo" }),
    );
    await expect.poll(listed).toEqual([id]);
    expect(device.store.documents[0]?.deletedAt).toBeNull();
  });

  test("a file's address once its provider is deleted lands on the provider's page", async () => {
    const id = newId();
    const device = await open(appUrls.ownerFile(TEST_GROUP.id, ON_PROVIDER, id), {
      seeds: [{ id, kind: "note", noteOf: ON_PROVIDER.noteOf }],
      fixtures: [fx.provider({ id: PROVIDER.id, name: "Dr. Imogen Vale", deletedAt: at() })],
    });
    await found(() => document.querySelector("[data-page-missing]"));
    expect(device.location()).toBe(pageUrl(ON_PROVIDER));
  });
});
