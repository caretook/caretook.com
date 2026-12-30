import type { GroupRole } from "../../../../../test/fixtures";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { at, fx, recordTag, tag } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { openTimeline, rows, rowWith, SAM, TIMELINE_URL } from "./timelineWorld";

// Renaming and deleting a tag from the picker sheet, opened
// from a timeline row's "Add tag": owners, admins and caretakers rename any
// tag, an Easy helper only one they created; a taken name is refused
// inline; every row's chips follow. Only an owner gets Delete, after a
// native <dialog> naming how many records carry the tag; the tag comes off
// every record and the records stay. The rules are tagRules.test.ts's; the
// server's refusals tags.int.test.ts's and syncTags.int.test.ts's. And the
// symptom edit sheet's quick tags: each tap is its own
// local write, never part of Save.

const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
const NOTE = fx.note({ occurredAt: minutesAgo(5), text: "Walked to the mailbox" });
const SYMPTOM = fx.symptom({ occurredAt: minutesAgo(10), name: "Sore knee", severity: 3 });
const SAMS_NOTE = fx.note({ occurredAt: minutesAgo(20), createdBy: SAM.id, text: "Sam's visit notes" });
// Urgent is this device's user's; Knee is Sam's.
const URGENT = tag("Urgent");
const KNEE = tag("Knee", { createdBy: SAM.id, updatedBy: SAM.id });
const MOVE = tag("Care home move");
const fixtures = [
  SAM,
  NOTE,
  SYMPTOM,
  SAMS_NOTE,
  URGENT,
  KNEE,
  MOVE,
  recordTag(URGENT.id, NOTE.id),
  recordTag(URGENT.id, SYMPTOM.id),
  recordTag(URGENT.id, SAMS_NOTE.id),
  recordTag(KNEE.id, NOTE.id),
  recordTag(KNEE.id, SAMS_NOTE.id),
];

const chipsOf = (text: string) =>
  [...(rowWith(text)?.querySelectorAll("[data-tag-chip]") ?? [])].map((c) => c.textContent?.trim()).join(",");
const PICKER = () => document.querySelector<HTMLFormElement>("[data-tag-picker]");
const listed = () =>
  [...(PICKER()?.querySelectorAll("[data-tag-list] label") ?? [])]
    .map((l) => l.textContent?.trim())
    .join(",");
const renameButtons = () =>
  [...(PICKER()?.querySelectorAll<HTMLButtonElement>("[data-tag-edit]") ?? [])].map((b) =>
    b.getAttribute("aria-label"),
  );
const EDITOR = () => PICKER()?.querySelector<HTMLElement>("[data-tag-editor]") ?? null;
const RENAME = () => EDITOR()?.querySelector<HTMLInputElement>("[data-tag-rename]") ?? null;
const DELETE = () => EDITOR()?.querySelector<HTMLButtonElement>("[data-tag-delete]") ?? null;
const DIALOG = () => document.querySelector<HTMLDialogElement>("dialog[open]");

const open = (role: GroupRole) => openTimeline({ role, fixtures });
const ready = () => waitUntil(() => rows().length >= 3, "the rows");
const openPicker = async (text: string) => {
  await userEvent.click(
    await found(() => rowWith(text)?.querySelector<HTMLElement>('button[aria-label^="Actions for"]')),
  );
  await userEvent.click(page.getByRole("menuitem", { name: "Manage tags" }));
  await found(PICKER);
};
const startRename = async (name: string) => {
  await userEvent.click(page.getByRole("button", { name: `Rename ${name}` }));
  await found(RENAME);
};
const rename = async (name: string, to: string) => {
  await startRename(name);
  await userEvent.fill(await found(RENAME), to);
  await userEvent.click(page.getByRole("button", { name: "Save", exact: true }));
};

