import type { DeviceRoute } from "../../../../../../test/device";
import type { SeededDocument } from "../../profile/documentsWorld";

import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { apiCalls } from "../../../../../../test/api";
import { renderWithDevice } from "../../../../../../test/device";
import { fx, TEST_USER } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import {
  documentHandlers,
  documentRows,
  drawnJpeg,
  newDocumentStore,
  sealDocument,
} from "../../profile/documentsWorld";
import * as fileRoute from "../files/view/route";
import * as timeline from "../route";
import { SAM, TIMELINE_URL } from "../timelineWorld";
import * as editRoute from "./route";

// A symptom's edit sheet has the Files band between the form and the tags: a
// writer adds a photo there (it lists, and adding alone makes closing ask
// nothing), a tap opens the note's file sheet over the timeline, which closes
// back to the edit sheet with the band as it was left, open (opened by its
// link, to the timeline with its filters), with Remove and Undo; with the name changed and not saved, a tap asks "Discard changes?". A
// vital's and a dose's sheets have the band too, food and drink's hasn't, and a note's file isn't opened here. Fictional drawn images only, on the stand-in server.

const T = "/app/groups/:groupId/timeline";
const ROUTES: DeviceRoute[] = [
  {
    path: T,
    module: timeline,
    children: [
      { path: `${T}/:entryId/edit`, module: editRoute },
      { path: `${T}/:entryId/files/:documentId`, module: fileRoute },
    ],
  },
];

