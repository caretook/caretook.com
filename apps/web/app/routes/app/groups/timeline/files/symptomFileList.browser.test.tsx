import type { DeviceRoute } from "../../../../../../test/device";
import type { SeededDocument } from "../../profile/documentsWorld";

import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../../test/device";
import { fx } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { documentHandlers, documentRows, newDocumentStore, sealDocument } from "../../profile/documentsWorld";
import * as timeline from "../route";
import { SAM, TIMELINE_URL } from "../timelineWorld";
import * as listRoute from "./route";
import * as fileRoute from "./view/route";

// A symptom's file list sheet over the timeline: any member sees the files, a
// writer also gets Add, a file opens and closes back to the list, and a note's
// id, a deleted symptom and another group's land on the timeline. Fictional
// drawn images only, on the stand-in server.

const T = "/app/groups/:groupId/timeline";
const ROUTES: DeviceRoute[] = [
  {
    path: T,
    module: timeline,
    children: [
      { path: `${T}/:entryId/files`, module: listRoute },
      { path: `${T}/:entryId/files/:documentId`, module: fileRoute },
    ],
  },
];

const SYMPTOM = fx.symptom({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb041", name: "Rash on the arm" });
const DELETED = fx.symptom({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb042",
  name: "Old rash",
  deletedAt: "2026-01-02T00:00:00.000Z",
});
const ELSEWHERE = fx.symptom({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb043",
  name: "Other family's rash",
  groupId: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb0ff",
});
const NOTE = fx.note({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb044", text: "Slept well." });
const FILE = {
  id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f71",
  kind: "entry",
  entryId: SYMPTOM.id,
  name: "Rash photo",
} as const satisfies SeededDocument;

const listUrl = (id: string) => `${TIMELINE_URL}/${id}/files`;
const panel = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const row = () => panel()?.querySelector<HTMLElement>(`[data-document="${FILE.id}"]`) ?? null;
const add = () => panel()?.querySelector("[data-add-document]") ?? null;

const open = async (id: string, role: "owner" | "viewer") => {
  const store = newDocumentStore();
  store.documents.push(await sealDocument(store, FILE));
  store.entries = [{ id: SYMPTOM.id, createdBy: "someone" }];
  return renderWithDevice({
    route: ROUTES,
    url: listUrl(id),
    role,
    connected: true,
    fixtures: [SAM, SYMPTOM, DELETED, ELSEWHERE, NOTE, documentRows(store, role)],
    api: documentHandlers(store, role, async () => {}),
  });
};

describe("a symptom's file list", () => {
  test("a viewer sees the files and no Add, opens one and comes back to the list", async () => {
    const device = await open(SYMPTOM.id, "viewer");
    await userEvent.click(await found(() => row()?.querySelector("a")));
    await expect.poll(() => document.querySelector("[role=dialog] [data-document-view]")).not.toBeNull();
    expect(device.location()).toBe(`${listUrl(SYMPTOM.id)}/${FILE.id}`);
    await userEvent.keyboard("{Escape}");
    await expect.poll(device.location).toBe(listUrl(SYMPTOM.id));
    await found(row);
    expect(add()).toBeNull();
  });

  test("a writer sees Add", async () => {
    await open(SYMPTOM.id, "owner");
    await found(row);
    await found(add);
  });

  test.each([
    ["a note", NOTE.id],
    ["a deleted symptom", DELETED.id],
    ["another group's", ELSEWHERE.id],
  ])("%s lands on the timeline", async (_, id) => {
    const device = await open(id, "owner");
    await expect.poll(device.location).toBe(TIMELINE_URL);
  });
});