describe("renaming a tag", () => {
  test("a caretaker renames any tag in place; every chip follows; a taken name is refused inline", async () => {
    const device = await open("caretaker");
    await ready();
    await openPicker("Walked to the mailbox");
    await expect.poll(renameButtons).toEqual(["Rename Care home move", "Rename Knee", "Rename Urgent"]);

    // Sam's tag: renamed on every record that carries it.
    await rename("Knee", "  Left   knee ");
    await device.settle();
    await expect.poll(EDITOR).toBeNull();
    await expect.poll(listed).toBe("Care home move,Left knee,Urgent");
    await expect.poll(() => chipsOf("Walked to the mailbox")).toBe("Left knee,Urgent");
    await expect.poll(() => chipsOf("Sam's visit notes")).toBe("Left knee,Urgent");
    const [renamed] = await device.query<{ id: string; name: string; name_key: string }>(
      "SELECT id, name, name_key FROM tag WHERE id = ?",
      [KNEE.id],
    );
    expect(renamed).toEqual({ id: KNEE.id, name: "Left knee", name_key: "left knee" });
    const patch = (await device.queued()).find((w) => w.op === "PATCH" && w.id === KNEE.id);
    expect(patch?.data).toMatchObject({ name: "Left knee" });

    // A name another tag holds, in any case: refused in the editor, nothing changes.
    await rename("Urgent", "CARE HOME MOVE");
    await expect.poll(() => RENAME()?.getAttribute("aria-invalid")).toBe("true");
    // No Delete for a caretaker.
    expect(DELETE()).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Cancel", exact: true }));
    await expect.poll(EDITOR).toBeNull();
    await expect.poll(listed).toBe("Care home move,Left knee,Urgent");
    expect(chipsOf("Sore knee")).toBe("Urgent");
  });

  test("closing the picker over a half typed name asks; Keep editing keeps it, and a tick or the search asks nothing", async () => {
    await open("caretaker");
    await ready();
    await openPicker("Walked to the mailbox");
    await startRename("Knee");
    await userEvent.fill(await found(RENAME), "Left kn");
    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await found(DIALOG);
    await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
    await expect.poll(DIALOG).toBeNull();
    expect(RENAME()?.value).toBe("Left kn");

    await userEvent.click(page.getByRole("button", { name: "Cancel", exact: true }));
    await userEvent.click(page.getByRole("checkbox", { name: "Care home move" }));
    await userEvent.fill(page.getByRole("searchbox", { name: "Find or add a tag" }), "Urg");
    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await expect.poll(PICKER).toBeNull();
    expect(DIALOG()).toBeNull();

    // A name no tag has is one being written.
    await openPicker("Walked to the mailbox");
    await userEvent.fill(page.getByRole("searchbox", { name: "Find or add a tag" }), "Physio");
    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await found(DIALOG);
    await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
    await expect.poll(DIALOG).toBeNull();

    // So may a word of a tag's name be, unless a tag was ticked since.
    await userEvent.fill(page.getByRole("searchbox", { name: "Find or add a tag" }), "Care");
    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await found(DIALOG);
    await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
    await expect.poll(DIALOG).toBeNull();
    await userEvent.click(page.getByRole("checkbox", { name: "Care home move" }));
    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await expect.poll(PICKER).toBeNull();
    expect(DIALOG()).toBeNull();
  });

  test("an Easy helper renames a tag they created, and gets no Rename on another's", async () => {
    const device = await open("easy_helper");
    await waitUntil(() => !!document.querySelector("[data-easy-list]"), "the easy view");
    await ready();
    await openPicker("Walked to the mailbox");
    await expect.poll(renameButtons).toEqual(["Rename Care home move", "Rename Urgent"]);

    // Enter saves the new name (the picker's form adds nothing).
    await startRename("Urgent");
    await userEvent.fill(await found(RENAME), "Pressing");
    await userEvent.keyboard("{Enter}");
    await device.settle();
    await expect.poll(EDITOR).toBeNull();
    await expect.poll(listed).toBe("Care home move,Knee,Pressing");
    // The easy view's rows show no chips: the rename is the tag's own row.
    await expect
      .poll(async () =>
        (await device.query<{ name: string }>("SELECT name FROM tag ORDER BY name")).map((t) => t.name),
      )
      .toEqual(["Care home move", "Knee", "Pressing"]);
  });
});

