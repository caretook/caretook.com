import type { DeviceRoute } from "../../../../../test/device";
import type { Fixture, GroupRole } from "../../../../../test/fixtures";
import type { DocumentStore } from "../profile/documentsWorld";

import {
  encodeNoteDoc,
  GROUP_STORAGE_LIMIT,
  NOTE_FRAGMENT,
  NOTE_PHOTO_NODE,
  noteText,
} from "@caretook/data/domain";
import { entryWords } from "@caretook/data/i18n";
import { PRINT_PARAM } from "~/lib/live-notes/urls";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import * as Y from "yjs";
import { LiveNotesEditor } from "~/components/notes";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { forgetDeviceFiles, waiting } from "~/lib/documents/deviceFiles";
import { drainOutbox } from "~/lib/documents/uploadOutbox";
import { getSync } from "~/lib/sync";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import {
  documentHandlers,
  documentRows,
  drawnJpeg,
  newDocumentStore,
  sealDocument,
} from "../profile/documentsWorld";
import * as entryRoute from "./route";
import { PRINT_WAIT_MS } from "~/components/print/controls";

// A photo placed in a note's shared text: a writer adds one from the
// toolbar, it shows as its preview where the cursor was and lists
// in the Files band; another editor on the same document shows it too; a
// photo whose file was removed, or isn't on the device, is the photo-icon
// line. A picture marked disturbing shows the warning in its place, in the
// note until Show, in the Files band's stack and rows, and in print as its
// photo line. Placed with no connection it shows from this device until it uploads. Fictional drawn images only, on the stand-in server and store.

const ROUTES: DeviceRoute[] = [{ path: "/app/groups/:groupId/entries/:entryId", module: entryRoute }];
const ADD_PHOTO = entryWords.text.editor.addPhoto;
const TEXT = "Rash on the arm.";

/** A note whose document holds a paragraph, then a photo line for each id. */
const photoNote = (photos: readonly string[]) => {
  const doc = new Y.Doc();
  const text = new Y.XmlText();
  const paragraph = new Y.XmlElement("paragraph");
  paragraph.push([text]);
  const lines = photos.map(() => new Y.XmlElement(NOTE_PHOTO_NODE));
  doc.getXmlFragment(NOTE_FRAGMENT).push([paragraph, ...lines]);
  text.insert(0, TEXT);
  lines.forEach((line, i) => line.setAttribute("id", photos[i]!));
  const note = fx.note({ title: "Arm", occurredAt: at() });
  return [
    note,
    fx.document({ ownerId: note.id, text: noteText(doc), snapshot: encodeNoteDoc(doc) }),
  ] as const;
};

/** The editors' drawn previews (decrypted and loaded), by file id. */
const drawn = (within: ParentNode = document) =>
  [...within.querySelectorAll<HTMLImageElement>(".ProseMirror img[data-note-photo-preview]")]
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
const addButton = () =>
  document.querySelector<HTMLButtonElement>(`[role=toolbar] button[aria-label="${ADD_PHOTO}"]`);

const openNote = async (
  fixtures: Fixture[],
  store: DocumentStore,
  { role = "owner", connected = true, url }: { role?: GroupRole; connected?: boolean; url: string },
) => {
  let push = async () => {};
  const device = await renderWithDevice({
    route: ROUTES,
    url,
    role,
    connected,
    fixtures: [...fixtures, documentRows(store, role)],
    api: documentHandlers(store, role, () => push()),
  });
  push = () => device.sync(documentRows(store, role));
  return device;
};

