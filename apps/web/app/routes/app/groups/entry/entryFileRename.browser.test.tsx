import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";
import type { SeededDocument } from "../profile/documentsWorld";

import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, at } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { documentHandlers, documentRows, newDocumentStore, sealDocument } from "../profile/documentsWorld";
import { openProfile } from "../profile/profileWorld";
import * as entryRoute from "./route";
import * as fileRoute from "./files/view/route";

// Renaming a file from its sheet: a writer's pencil swaps the kind line for
// the name in a box; Save posts through the sheet's action, the sheet shows
// the new name, and Undo puts the old one back. The files list's rows have no
// rename. An unexpected error shows the went-wrong message and frees Save; a
// viewer sees no pencil; offline it is disabled. The entry's file sheet and
// the profile's document sheet share the view, over the stand-in server.

const G = "/app/groups/:groupId";
const ROUTES: DeviceRoute[] = [
  { path: `${G}/entries/:entryId`, module: entryRoute },
  { path: `${G}/entries/:entryId/files/:documentId`, module: fileRoute },
];
const NOTE = fx.note({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb021",
  title: "Call with the pharmacy",
  text: "They're out until Thursday.",
  occurredAt: at(),
});
const FILE = {
  id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f61",
  kind: "entry",
  entryId: NOTE.id,
  name: "Lab report",
} as const satisfies SeededDocument;
const DOC = {
  id: "5b0c4e10-8a21-4c7e-9d11-0a1b2c3d4e61",
  kind: "directive",
  name: "DNR form",
} as const satisfies SeededDocument;

const sheet = () => document.querySelector("[role=dialog] [data-document-view]");
const sheetTitle = () => document.querySelector("[role=dialog] h2")?.textContent ?? null;
const rowName = (id: string) =>
  document.querySelector(`[data-document-list] [data-document="${id}"] [data-document-name]`)?.textContent ??
  null;
const pencil = (id: string) => document.querySelector<HTMLElement>(`[data-rename-document="${id}"]`);

const openEntry = async (role: GroupRole, url = appUrls.entryFile(TEST_GROUP.id, NOTE.id, FILE.id)) => {
  const store = newDocumentStore();
  store.documents.push(await sealDocument(store, FILE));
  let push = async () => {};
  const device = await renderWithDevice({
    route: ROUTES,
    url,
    role,
    connected: true,
    fixtures: [NOTE, documentRows(store, role)],
    api: apiCalls().record(documentHandlers(store, role, () => push())),
  });
  push = () => device.sync(documentRows(store, role));
  return { store };
};

const rename = async (id: string, name: string) => {
  await userEvent.click(await found(() => pencil(id)));
  const input = await found(() => document.querySelector<HTMLInputElement>("[data-document-rename-input]"));
  await userEvent.clear(input);
  await userEvent.type(input, name);
  await userEvent.click(page.getByRole("button", { name: profilePages.text.documents.rename.save }));
};

const undo = () =>
  userEvent.click(page.getByRole("alertdialog", { name: /^Saved:/ }).getByRole("button", { name: "Undo" }));

describe("renaming a file from its sheet", () => {
  test("the entry's files list has no rename on its rows", async () => {
    await openEntry("owner", appUrls.entry(TEST_GROUP.id, NOTE.id));
    const toggle = await found(() =>
      document.querySelector<HTMLButtonElement>("[data-region=files] [data-section-toggle]"),
    );
    await userEvent.click(toggle);
    await found(() => document.querySelector(`[data-document="${FILE.id}"]`));
    expect(pencil(FILE.id)).toBeNull();
  });

  test("a writer renames an entry's file from its sheet, and Undo puts the old name back", async () => {
    const { store } = await openEntry("owner");
    await found(sheet);
    await rename(FILE.id, "Blood work");
    await expect.poll(sheetTitle).toBe("Blood work");
    expect(document.querySelector("[data-document-rename-input]")).toBeNull();
    expect(store.documents[0]?.name).toBe("Blood work");

    await undo();
    await expect.poll(sheetTitle).toBe(FILE.name);
    expect(store.documents[0]?.name).toBe(FILE.name);
  });

  test("a viewer's sheet has no rename", async () => {
    await openEntry("viewer");
    await found(sheet);
    expect(pencil(FILE.id)).toBeNull();
  });

  test("the profile's document sheet renames the same way, and the list shows it", async () => {
    const device = await openProfile({ url: appUrls.document(TEST_GROUP.id, DOC.id), documents: [DOC] });
    await found(sheet);
    await rename(DOC.id, "Advance directive");
    await expect.poll(sheetTitle).toBe("Advance directive");
    await expect.poll(() => rowName(DOC.id)).toBe("Advance directive");
    expect(device.server.documents.documents[0]?.name).toBe("Advance directive");

    await undo();
    await expect.poll(sheetTitle).toBe(DOC.name);
  });

  test.each([
    ["the entry's file sheet", FILE.id, () => openEntry("owner")],
    [
      "the profile's document sheet",
      DOC.id,
      () => openProfile({ url: appUrls.document(TEST_GROUP.id, DOC.id), documents: [DOC] }),
    ],
  ])("closing %s over a half typed name asks, and Keep editing keeps it", async (_, id, open) => {
    await open();
    await found(sheet);
    await userEvent.click(await found(() => pencil(id)));
    const input = await found(() => document.querySelector<HTMLInputElement>("[data-document-rename-input]"));
    await userEvent.fill(input, "Blood w");
    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
    await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
    expect(input.isConnected && input.value).toBe("Blood w");
  });

  test("closing it over a reason half typed asks, with the rename untouched", async () => {
    await openEntry("owner");
    await found(sheet);
    const { disturbing } = profilePages.text.documents;
    await userEvent.click(page.getByRole("button", { name: disturbing.mark }));
    const reason = page.getByRole("textbox", { name: disturbing.reason });
    await userEvent.fill(reason, "Skin ra");
    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
    await expect.element(reason).toHaveValue("Skin ra");
    await userEvent.click(page.getByRole("button", { name: "Cancel", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await expect.poll(sheet).toBeNull();
  });

  test("an unexpected error from the rename shows the went-wrong message and frees Save", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await openProfile({
        url: appUrls.document(TEST_GROUP.id, DOC.id),
        documents: [DOC],
        api: {
          "documents.update": () => {
            throw new Error("Not an oRPC refusal");
          },
        },
      });
      await found(sheet);
      await rename(DOC.id, "Advance directive");
      const error = await found(() => document.querySelector("[data-document-rename-error]"));
      expect(error.textContent).toBe(profilePages.text.errors.wentWrong);
      expect(document.querySelector("[data-rename-save]")?.hasAttribute("disabled")).toBe(false);
    } finally {
      quiet.mockRestore();
    }
  });

  test("offline the pencil is disabled", async () => {
    await openProfile({ url: appUrls.document(TEST_GROUP.id, DOC.id), documents: [DOC], connected: false });
    await found(sheet);
    expect((await found(() => pencil(DOC.id))).hasAttribute("disabled")).toBe(true);
  });
});