describe("deleting a tag", () => {
  test("an admin gets no Delete", async () => {
    await open("admin");
    await ready();
    await openPicker("Walked to the mailbox");
    await startRename("Urgent");
    expect(DELETE()).toBeNull();
    expect(EDITOR()?.textContent).not.toContain("Delete");
  });

  test("an owner deletes a tag after a dialog naming its records; it's off every record, and they stay", async () => {
    const device = await open("owner");
    await ready();
    await openPicker("Walked to the mailbox");
    await startRename("Urgent");

    // Cancel first: nothing changes.
    await userEvent.click(await found(DELETE));
    await found(DIALOG);
    expect(DIALOG()?.textContent).toContain("Delete the tag “Urgent”?");
    expect(DIALOG()?.textContent).toContain("It comes off 3 records");
    await userEvent.click(page.getByRole("button", { name: "Cancel", exact: true }).last());
    await expect.poll(DIALOG).toBeNull();
    expect(chipsOf("Sore knee")).toBe("Urgent");

    await userEvent.click(await found(DELETE));
    await found(DIALOG);
    await userEvent.click(page.getByRole("button", { name: "Delete tag" }));
    await device.settle();
    await expect.poll(DIALOG).toBeNull();
    await expect.poll(listed).toBe("Care home move,Knee");
    await expect.poll(() => chipsOf("Walked to the mailbox")).toBe("Knee");
    expect(chipsOf("Sore knee")).toBe("");
    expect(chipsOf("Sam's visit notes")).toBe("Knee");

    // The records stay; the tag and its links are gone, queued as deletes.
    expect(rowWith("Sore knee")).toBeTruthy();
    expect(await device.query("SELECT id FROM tag WHERE id = ?", [URGENT.id])).toEqual([]);
    expect(await device.query("SELECT id FROM record_tag WHERE tag_id = ?", [URGENT.id])).toEqual([]);
    expect(await device.query("SELECT id FROM timeline_entry WHERE deleted_at IS NULL")).toHaveLength(3);
    const deletes = (await device.queued()).filter((w) => w.op === "DELETE");
    expect(deletes.filter((w) => w.type === "record_tag")).toHaveLength(3);
    expect(deletes.filter((w) => w.type === "tag").map((w) => w.id)).toEqual([URGENT.id]);
  });
});

describe("the symptom edit sheet", () => {
  const SHEET_TAGS = () => document.querySelector<HTMLElement>("[data-entry-edit-tags]");
  const sheetChips = () =>
    [...(SHEET_TAGS()?.querySelectorAll("[data-tag-chip]") ?? [])]
      .map((c) => c.textContent?.trim())
      .join(",");
  const NAME = () => document.querySelector<HTMLInputElement>('[role=dialog] input[name="symptomName"]');

  test("tags and untags at once, never through Save", async () => {
    const device = await openTimeline({
      role: "caretaker",
      fixtures,
      url: `${TIMELINE_URL}/${SYMPTOM.id}/edit`,
    });
    await found(SHEET_TAGS);
    await expect.poll(sheetChips).toBe("Urgent");
    await found(NAME);

    // A typed name stays unsaved while the tags change.
    await userEvent.fill(await found(NAME), "Sore knee, edited");
    // The sheet's own buttons (the rows behind it have theirs).
    await userEvent.click(
      await found(() => SHEET_TAGS()?.querySelector<HTMLElement>("[data-quick-tag-add]")),
    );
    await found(PICKER);
    await userEvent.click(page.getByRole("checkbox", { name: "Knee" }));
    await device.settle();
    await userEvent.click(page.getByRole("button", { name: "Done", exact: true }));
    await expect.poll(PICKER).toBeNull();
    await expect.poll(sheetChips).toBe("Knee,Urgent");
    await expect.poll(() => chipsOf("Sore knee")).toBe("Knee,Urgent");

    await userEvent.click(
      await found(() => SHEET_TAGS()?.querySelector<HTMLElement>('button[aria-label="Remove tag Urgent"]')),
    );
    await device.settle();
    await expect.poll(sheetChips).toBe("Knee");
    const links = await device.query<{ tag_id: string }>("SELECT tag_id FROM record_tag WHERE entry_id = ?", [
      SYMPTOM.id,
    ]);
    expect(links.map((l) => l.tag_id)).toEqual([KNEE.id]);
    // The entry itself is unchanged: the name waits for Save, and nothing of it is queued.
    const [row] = await device.query<{ name: string }>(
      "SELECT json_extract(details, '$.name') AS name FROM timeline_entry WHERE id = ?",
      [SYMPTOM.id],
    );
    expect(row?.name).toBe("Sore knee");
    expect((await device.queued()).some((w) => w.type === "timeline_entry")).toBe(false);
    expect(NAME()?.value).toBe("Sore knee, edited");
  });
});