const SYMPTOM = fx.symptom({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb031", name: "Rash on the arm" });
const VITAL = fx.vital({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb032" });
const ZINC = fx.medication({ name: "Zinc", strength: "50 mg" });
const DOSE = fx.dose({ medicationId: ZINC.id });
const OATMEAL = fx.nutrition();
const FILE = {
  id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f61",
  kind: "entry",
  entryId: SYMPTOM.id,
  name: "Rash photo",
} as const satisfies SeededDocument;

/** A note and its file: no business of the timeline's sheet. */
const NOTE = fx.note({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb033", text: "Slept well." });
const NOTE_FILE = {
  id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f62",
  kind: "entry",
  entryId: NOTE.id,
  name: "Sleep chart",
} as const satisfies SeededDocument;

const editUrl = (id: string) => `${TIMELINE_URL}/${id}/edit`;
const fileUrl = (id: string) => `${TIMELINE_URL}/${SYMPTOM.id}/files/${id}`;
const panel = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const band = () => panel()?.querySelector<HTMLElement>("[data-region=files]") ?? null;
const rowOf = (id: string) => band()?.querySelector<HTMLElement>(`[data-document="${id}"]`) ?? null;
const toggle = () => band()?.querySelector<HTMLButtonElement>("[data-section-toggle]") ?? null;
const view = () => document.querySelector("[role=dialog] [data-document-view]");
/**
 * The file's sheet, once focus is in it, so it hears Escape: after a focus move no press or key made (a
 * native dialog opening, as in the discard test), React Aria moves focus in only when the fade is over.
 */
const opened = () => found(() => panel()?.contains(document.activeElement) && view());
const asked = () => page.getByRole("heading", { name: "Discard changes?" });

const open = async (
  entry: { id: string },
  url = editUrl(entry.id),
  files: readonly SeededDocument[] = [FILE, NOTE_FILE],
) => {
  const store = newDocumentStore();
  for (const file of files) store.documents.push(await sealDocument(store, file));
  store.entries = [{ id: SYMPTOM.id, createdBy: TEST_USER.id }];
  const calls = apiCalls();
  let push = async () => {};
  const device = await renderWithDevice({
    route: ROUTES,
    url,
    role: "owner",
    connected: true,
    fixtures: [SAM, SYMPTOM, VITAL, ZINC, DOSE, OATMEAL, NOTE, documentRows(store, "owner")],
    api: calls.record(documentHandlers(store, "owner", () => push())),
  });
  push = () => device.sync(documentRows(store, "owner"));
  return { ...device, store };
};

describe("a symptom's edit sheet", () => {
  test("a writer adds a photo that lists in the band, a tap opens its sheet and closing returns, Remove has Undo, and closing asks nothing", async () => {
    const device = await open(SYMPTOM);
    await found(toggle);
    const tags = await found(() => panel()?.querySelector("[data-entry-edit-tags]"));
    expect(band()?.compareDocumentPosition(tags)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const field = band()!.querySelector<HTMLInputElement>("input[type=file]")!;
    const chosen = new DataTransfer();
    chosen.items.add(new File([await drawnJpeg(640, 400)], "arm.jpg", { type: "image/jpeg" }));
    field.files = chosen.files;
    field.dispatchEvent(new Event("change", { bubbles: true }));
    await expect.poll(() => device.store.documents.filter((d) => d.entryId === SYMPTOM.id)).toHaveLength(2);
    await userEvent.click(await found(toggle));
    await expect.poll(() => band()?.querySelectorAll("[data-document]").length).toBe(2);

    await userEvent.click(await found(() => rowOf(FILE.id)?.querySelector("a")));
    await opened();
    expect(device.location()).toBe(fileUrl(FILE.id));
    await userEvent.keyboard("{Escape}");
    await expect.poll(device.location).toBe(editUrl(SYMPTOM.id));

    // The sheet is a new one, its band open as it was left: the next file is a tap away.
    await expect.poll(() => toggle()?.getAttribute("aria-expanded")).toBe("true");
    await userEvent.click(await found(() => rowOf(FILE.id)?.querySelector("a")));
    await userEvent.click(page.getByRole("button", { name: profilePages.text.documents.view.remove }));
    await expect.poll(device.location).toBe(editUrl(SYMPTOM.id));
    const label = profilePages.text.undo.documentRemoved.replace("{{name}}", FILE.name);
    await userEvent.click(
      page.getByRole("alertdialog", { name: label }).getByRole("button", { name: "Undo" }),
    );
    await expect.poll(() => device.store.documents.find((d) => d.id === FILE.id)?.deletedAt).toBeNull();

    await userEvent.keyboard("{Escape}");
    await expect.poll(device.location).toBe(TIMELINE_URL);
    expect(document.querySelector("dialog[open]")).toBeNull();
  });

  test("the Files title starts where the form's labels do, with and without files", async () => {
    await open(SYMPTOM, editUrl(SYMPTOM.id), []);
    const offset = () => {
      const title = document.getElementById(band()?.getAttribute("aria-labelledby") ?? "");
      const name = panel()?.querySelector("[name=symptomName]");
      return title && name && title.getBoundingClientRect().left - name.getBoundingClientRect().left;
    };
    const field = await found(() => band()?.querySelector<HTMLInputElement>("input[type=file]"));
    expect(offset()).toBeCloseTo(0, 0);
    const chosen = new DataTransfer();
    chosen.items.add(new File([await drawnJpeg(640, 400)], "arm.jpg", { type: "image/jpeg" }));
    field.files = chosen.files;
    field.dispatchEvent(new Event("change", { bubbles: true }));
    await found(toggle);
    expect(offset()).toBeCloseTo(0, 0);
  });

  test("with the name changed and not saved, a tap on a file asks to discard", async () => {
    const device = await open(SYMPTOM);
    await userEvent.click(await found(toggle));
    await userEvent.fill(
      await found(() => panel()?.querySelector<HTMLInputElement>("[name=symptomName]")),
      "Rash on the leg",
    );
    await userEvent.click(await found(() => rowOf(FILE.id)?.querySelector("a")));
    await expect.element(asked()).toBeVisible();
    expect(device.location()).toBe(editUrl(SYMPTOM.id));
  });

  test("a file's own link closes to the timeline with its filters", async () => {
    const device = await open(SYMPTOM, `${fileUrl(FILE.id)}?kind=symptom`);
    await opened();
    await userEvent.keyboard("{Escape}");
    await expect.poll(device.location).toBe(`${TIMELINE_URL}?kind=symptom`);
  });

  test("a note's file under the timeline's path lands on the timeline", async () => {
    const device = await open(NOTE, `${TIMELINE_URL}/${NOTE.id}/files/${NOTE_FILE.id}`);
    await expect.poll(device.location).toBe(TIMELINE_URL);
  });

  // A dose's sheet has the same band (`EntryFiles` in the route, for every kind that takes files).
  test("a vital's sheet takes a photo, which opens over the timeline and closes back", async () => {
    const device = await open(VITAL);
    const field = await found(() => band()?.querySelector<HTMLInputElement>("input[type=file]"));
    const chosen = new DataTransfer();
    chosen.items.add(new File([await drawnJpeg(640, 400)], "screen.jpg", { type: "image/jpeg" }));
    field.files = chosen.files;
    field.dispatchEvent(new Event("change", { bubbles: true }));
    await userEvent.click(await found(toggle));
    const link = await found(() => band()?.querySelector<HTMLElement>("[data-document] a"));
    const [file] = device.store.documents.filter((d) => d.entryId === VITAL.id);
    expect(file).toMatchObject({ kind: "entry", name: "screen.jpg", state: "ready" });
    await userEvent.click(link);
    await opened();
    expect(device.location()).toBe(`${TIMELINE_URL}/${VITAL.id}/files/${file?.id}`);
    await userEvent.keyboard("{Escape}");
    await expect.poll(device.location).toBe(editUrl(VITAL.id));
  });

  test("food and drink's sheet has no Files band", async () => {
    await open(OATMEAL);
    await found(() => panel()?.querySelector("[data-entry-edit-tags]"));
    expect(band()).toBeNull();
  });
});
