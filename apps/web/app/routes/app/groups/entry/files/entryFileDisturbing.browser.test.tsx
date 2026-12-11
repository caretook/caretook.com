import type { DeviceRoute } from "../../../../../../test/device";
import type { GroupRole } from "../../../../../../test/fixtures";
import type { SeededDocument } from "../../profile/documentsWorld";

import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { apiCalls } from "../../../../../../test/api";
import { renderWithDevice } from "../../../../../../test/device";
import { fx, TEST_GROUP, at } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { documentHandlers, documentRows, newDocumentStore, sealDocument } from "../../profile/documentsWorld";
import * as entryRoute from "../route";
import * as fileRoute from "./view/route";

// The disturbing mark in an opened file: a writer marks a photo with a reason,
// and the warning with that reason stands in for the picture until Show;
// clearing the mark shows the picture, and Undo puts the mark back. A viewer
// sees the warning but no mark control; a PDF has none. Fictional drawn images
// only, on the stand-in server and store.

const G = "/app/groups/:groupId";
const ROUTES: DeviceRoute[] = [
  { path: `${G}/entries/:entryId`, module: entryRoute },
  { path: `${G}/entries/:entryId/files/:documentId`, module: fileRoute },
];
const NOTE = fx.note({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb031",
  title: "Dressing change",
  text: "Healing slowly.",
  occurredAt: at(),
});
const PHOTO = {
  id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f51",
  kind: "entry",
  entryId: NOTE.id,
  name: "Wound photo",
} as const satisfies SeededDocument;
const REASON = "Open wound";
const MARKED = { ...PHOTO, disturbingReason: REASON } as const satisfies SeededDocument;
const PDF = {
  id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f52",
  kind: "entry",
  entryId: NOTE.id,
  name: "Discharge summary",
  mime: "application/pdf",
} as const satisfies SeededDocument;

const text = profilePages.text.documents.disturbing;
const sheet = () => document.querySelector("[role=dialog] [data-document-view]");
const image = () => sheet()?.querySelector<HTMLImageElement>("img[data-document-image]") ?? null;
const warning = () => sheet()?.querySelector("[data-disturbing-warning]") ?? null;
const markControl = () => sheet()?.querySelector("[data-disturbing-mark]") ?? null;
const reasonShown = () => warning()?.querySelector("[data-disturbing-reason]")?.textContent ?? null;

const openFile = async (seed: SeededDocument, role: GroupRole = "owner") => {
  const store = newDocumentStore();
  store.documents.push(await sealDocument(store, seed));
  let push = async () => {};
  const device = await renderWithDevice({
    route: ROUTES,
    url: appUrls.entryFile(TEST_GROUP.id, NOTE.id, seed.id!),
    role,
    connected: true,
    fixtures: [NOTE, documentRows(store, role)],
    api: apiCalls().record(documentHandlers(store, role, () => push())),
  });
  push = () => device.sync(documentRows(store, role));
  await found(sheet);
  return { store };
};

const show = async () => {
  await userEvent.click(page.getByRole("button", { name: text.show }));
  const img = await found(image);
  await expect.poll(() => img.complete && img.naturalWidth > 0).toBe(true);
  expect(warning()).toBeNull();
};

describe("the disturbing mark on an opened file", () => {
  test("a writer marks a photo with a reason; the warning stands in for it until Show", async () => {
    const { store } = await openFile(PHOTO);
    await found(image);
    await userEvent.click(page.getByRole("button", { name: text.mark }));
    await userEvent.type(await found(() => sheet()?.querySelector("[data-disturbing-reason-input]")), REASON);
    await userEvent.click(page.getByRole("button", { name: text.save }));

    await expect.poll(reasonShown).toBe(REASON);
    expect(image()).toBeNull();
    expect(store.documents[0]?.disturbingReason).toBe(REASON);
    await show();
  });

  test("clearing the mark shows the picture, and Undo puts the mark back", async () => {
    const { store } = await openFile(MARKED);
    await found(warning);
    await userEvent.click(page.getByRole("button", { name: "Remove disturbing mark" }));
    await expect.poll(warning).toBeNull();
    await found(image);
    expect(store.documents[0]?.disturbingReason).toBeNull();

    await userEvent.click(
      page.getByRole("alertdialog", { name: /^Saved:/ }).getByRole("button", { name: "Undo" }),
    );
    await expect.poll(reasonShown).toBe(REASON);
    expect(image()).toBeNull();
    expect(store.documents[0]?.disturbingReason).toBe(REASON);
  });

  test("a viewer sees the warning and Show on a marked photo, but no mark control", async () => {
    await openFile(MARKED, "viewer");
    await expect.poll(reasonShown).toBe(REASON);
    expect(markControl()).toBeNull();
    await show();
  });

  test("a PDF offers no mark control", async () => {
    await openFile(PDF);
    await found(() => sheet()?.querySelector("[data-open-document]"));
    expect(markControl()).toBeNull();
    expect(sheet()?.querySelector("[data-remove-document]")).not.toBeNull();
  });
});
