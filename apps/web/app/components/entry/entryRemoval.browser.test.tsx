import { afterEach, describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { buildNoteDoc, noteText } from "@caretook/data/domain";
import { found, waitUntil } from "../../../test/found";
import { renderWithDevice } from "../../../test/device";
import { fx, hoursAgo, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { clearRecentActions } from "../../lib/app-shell/recentActions";
import { forbidden } from "../../lib/timeline/timeline.sync";
import * as entryRoute from "../../routes/app/groups/entry/route";
import * as editSheet from "../../routes/app/groups/timeline/edit/route";
import * as newSheet from "../../routes/app/groups/timeline/new/route";
import * as timeline from "../../routes/app/groups/timeline/route";
import { openTimeline, rows, rowWith, TIMELINE_URL } from "../../routes/app/groups/timeline/timelineWorld";
import { entryDeletedLabel } from "./useEntryRemoval";

// One delete for entries (`useEntryRemoval`): the timeline's ⋯ Delete and
// the entry page's act at once, with the toast's Undo, which brings the same
// entry back with its words, its document's text (a `note_update` queued
// after the row) and the "rescheduled to" links its delete cleared. An Easy
// helper deletes their own entry the same way; a viewer gets no Delete.

const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });
const NOTE = fx.note({ title: "Garden walk", occurredAt: hoursAgo(1), text: "Walked to the tomatoes." });
const OTHER = fx.note({ occurredAt: hoursAgo(2), text: "Ate most of breakfast." });

const menuItems = () =>
  [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].map((m) => m.textContent?.trim());
