import type { DeviceRoute } from "../../../test/device";
import type { SeededDocument } from "~/routes/app/groups/profile/documentsWorld";

import { entryWords } from "@caretook/data/i18n";
import { afterEach, describe, expect, test, vi } from "vitest";
import { appUrls } from "~/lib/app-shell/appUrls";
import {
  documentHandlers,
  documentRows,
  newDocumentStore,
  sealDocument,
} from "~/routes/app/groups/profile/documentsWorld";
import { openProfile, PROFILE_URL } from "~/routes/app/groups/profile/profileWorld";
import * as entryRoute from "~/routes/app/groups/entry/route";
import { renderWithDevice } from "../../../test/device";
import { at, fx, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { found } from "../../../test/found";

// On the demo, whose server refuses uploads, nobody is offered adding a file:
// the profile's Documents has no Add and its add sheet sends a direct visit
// back to the profile; an entry's Files band has no Add and its note no
// add-photo. Existing files still list. Every other build offers them.

/** The build's `APP_ENV`, as the build would have baked it in (the frame's setup has read the real one). */
const build = vi.hoisted(() => ({ appEnv: undefined as string | undefined }));
vi.mock("~/lib/documents/filesAddable", async () => {
  const { isDemoBuild } = await import("~/lib/marketing/noindex");
  return { filesAddable: () => !isDemoBuild(build.appEnv) };
});

afterEach(() => {
  build.appEnv = undefined;
});

const BUILDS = [
  { name: "the demo", appEnv: "demo", offered: false },
  { name: "any other build", appEnv: undefined, offered: true },
] as const;

const DOCUMENT = {
  id: "5b0c4e10-8a21-4c7e-9d11-0a1b2c3d4e71",
  kind: "other",
  name: "Hearing aid receipt",
} as const satisfies SeededDocument;

const NOTE = fx.note({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb071", title: "Arm", occurredAt: at() });
const NOTE_FILE = {
  id: "5b0c4e10-8a21-4c7e-9d11-0a1b2c3d4e72",
  kind: "entry",
  entryId: NOTE.id,
  name: "Rash",
} as const satisfies SeededDocument;
const ROUTES: DeviceRoute[] = [{ path: "/app/groups/:groupId/entries/:entryId", module: entryRoute }];
const ADD_PHOTO = entryWords.text.editor.addPhoto;

const row = (id: string) => () => document.querySelector(`[data-document="${id}"]`);

describe.each(BUILDS)("on $name", ({ appEnv, offered }) => {
  test("the profile's Documents lists the files, with Add only where adding is offered", async () => {
    build.appEnv = appEnv;
    await openProfile({ documents: [DOCUMENT] });
    await found(row(DOCUMENT.id));
    const add = document.querySelector("[data-section=documents] [data-add-document]");
    expect(add !== null).toBe(offered);
  });

  test("a direct visit to the add sheet opens it only where adding is offered", async () => {
    build.appEnv = appEnv;
    await openProfile({ documents: [DOCUMENT], url: `${PROFILE_URL}/documents/new` });
    await found(row(DOCUMENT.id));
    if (offered) await found(() => document.querySelector("[role=dialog] input[type=file]"));
    else expect(document.querySelector("[role=dialog]")).toBeNull();
  });

  test("an entry's Files lists its file, with Add and the note's add-photo only where adding is offered", async () => {
    build.appEnv = appEnv;
    const store = newDocumentStore();
    store.documents.push(await sealDocument(store, NOTE_FILE));
    store.entries = [{ id: NOTE.id, createdBy: TEST_USER.id }];
    await renderWithDevice({
      route: ROUTES,
      url: appUrls.entry(TEST_GROUP.id, NOTE.id),
      role: "owner",
      fixtures: [NOTE, documentRows(store, "owner")],
      api: documentHandlers(store, "owner", async () => {}),
    });
    const band = await found(() => document.querySelector("[data-region=files]"));
    expect(band.querySelector("[data-add-document]") !== null).toBe(offered);
    // The editor's toolbar has loaded when its first button has.
    await found(() => document.querySelector("[role=toolbar] button"));
    expect(document.querySelector(`[role=toolbar] button[aria-label="${ADD_PHOTO}"]`) !== null).toBe(offered);
    expect(document.querySelector("input[data-photo-input]") !== null).toBe(offered);
  });
});
