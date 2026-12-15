import type { GroupRole } from "../../../../../test/fixtures";

import { GROUP_STORAGE_LIMIT } from "@caretook/data/domain";
import { profilePages, timelineForms } from "@caretook/data/i18n";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { forgetDeviceFiles, markRefused, wait, waiting } from "~/lib/documents/deviceFiles";
import { apiCalls } from "../../../../../test/api";
import { at, fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { documentHandlers, documentRows, newDocumentStore, sealDocument } from "../profile/documentsWorld";
import { openTimeline, rowWith } from "./timelineWorld";

// A symptom's file the server refused shows on the symptom's row, read from
// this device's outbox: its name and why, Retry for whoever may change the
// symptom, and Remove (Undo in its toast) for whoever holds it. Fictional
// names and stand-in bytes only, on the stand-in server and store.

const text = profilePages.text.documents.waiting;
const RETRY = timelineForms.text.actions.retryFile;
const RASH = fx.symptom({ name: "Fictional rash", occurredAt: at() });
const ITCH = fx.symptom({ name: "Fictional itch", occurredAt: at() });
const NOTE = fx.note({ title: "Fictional clinic visit", text: "Swelling went down.", occurredAt: at() });

let online = true;
beforeEach(async () => {
  online = true;
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
  await forgetDeviceFiles();
});
afterEach(async () => {
  delete (navigator as { onLine?: boolean }).onLine;
  await forgetDeviceFiles();
});

/** Put a photo on `entryId` in this device's outbox, refused with `code` when given; its id. */
const waitingPhoto = async (entryId: string, name: string, code?: string) => {
  const id = crypto.randomUUID();
  await wait({
    userId: TEST_USER.id,
    id,
    groupId: TEST_GROUP.id,
    mime: "image/jpeg",
    target: { entryId },
    name,
    file: new Uint8Array(64),
    preview: null,
    fileKey: new Uint8Array(32),
  });
  if (code) await markRefused(TEST_USER.id, id, code);
  return id;
};

/** The timeline as `role`, the group's storage full until `makeRoom()`; `holdBegin` keeps `begin` waiting until released. */
const open = async (role: GroupRole = "owner") => {
  const store = newDocumentStore();
  const archive = await sealDocument(store, { kind: "other", name: "Fictional archive" });
  const full = { ...archive, fileBytes: GROUP_STORAGE_LIMIT };
  store.documents.push(full);
  const calls = apiCalls();
  let push = async () => {};
  let held: Promise<void> | null = null;
  const handlers = documentHandlers(store, role, () => push());
  const device = await openTimeline({
    role,
    fixtures: [RASH, ITCH, NOTE],
    api: calls.record({
      ...handlers,
      "documents.begin": async (input: unknown) => {
        await held;
        return handlers["documents.begin"](input);
      },
    }),
  });
  push = () => device.sync(documentRows(store, role));
  const holdBegin = () => {
    let release = () => {};
    held = new Promise<void>((resolve) => (release = resolve));
    return () => {
      held = null;
      release();
    };
  };
  return { device, store, calls, holdBegin, makeRoom: () => (full.deletedAt = "2027-06-09T12:00:00.000Z") };
};

const rashRow = () => rowWith("Fictional rash") ?? null;
const notices = () => [...(rashRow()?.querySelectorAll<HTMLElement>("[data-refused-file]") ?? [])];
const button = (label: string) =>
  [...(notices()[0]?.querySelectorAll("button") ?? [])].find((b) => b.textContent === label) ?? null;
const said = (name: string, reason: keyof typeof text.refused) => `${name}: ${text.refused[reason]}`;

describe("a symptom's file the server refused, on its row", () => {
  test("named with why after the timeline opens; Retry while full stays busy then says why again, focus left elsewhere staying there; with room it uploads that one", async () => {
    const id = await waitingPhoto(RASH.id, "rash.jpg", "documentService:groupFull");
    const itch = await waitingPhoto(ITCH.id, "itch.jpg", "documentService:groupFull");
    const { device, store, calls, holdBegin, makeRoom } = await open();
    await expect
      .poll(() => notices().map((n) => n.querySelector("p")?.textContent))
      .toEqual([said("rash.jpg", "groupFull")]);

    const release = holdBegin();
    const retry = await found(() => button(RETRY));
    await userEvent.click(retry);
    await expect.poll(() => retry.getAttribute("aria-busy")).toBe("true");
    // Busy, the notice stays and still says why.
    expect(notices()[0]?.querySelector("p")?.textContent).toBe(said("rash.jpg", "groupFull"));
    release();
    await expect.poll(() => retry.getAttribute("aria-busy")).toBeNull();
    expect(notices()[0]?.querySelector("p")?.textContent).toBe(said("rash.jpg", "groupFull"));
    await expect.poll(() => document.activeElement).toBe(button(RETRY));
    // Focus moved off it stays off through another file's change.
    button(RETRY)?.blur();
    await markRefused(TEST_USER.id, itch, "documentService:notAllowed");
    await expect
      .poll(() => rowWith("Fictional itch")?.querySelector("[data-refused-file] p")?.textContent)
      .toBe(said("itch.jpg", "notAllowed"));
    expect(document.activeElement).toBe(document.body);

    makeRoom();
    await userEvent.click(await found(() => button(RETRY)));
    await expect.poll(notices).toEqual([]);
    await expect.poll(() => document.activeElement).toBe(rashRow()?.querySelector("[data-entry-open]"));
    await device.settle();
    const symptoms = await device.query<{ id: string }>(
      "SELECT id FROM timeline_entry WHERE kind = 'symptom'",
    );
    expect(symptoms.map((s) => s.id).sort()).toEqual([RASH.id, ITCH.id].sort());
    expect(store.documents.filter((d) => !d.deletedAt).map((d) => [d.id, d.entryId, d.state])).toEqual([
      [id, RASH.id, "ready"],
    ]);
    expect(calls.of("documents.begin").map((input) => (input as { id: string }).id)).toEqual([id, id]);
  });

  test("Remove clears the notice and the waiting file; Undo brings both back", async () => {
    await waitingPhoto(RASH.id, "rash.jpg", "documentService:groupFull");
    await open();
    await userEvent.click(await found(() => button(text.remove)));
    await expect.poll(notices).toEqual([]);
    expect(await waiting(TEST_USER.id)).toEqual([]);

    const label = profilePages.text.undo.documentRemoved.replace("{{name}}", "rash.jpg");
    await userEvent.click(
      page.getByRole("alertdialog", { name: label }).getByRole("button", { name: "Undo" }),
    );
    await expect.poll(() => notices().length).toBe(1);
    expect((await waiting(TEST_USER.id)).map((f) => [f.name, f.refused])).toEqual([
      ["rash.jpg", "documentService:groupFull"],
    ]);
  });

  test("a viewer holding it sees why and Remove, no Retry; after Remove, focus is on the row, not its filter link", async () => {
    await waitingPhoto(RASH.id, "rash.jpg", "documentService:notAllowed");
    await open("viewer");
    await expect
      .poll(() => notices()[0]?.querySelector("p")?.textContent)
      .toBe(said("rash.jpg", "notAllowed"));
    expect(button(RETRY)).toBeNull();
    expect(rashRow()?.querySelector("[data-entry-open]")).toBeNull();

    button(text.remove)?.focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(notices).toEqual([]);
    await expect.poll(() => document.activeElement).toBe(rashRow());
    rashRow()?.blur();
    expect(rashRow()?.hasAttribute("tabindex")).toBe(false);
  });

  test("a file still waiting, one on another symptom and one on a note show nothing on this row", async () => {
    await waitingPhoto(RASH.id, "waiting.jpg");
    await waitingPhoto(ITCH.id, "itch.jpg", "documentService:groupFull");
    await waitingPhoto(NOTE.id, "visit.jpg", "documentService:groupFull");
    await open();
    const itch = await found(() =>
      rowWith("Fictional itch")?.querySelector<HTMLElement>("[data-refused-file]"),
    );
    expect(itch.querySelector("p")?.textContent).toBe(said("itch.jpg", "groupFull"));
    expect(notices()).toEqual([]);
    expect(rowWith("Fictional clinic visit")?.querySelector("[data-refused-file]")).toBeNull();
  });
});
