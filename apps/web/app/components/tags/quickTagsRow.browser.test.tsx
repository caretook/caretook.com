import { recordTagId } from "@caretook/data/schema";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearRecentActions, recentActions } from "~/lib/app-shell/recentActions";
import { at, fx, recordTag, tag, TEST_GROUP } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { openOf, openTimeline, rowWith, TIMELINE_URL } from "../../routes/app/groups/timeline/timelineWorld";

// A row's tag chips (plain) sit above its stretched open target but only as
// wide as the chips: a tap on the rest of the tag line opens the entry, as
// anywhere else on the row (B-970: the full-width line swallowed the tap, and
// layout-offline's tap on the row's middle never opened its edit sheet).
// The one editable control (the edit sheet's): Add tag is an icon alone
// (lucide TagPlus); a remove untags at once and
// says "Removed tag: <name>" with Undo, which puts the same one link back; whoever
// can't tag sees the chips alone. The remove is recorded on Recent actions
// ("Removed tag: <name>"), so its Undo is the store's toast and stays on the
// group's Recent actions after the toast goes.

const NOW = Date.now();
const NOTE = fx.note({ occurredAt: at(new Date(NOW - 5 * 60_000)), text: "Walked to the mailbox" });
const URGENT = tag("Urgent");

const LINK = recordTag(URGENT.id, NOTE.id);
const world = () => [NOTE, URGENT, LINK];
const rowChips = () =>
  [...(rowWith("Walked to the mailbox")?.querySelectorAll("[data-tag-chip]") ?? [])]
    .map((c) => c.textContent?.trim())
    .join(",");
afterEach(() => clearRecentActions());

const chipsLineOf = (text: string) =>
  rowWith(text)?.querySelector<HTMLElement>("[data-tag-chip]")?.parentElement ?? null;
const SYMPTOM = fx.symptom({ occurredAt: at(new Date(NOW - 10 * 60_000)), name: "Sore knee" });
const SYMPTOM_LINK = recordTag(URGENT.id, SYMPTOM.id);
const SHEET_TAGS = () => document.querySelector<HTMLElement>("[data-entry-edit-tags]");
const symptomChips = () =>
  [...(rowWith("Sore knee")?.querySelectorAll("[data-tag-chip]") ?? [])]
    .map((c) => c.textContent?.trim())
    .join(",");

describe("a row's quick tags", () => {
  test("a tap beside the chips on the tag line opens the entry", async () => {
    await openTimeline({ role: "owner", fixtures: world() });
    const line = await found(() => chipsLineOf("Walked to the mailbox"));
    const li = rowWith("Walked to the mailbox")!;
    const box = line.getBoundingClientRect();
    const row = li.getBoundingClientRect();
    // The line ends with its controls, well short of the row's right column.
    const aside = li.querySelector("[data-entry-aside]")!.getBoundingClientRect();
    expect(aside.left - box.right).toBeGreaterThan(40);

    // What's on top between the two, at the tag line's height: the row's open target.
    const x = (box.right + aside.left) / 2;
    const y = box.top + box.height / 2;
    expect(document.elementFromPoint(x, y)).toBe(openOf(li));

    // A real tap there (actionability-checked, not forced) opens the entry.
    await userEvent.click(li, { position: { x: x - row.left, y: y - row.top } });
    await waitUntil(
      () => document.querySelector("h1")?.textContent === `Entry page ${NOTE.id}`,
      "the entry page",
    );
  });
});

describe("the one tag control", () => {
  test("a remove untags at once, goes on Recent actions, and Undo puts back the same one link", async () => {
    // On the symptom edit sheet: the one place an entry's tags are still editable in place.
    const device = await openTimeline({
      role: "owner",
      fixtures: [...world(), SYMPTOM, SYMPTOM_LINK],
      url: `${TIMELINE_URL}/${SYMPTOM.id}/edit`,
    });
    await found(SHEET_TAGS);
    await expect.poll(symptomChips).toBe("Urgent");
    const add = SHEET_TAGS()!.querySelector<HTMLElement>("[data-quick-tag-add]")!;
    // Add tag is the icon alone, named "Add tag", with the tag-with-a-plus icon.
    expect(add.getAttribute("aria-label")).toBe("Add tag");
    expect(add.textContent?.trim()).toBe("");
    expect(add.querySelector("svg.lucide-tag-plus")).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Remove tag Urgent" }));
    await device.settle();
    await expect.poll(symptomChips).toBe("");
    expect(await device.query("SELECT id FROM record_tag WHERE entry_id = ?", [SYMPTOM.id])).toEqual([]);

    const toast = page.getByRole("alertdialog", { name: "Removed tag: Urgent" });
    await expect.element(toast).toBeVisible();
    expect(recentActions(TEST_GROUP.id).map((a) => a.label)).toEqual(["Removed tag: Urgent"]);
    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    await device.settle();
    await expect.poll(symptomChips).toBe("Urgent");
    expect(await device.query("SELECT id FROM record_tag WHERE entry_id = ?", [SYMPTOM.id])).toEqual([
      { id: recordTagId(URGENT.id, SYMPTOM.id) },
    ]);
    // Undone, it leaves Recent actions.
    expect(recentActions(TEST_GROUP.id)).toEqual([]);
  });

  test("a viewer sees the chips with no × and no Add tag", async () => {
    await openTimeline({ role: "viewer", fixtures: world() });
    await expect.poll(rowChips).toBe("Urgent");
    const li = rowWith("Walked to the mailbox")!;
    expect(li.querySelector("[data-tag-remove], [data-quick-tag-add], [data-tag-more-open]")).toBeNull();
  });
});