describe("a photo in the note", () => {
  test("a writer adds one at the cursor: the note shows its preview, and the Files band lists it", async () => {
    const [note, doc] = photoNote([]);
    const store = newDocumentStore();
    const device = await openNote([note, doc], store, { url: appUrls.entry(TEST_GROUP.id, note.id) });
    const paragraph = await found(() => document.querySelector(".ProseMirror p"));
    // The cursor at the start of the text: the photo goes there, before it.
    (document.querySelector(".ProseMirror") as HTMLElement).focus();
    getSelection()?.collapse(paragraph.firstChild, 0);
    const input = await found(() => document.querySelector<HTMLInputElement>("input[data-photo-input]"));
    const photo = new File([await drawnJpeg(640, 400)], "arm.jpg", { type: "image/jpeg" });
    picks(input, photo);
    await userEvent.click(await found(addButton));
    await waitUntil(() => drawn().length === 1, "the photo's preview in the note");
    const [id] = drawn();
    // The note's own change reaches the server first, then the file.
    await expect.poll(() => device.queued()).not.toEqual([]);
    await device.db.powersync.execute("DELETE FROM ps_crud");
    await drainOutbox(getSync(), TEST_USER.id);
    await expect
      .poll(() => store.documents)
      .toMatchObject([{ id, kind: "entry", entryId: note.id, name: "arm.jpg", state: "ready" }]);
    const listed = () => [...document.querySelectorAll("[data-region=files] [data-document]")];
    await expect.poll(() => listed().map((row) => row.getAttribute("data-document"))).toEqual([id]);
    const shown = await found(() => document.querySelector(`.ProseMirror img[data-note-photo="${id}"]`));
    const text = await found(() => document.querySelector(".ProseMirror p"));
    expect(shown.compareDocumentPosition(text)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  test("a photo whose file was removed, or isn't on the device, is the photo-icon line", async () => {
    const [kept, removed, missing] = [
      "5b2e8c10-4d3a-4f6b-9c21-0a1b2c3d4e51",
      "5b2e8c10-4d3a-4f6b-9c21-0a1b2c3d4e52",
      "5b2e8c10-4d3a-4f6b-9c21-0a1b2c3d4e53",
    ];
    const [note, doc] = photoNote([kept, removed, missing]);
    const store = newDocumentStore();
    store.documents.push(
      await sealDocument(store, { id: kept, kind: "entry", entryId: note.id, name: "Arm" }),
      await sealDocument(store, {
        id: removed,
        kind: "entry",
        entryId: note.id,
        name: "Arm, earlier",
        deletedAt: at(),
      }),
    );
    await openNote([note, doc], store, { role: "viewer", url: appUrls.entry(TEST_GROUP.id, note.id) });
    await waitUntil(() => drawn().length === 1, "the kept photo's preview");
    expect(drawn()).toEqual([kept]);
    const lines = [...document.querySelectorAll(".ProseMirror p[data-note-photo]")];
    expect(lines.map((line) => line.getAttribute("data-note-photo"))).toEqual([removed, missing]);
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

    /** A note a photo was just placed in, offline: its preview shows. */
    const placedOffline = async () => {
      const [note, doc] = photoNote([]);
      const store = newDocumentStore();
      const device = await openNote([note, doc], store, {
        connected: false,
        url: appUrls.entry(TEST_GROUP.id, note.id),
      });
      const input = await found(() => document.querySelector<HTMLInputElement>("input[data-photo-input]"));
      picks(input, new File([await drawnJpeg(640, 400)], "arm.jpg", { type: "image/jpeg" }));
      await userEvent.click(await found(addButton));
      await waitUntil(() => drawn().length === 1, "the photo's preview in the note");
      const [id = ""] = drawn();
      const queued = () => device.query<{ id: number }>("SELECT id FROM ps_crud", []);
      await expect.poll(async () => (await queued()).length).toBeGreaterThan(0);
      /** Back online: the note's change reaches the server, then the outbox drains. */
      const reconnect = async () => {
        await device.db.powersync.execute("DELETE FROM ps_crud");
        online = true;
        await drainOutbox(getSync(), TEST_USER.id);
      };
      return { store, id, reconnect };
    };
    const line = (id: string) => document.querySelector(`.ProseMirror p[data-note-photo="${id}"]`);
    const link = (id: string) => document.querySelector(`.ProseMirror [data-note-photo-link="${id}"]`);

    test("a photo shows at once, opening nothing; once uploaded, the same line shows the file, never the bare line between", async () => {
      const { store, id, reconnect } = await placedOffline();
      expect(link(id)).toBeNull();
      expect(store.documents).toEqual([]);

      let bare = false;
      const watch = new MutationObserver(() => (bare ||= !!line(id)));
      watch.observe(document.body, { childList: true, subtree: true });
      await reconnect();
      await found(() => link(id));
      // The device's own copy has gone: what shows from here on is the file's.
      await expect.poll(() => waiting(TEST_USER.id)).toEqual([]);
      await waitUntil(() => drawn().length === 1, "the uploaded photo in the note");
      watch.disconnect();
      expect(bare).toBe(false);
      expect(store.documents).toMatchObject([{ id, state: "ready" }]);
    });

    test("refused, it is the photo-icon line, and Files has Retry", async () => {
      const { store, id, reconnect } = await placedOffline();
      const archive = await sealDocument(store, { kind: "other", name: "Fictional archive" });
      store.documents.push({ ...archive, fileBytes: GROUP_STORAGE_LIMIT });
      await reconnect();
      await found(() => line(id));
      expect(drawn()).toEqual([]);
      await found(() => document.querySelector(`[data-region=files] [data-retry-waiting="${id}"]`));
    });
  });

  test("the add-photo button looks like the toolbar's other buttons, and is named for adding a photo", async () => {
    const [note, doc] = photoNote([]);
    await openNote([note, doc], newDocumentStore(), { url: appUrls.entry(TEST_GROUP.id, note.id) });
    const add = await found(addButton);
    const bold = await found(() =>
      document.querySelector(`[role=toolbar] button[aria-label="${entryWords.text.editor.bold}"]`),
    );
    const look = (el: Element) => [...el.classList].sort();
    expect(look(add)).toEqual(look(bold));
    expect(add.hasAttribute("aria-pressed")).toBe(false);
  });

  test("a viewer has no add-photo button", async () => {
    const [note, doc] = photoNote([]);
    await openNote([note, doc], newDocumentStore(), {
      role: "viewer",
      url: appUrls.entry(TEST_GROUP.id, note.id),
    });
    await found(() => document.querySelector(".ProseMirror p"));
    expect(addButton()).toBeNull();
  });
});

describe("a picture marked disturbing", () => {
  const [MARKED, PLAIN] = ["5b2e8c10-4d3a-4f6b-9c21-0a1b2c3d4e61", "5b2e8c10-4d3a-4f6b-9c21-0a1b2c3d4e62"];
  const REASON = "Wound before cleaning";
  afterEach(() => vi.restoreAllMocks());
  /** A note with the marked photo, then a plain one, both its files; opened for a viewer. */
  const openMarked = async (url: (noteId: string) => string = (id) => appUrls.entry(TEST_GROUP.id, id)) => {
    const [note, doc] = photoNote([MARKED, PLAIN]);
    const store = newDocumentStore();
    store.documents.push(
      await sealDocument(store, {
        id: MARKED,
        kind: "entry",
        entryId: note.id,
        name: "Wound",
        disturbingReason: REASON,
      }),
      await sealDocument(store, { id: PLAIN, kind: "entry", entryId: note.id, name: "Arm" }),
    );
    return openNote([note, doc], store, { role: "viewer", url: url(note.id) });
  };
  const loaded = (img: HTMLImageElement | null | undefined) => !!img && img.complete && img.naturalWidth > 0;
  const band = () => document.querySelector<HTMLElement>("[data-region=files]");

  test("in the note it shows the warning with its reason, not the picture, until Show; an unmarked one shows as before", async () => {
    await openMarked();
    await waitUntil(() => drawn().length === 1, "the plain photo's preview");
    const warning = await found(() => document.querySelector(".ProseMirror [data-disturbing-warning]"));
    expect(warning.querySelector("[data-disturbing-reason]")?.textContent).toBe(REASON);
    expect(drawn()).toEqual([PLAIN]);
    await userEvent.click(
      await found(() => warning.querySelector<HTMLButtonElement>("[data-disturbing-show]")),
    );
    await waitUntil(() => drawn().length === 2, "the marked photo shown");
    expect(drawn()).toEqual([MARKED, PLAIN]);
  });

  test("the Files band's closed stack and its rows show the warning icon, no preview", async () => {
    await openMarked();
    const stackOf = (id: string) => band()?.querySelector(`[data-file-stack] [data-stack-preview="${id}"]`);
    await waitUntil(() => loaded(stackOf(PLAIN)?.querySelector("img")), "the plain photo in the stack");
    expect(stackOf(MARKED)?.querySelector("[data-disturbing-warning=compact]")).not.toBeNull();
    expect(stackOf(MARKED)?.querySelector("img")).toBeNull();
    const toggle = await found(() => band()?.querySelector<HTMLButtonElement>("[data-section-toggle]"));
    await userEvent.click(toggle);
    const rowOf = (id: string) => band()?.querySelector(`[data-document="${id}"]`);
    await waitUntil(() => loaded(rowOf(PLAIN)?.querySelector("img")), "the plain photo's row");
    const icon = rowOf(MARKED)?.querySelector("[data-disturbing-warning=compact]");
    expect(icon?.getAttribute("aria-label")).toContain(REASON);
    expect(rowOf(MARKED)?.querySelector("img")).toBeNull();
  });

  test("print draws its photo line, and prints without waiting on it", async () => {
    // Whether print waited out its cap: a marked photo, which never draws, must not hold it up.
    let waitedOut = false;
    const later = window.setTimeout.bind(window);
    vi.spyOn(window, "setTimeout").mockImplementation(((run: () => void, ms?: number) =>
      later(
        ms === PRINT_WAIT_MS
          ? () => {
              waitedOut = true;
              run();
            }
          : run,
        ms,
      )) as typeof window.setTimeout);
    let waitedAtPrint: boolean | null = null;
    const print = vi.spyOn(window, "print").mockImplementation(() => {
      waitedAtPrint = waitedOut;
    });
    await openMarked((id) => `${appUrls.entry(TEST_GROUP.id, id)}?${PRINT_PARAM}=1`);
    await expect.poll(() => print.mock.calls.length).toBe(1);
    expect(waitedAtPrint).toBe(false);
    const view = await found(() => document.querySelector("[data-print-entry] [data-print=text]"));
    expect(view.querySelector(`p[data-note-photo="${MARKED}"]`)).not.toBeNull();
    expect(view.querySelector(`img[data-note-photo="${MARKED}"]`)).toBeNull();
    expect(loaded(view.querySelector<HTMLImageElement>(`img[data-note-photo="${PLAIN}"]`))).toBe(true);
  });
});

/** Two editors on one note's document; the first places `photo` when its button is pressed. */
function TwoEditors({ noteId, photo }: { noteId: string; photo: string }) {
  const { id: groupId } = useGroup();
  const [db] = useState(getSync);
  const shared = {
    db,
    documentId: noteId,
    owner: { entryId: noteId },
    groupId,
    canWrite: true,
    initial: { snapshot: null, updates: [] },
  };
  return (
    <>
      <div data-editor="first">
        <LiveNotesEditor label="First" {...shared} onAddPhoto={() => Promise.resolve(photo)} />
      </div>
      <div data-editor="second">
        <LiveNotesEditor label="Second" {...shared} />
      </div>
    </>
  );
}

test("a second editor on the same document shows the placed photo", async () => {
  const note = fx.note({ title: "Arm", occurredAt: at() });
  const store = newDocumentStore();
  const file = await sealDocument(store, { kind: "entry", entryId: note.id, name: "Arm" });
  store.documents.push(file);
  await renderWithDevice({
    element: <TwoEditors noteId={note.id} photo={file.id} />,
    url: `/app/groups/${TEST_GROUP.id}`,
    connected: true,
    fixtures: [note, documentRows(store, "owner")],
    api: documentHandlers(store, "owner", () => Promise.resolve()),
  });
  const second = await found(() => document.querySelector("[data-editor=second]"));
  await userEvent.click(await found(() => document.querySelector("[data-editor=first] [data-add-photo]")));
  await waitUntil(() => drawn(second).length === 1, "the photo in the second editor");
  expect(drawn(second)).toEqual([file.id]);
});