const menuItem = (text: string) =>
  [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find((m) => m.textContent?.trim() === text);
const openRowMenu = async (text: string) => {
  await userEvent.click(
    await found(() => rowWith(text)?.querySelector<HTMLElement>('button[aria-label^="Actions for"]')),
  );
  await waitUntil(() => menuItems().length > 0, "the row's ⋯ menu");
};
const deleteFromMenu = async () => {
  await userEvent.click(await found(() => menuItem("Delete")));
};
const TOAST = (id: string) => document.querySelector<HTMLElement>(`[data-entry-removed="${id}"]`);
const undo = async (id: string) =>
  userEvent.click(
    await found(() =>
      [...(TOAST(id)?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.trim() === "Undo"),
    ),
  );

type Device = Awaited<ReturnType<typeof openTimeline>>;
const stored = async (device: Device, id: string) =>
  (
    await device.query<{ title: string | null; deleted_at: string | null; rescheduled_to: string | null }>(
      "SELECT title, deleted_at, rescheduled_to FROM timeline_entry WHERE id = ?",
      [id],
    )
  )[0];
/** The text of the updates this device wrote to the entry's document, merged. */
const writtenText = async (device: Device, id: string) => {
  const updates = await device.query<{ data: string }>(
    "SELECT data FROM note_update WHERE document_id = ? AND created_by = ?",
    [id, TEST_USER.id],
  );
  if (!updates.length) return null;
  return noteText(
    buildNoteDoc(
      null,
      updates.map((u) => u.data),
    ),
  );
};

afterEach(() => clearRecentActions());

describe("the timeline's ⋯ Delete", () => {
  test("a note goes at once with the toast's Undo; Undo brings it back with its words and notes text", async () => {
    const device = await openTimeline({ role: "caretaker", fixtures: [SAM, NOTE, OTHER] });
    await waitUntil(() => rows().length === 2, "two rows");
    await openRowMenu("Walked to the tomatoes.");
    await deleteFromMenu();
    await expect.poll(() => rowWith("Walked to the tomatoes.")).toBeUndefined();
    expect(document.querySelector("dialog[open]")).toBeNull();
    const deleted = await stored(device, NOTE.id);
    expect(deleted?.deleted_at).not.toBeNull();
    // Scrubbed here as the server scrubs it.
    expect(deleted?.title).toBeNull();
    expect((await found(() => TOAST(NOTE.id))).textContent).toContain(entryDeletedLabel("note"));

    await undo(NOTE.id);
    await expect.poll(() => !!rowWith("Walked to the tomatoes.")).toBe(true);
    const back = await stored(device, NOTE.id);
    expect(back).toMatchObject({ title: "Garden walk", deleted_at: null });
    expect(await writtenText(device, NOTE.id)).toBe("Walked to the tomatoes.");
    // The restore uploads its words, then the document's update.
    const queued = await device.queued();
    const restore = queued.findIndex(
      (w) => w.id === NOTE.id && w.op === "PATCH" && w.data?.deleted_at === null,
    );
    expect(restore).toBeGreaterThan(-1);
    expect(queued[restore]?.data?.title).toBe("Garden walk");
    const update = queued.findIndex((w) => w.type === "note_update" && w.data?.document_id === NOTE.id);
    expect(update).toBeGreaterThan(restore);
    await expect.poll(() => TOAST(NOTE.id)).toBeNull();
  });

  test("deleting an event a visit was rescheduled to clears the link; Undo puts it back", async () => {
    const event = fx.event({ title: "Follow-up visit", occurredAt: hoursAgo(1), text: "" });
    const visit = fx.event({
      title: "First visit",
      occurredAt: hoursAgo(3),
      cancelledAt: hoursAgo(4),
      cancelledBy: TEST_USER.id,
      rescheduledTo: event.id,
    });
    const device = await openTimeline({ role: "caretaker", fixtures: [SAM, event, visit] });
    await waitUntil(() => rows().length === 2, "two rows");
    await openRowMenu("Follow-up visit");
    await deleteFromMenu();
    await expect.poll(() => rowWith("Follow-up visit")).toBeUndefined();
    expect((await stored(device, visit.id))?.rescheduled_to).toBeNull();
    expect((await found(() => TOAST(event.id))).textContent).toContain(entryDeletedLabel("event"));

    await undo(event.id);
    await expect.poll(() => !!rowWith("Follow-up visit")).toBe(true);
    expect((await stored(device, visit.id))?.rescheduled_to).toBe(event.id);
    expect((await stored(device, event.id))?.deleted_at).toBeNull();
  });

  test("an Easy helper's own entry goes and comes back the same way; another member's has no Delete", async () => {
    const mine = fx.symptom({ name: "Dizzy", occurredAt: hoursAgo(1) });
    const sams = fx.symptom({ name: "Cough", occurredAt: hoursAgo(2), createdBy: SAM.id });
    const device = await openTimeline({ role: "easy_helper", fixtures: [SAM, mine, sams] });
    await waitUntil(() => rows().length === 2, "two rows");
    await openRowMenu("Cough");
    expect(menuItems()).not.toContain("Delete");
    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !document.querySelector("[role=menu]"), "the menu closed");

    await openRowMenu("Dizzy");
    await deleteFromMenu();
    await expect.poll(() => rowWith("Dizzy")).toBeUndefined();
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect((await found(() => TOAST(mine.id))).textContent).toContain(entryDeletedLabel("symptom"));
    await undo(mine.id);
    await expect.poll(() => !!rowWith("Dizzy")).toBe(true);
    expect((await stored(device, mine.id))?.deleted_at).toBeNull();
  });

  test("an Undo refused (no longer allowed) says so in a toast, and the entry stays deleted", async () => {
    const device = await openTimeline({ role: "caretaker", fixtures: [SAM, NOTE, OTHER] });
    await waitUntil(() => rows().length === 2, "two rows");
    await openRowMenu("Walked to the tomatoes.");
    await deleteFromMenu();
    await found(() => TOAST(NOTE.id));
    await device.db.powersync.execute("UPDATE care_group_member SET role = 'viewer' WHERE user_id = ?", [
      TEST_USER.id,
    ]);
    await device.settle();
    await undo(NOTE.id);
    await expect.poll(() => TOAST(NOTE.id)?.textContent ?? "").toContain(forbidden.ok ? "" : forbidden.error);
    expect((await stored(device, NOTE.id))?.deleted_at).not.toBeNull();
  });

  test("a viewer sees no Delete", async () => {
    await openTimeline({ role: "viewer", fixtures: [SAM, NOTE] });
    await waitUntil(() => rows().length === 1, "the row");
    await openRowMenu("Walked to the tomatoes.");
    expect(menuItems()).not.toContain("Delete");
  });
});

describe("the entry page's Delete", () => {
  const ROUTES = [
    {
      path: "/app/groups/:groupId/timeline",
      module: timeline,
      children: [
        { path: "/app/groups/:groupId/timeline/new/:kind", module: newSheet },
        { path: "/app/groups/:groupId/timeline/:entryId/edit", module: editSheet },
      ],
    },
    { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute },
  ];
  const PAGE_MENU = () =>
    document.querySelector<HTMLElement>('main header button[aria-label^="Actions for this"]');

  test("goes back to the timeline at once, with the same toast and Undo", async () => {
    const device = await renderWithDevice({
      route: ROUTES,
      url: `/app/groups/${TEST_GROUP.id}/entries/${NOTE.id}`,
      role: "caretaker",
      fixtures: [SAM, NOTE, OTHER],
    });
    await userEvent.click(await found(PAGE_MENU));
    await deleteFromMenu();
    await expect.poll(() => device.location()).toBe(TIMELINE_URL);
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect((await found(() => TOAST(NOTE.id))).textContent).toContain(entryDeletedLabel("note"));
    await waitUntil(() => !!rowWith("Ate most of breakfast."), "the other row");
    expect(rowWith("Walked to the tomatoes.")).toBeUndefined();

    await undo(NOTE.id);
    await expect.poll(() => !!rowWith("Walked to the tomatoes.")).toBe(true);
    expect((await stored(device, NOTE.id))?.title).toBe("Garden walk");
  });
});
