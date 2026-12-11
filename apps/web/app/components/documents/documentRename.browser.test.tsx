import type { DeviceRoute } from "../../../test/device";
import type { GroupRole } from "../../../test/fixtures";
import type { SeededDocument } from "~/routes/app/groups/profile/documentsWorld";

import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import * as entryRoute from "~/routes/app/groups/entry/route";
import {
  documentHandlers,
  documentRows,
  newDocumentStore,
  sealDocument,
} from "~/routes/app/groups/profile/documentsWorld";
import { openProfile } from "~/routes/app/groups/profile/profileWorld";
import { apiCalls } from "../../../test/api";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP, at } from "../../../test/fixtures";
import { found } from "../../../test/found";

// Rename in the shared files list: a writer's pencil swaps a row's name for a
// box; Save shows the new name and records Undo, which puts the old one back.
// An unexpected error shows the went-wrong message and frees Save. A viewer
// sees no pencil. The entry band and the profile's Documents use the
// same list, over the stand-in server.

const ROUTES: DeviceRoute[] = [{ path: "/app/groups/:groupId/entries/:entryId", module: entryRoute }];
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

const nameOf = (id: string) =>
  document.querySelector(`[data-document="${id}"] [data-document-name]`)?.textContent ?? null;
const pencil = (id: string) => document.querySelector<HTMLElement>(`[data-rename-document="${id}"]`);

const openEntry = async (role: GroupRole) => {
  const store = newDocumentStore();
  store.documents.push(await sealDocument(store, FILE));
  let push = async () => {};
  const device = await renderWithDevice({
    route: ROUTES,
    url: appUrls.entry(TEST_GROUP.id, NOTE.id),
    role,
    connected: true,
    fixtures: [NOTE, documentRows(store, role)],
    api: apiCalls().record(documentHandlers(store, role, () => push())),
  });
  push = () => device.sync(documentRows(store, role));
  const toggle = await found(() =>
    document.querySelector<HTMLButtonElement>("[data-region=files] [data-section-toggle]"),
  );
  await userEvent.click(toggle);
  await found(() => document.querySelector(`[data-document="${FILE.id}"]`));
  return { store };
};

const rename = async (id: string, name: string) => {
  await userEvent.click(await found(() => pencil(id)));
  const input = await found(() => document.querySelector<HTMLInputElement>("[data-document-rename-input]"));
  await userEvent.clear(input);
  await userEvent.type(input, name);
  await userEvent.click(page.getByRole("button", { name: profilePages.text.documents.rename.save }));
};

const undo = (old: string) =>
  userEvent
    .click(page.getByRole("alertdialog", { name: /^Saved:/ }).getByRole("button", { name: "Undo" }))
    .then(() => old);

describe("renaming a file in the list", () => {
  test("a writer renames a file from the entry band, and Undo puts the old name back", async () => {
    const { store } = await openEntry("owner");
    await rename(FILE.id, "Blood work");
    await expect.poll(() => nameOf(FILE.id)).toBe("Blood work");
    expect(store.documents[0]?.name).toBe("Blood work");

    await undo(FILE.name);
    await expect.poll(() => nameOf(FILE.id)).toBe(FILE.name);
    expect(store.documents[0]?.name).toBe(FILE.name);
  });

  test("a viewer sees no rename control", async () => {
    await openEntry("viewer");
    expect(pencil(FILE.id)).toBeNull();
  });

  test("the profile's list renames the same way", async () => {
    const device = await openProfile({ documents: [DOC] });
    await found(() => document.querySelector(`[data-document="${DOC.id}"]`));
    await rename(DOC.id, "Advance directive");
    await expect.poll(() => nameOf(DOC.id)).toBe("Advance directive");
    expect(device.server.documents.documents[0]?.name).toBe("Advance directive");

    await undo(DOC.name);
    await expect.poll(() => nameOf(DOC.id)).toBe(DOC.name);
  });

  test("an unexpected error from the rename shows the went-wrong message and frees Save", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await openProfile({
        documents: [DOC],
        api: {
          "documents.update": () => {
            throw new Error("Not an oRPC refusal");
          },
        },
      });
      await found(() => document.querySelector(`[data-document="${DOC.id}"]`));
      await rename(DOC.id, "Advance directive");
      const error = await found(() => document.querySelector("[data-document-rename-error]"));
      expect(error.textContent).toBe(profilePages.text.errors.wentWrong);
      expect(document.querySelector("[data-rename-save]")?.hasAttribute("disabled")).toBe(false);
    } finally {
      quiet.mockRestore();
    }
  });

  test("offline the pencil is disabled", async () => {
    await openProfile({ documents: [DOC], connected: false });
    await found(() => document.querySelector(`[data-document="${DOC.id}"]`));
    expect(pencil(DOC.id)?.hasAttribute("disabled")).toBe(true);
  });
});
