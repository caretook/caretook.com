import type { DeviceRoute } from "../../../test/device";
import type { GroupRole } from "../../../test/fixtures";
import type { SeededDocument } from "~/routes/app/groups/profile/documentsWorld";

import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import * as entryRoute from "~/routes/app/groups/entry/route";
import * as fileRoute from "~/routes/app/groups/entry/files/view/route";
import {
  documentHandlers,
  documentRows,
  newDocumentStore,
  sealDocument,
} from "~/routes/app/groups/profile/documentsWorld";
import { apiCalls } from "../../../test/api";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP, at } from "../../../test/fixtures";
import { found } from "../../../test/found";

// A file's audience on its page: shown to everyone who sees the file, changed
// by whoever may change the file (online only, with Undo), and only to a
// level that member is in. Over the stand-in server.

const G = "/app/groups/:groupId";
const ROUTES: DeviceRoute[] = [
  { path: `${G}/entries/:entryId`, module: entryRoute },
  { path: `${G}/entries/:entryId/files/:documentId`, module: fileRoute },
];
const NOTE = fx.note({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb031",
  title: "Call with the pharmacy",
  text: "They're out until Thursday.",
  occurredAt: at(),
});
const FILE = {
  id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f41",
  kind: "entry",
  entryId: NOTE.id,
  name: "Lab report",
  audience: "everyone",
} as const satisfies SeededDocument;

const { audience } = profilePages.text.documents;
const level = (name: string) => page.getByRole("radio", { name });

const open = async (role: GroupRole, connected = true) => {
  const store = newDocumentStore();
  store.documents.push(await sealDocument(store, FILE));
  const calls = apiCalls();
  let push = async () => {};
  const device = await renderWithDevice({
    route: ROUTES,
    url: appUrls.entryFile(TEST_GROUP.id, NOTE.id, FILE.id),
    role,
    connected,
    fixtures: [NOTE, documentRows(store, role)],
    api: calls.record(documentHandlers(store, role, () => push())),
  });
  push = () => device.sync(documentRows(store, role));
  await found(() => document.querySelector("[role=dialog] [data-document-view]"));
  return { device, store, calls };
};

describe("a file's audience on its page", () => {
  test("an owner changes Everyone to Writers and above, and Undo sends Everyone back", async () => {
    const { store, calls } = await open("owner");
    await expect.element(level(audience.everyone)).toBeChecked();
    await userEvent.click(level(audience.writers));
    await expect.poll(() => calls.of("documents.update")).toHaveLength(1);
    expect(calls.of("documents.update")[0]).toMatchObject({ id: FILE.id, audience: "writers" });
    expect(store.documents[0]?.audience).toBe("writers");
    await expect.element(level(audience.writers)).toBeChecked();

    await userEvent.click(
      page.getByRole("alertdialog", { name: /^Saved:/ }).getByRole("button", { name: "Undo" }),
    );
    await expect.poll(() => store.documents[0]?.audience).toBe("everyone");
    expect(calls.of("documents.update").at(-1)).toMatchObject({ audience: "everyone" });
  });

  test("a caretaker, a writer below admin, changes Everyone to Writers and above", async () => {
    const { store, calls } = await open("caretaker");
    await expect.element(level(audience.everyone)).toBeChecked();
    await userEvent.click(level(audience.writers));
    await expect.poll(() => calls.of("documents.update")).toHaveLength(1);
    expect(calls.of("documents.update")[0]).toMatchObject({ id: FILE.id, audience: "writers" });
    expect(store.documents[0]?.audience).toBe("writers");
    await expect.element(level(audience.writers)).toBeChecked();
  });

  test("a caretaker isn't offered Admins and above", async () => {
    await open("caretaker");
    await expect.element(level(audience.writers)).toBeInTheDocument();
    expect(document.querySelector('input[name="audience"][value="admins"]')).toBeNull();
  });

  test("a viewer sees the audience but no control", async () => {
    await open("viewer");
    const shown = await found(() => document.querySelector("[data-document-audience]"));
    expect(shown.getAttribute("data-document-audience")).toBe("everyone");
    expect(shown.textContent).toContain(audience.everyone);
    expect(document.querySelector('input[name="audience"]')).toBeNull();
  });

  test("offline the control is disabled", async () => {
    await open("owner", false);
    const radio = await found(() => document.querySelector<HTMLInputElement>('input[name="audience"]'));
    expect(radio.disabled).toBe(true);
  });
});
