import { recordTagId } from "@caretook/data/schema";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearRecentActions, recentActions } from "~/lib/app-shell/recentActions";
import { at, fx, recordTag, tag, TEST_GROUP } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { openOf, openTimeline, rowWith } from "../../routes/app/groups/timeline/timelineWorld";

// A row's quick tags sit above its stretched open target (`QuickTags`,
// `relative z-10`) but only as wide as the chips and "Add tag": a tap on the
// rest of the tag line opens the entry, as anywhere else on the row (B-970:
// the full-width line swallowed the tap, and layout-offline's tap on the
// row's middle never opened its edit sheet).
// The one control everywhere: Add tag is an icon alone
// (lucide TagPlus) on rows, pages and sheets; a remove untags at once and
// says "Removed tag: <name>" with Undo, which puts the same one link back; whoever
// can't tag sees the chips alone. The remove is recorded on Recent actions
// ("Removed tag: <name>"), so its Undo is the store's toast and stays on the
// group's Recent actions after the toast goes.

const NOTE = fx.note({ occurredAt: at(new Date(Date.now() - 5 * 60_000)), text: "Walked to the mailbox" });
const URGENT = tag("Urgent");

const LINK = recordTag(URGENT.id, NOTE.id);
const world = () => [NOTE, URGENT, LINK];
const rowChips = () =>
  [...(rowWith("Walked to the mailbox")?.querySelectorAll("[data-tag-chip]") ?? [])]
    .map((c) => c.textContent?.trim())
    .join(",");
afterEach(() => clearRecentActions());

const quickTagsOf = (text: string) => rowWith(text)?.querySelector<HTMLElement>("[data-quick-tags]") ?? null;

describe("a row's quick tags", () => {
  test("a tap beside the chips on the tag line opens the entry; Add tag stays on top", async () => {
    await openTimeline({ role: "owner", fixtures: world() });
    const line = await found(() => quickTagsOf("Walked to the mailbox"));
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

    // Add tag is still its own control, above the target.
    const add = line.querySelector<HTMLElement>("[data-quick-tag-add]")!;
    // Add tag is the icon alone, named "Add tag", with the tag-with-a-plus icon.
    expect(add.getAttribute("aria-label")).toBe("Add tag");
    expect(add.textContent?.trim()).toBe("");
    expect(add.querySelector("svg.lucide-tag-plus")).not.toBeNull();
    const a = add.getBoundingClientRect();
    expect(add.contains(document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2))).toBe(true);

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
    const device = await openTimeline({ role: "owner", fixtures: world() });
    await expect.poll(rowChips).toBe("Urgent");
    await userEvent.click(page.getByRole("button", { name: "Remove tag Urgent" }));
    await device.settle();
    await expect.poll(rowChips).toBe("");
    expect(await device.query("SELECT id FROM record_tag WHERE entry_id = ?", [NOTE.id])).toEqual([]);

    const toast = page.getByRole("alertdialog", { name: "Removed tag: Urgent" });
    await expect.element(toast).toBeVisible();
    expect(recentActions(TEST_GROUP.id).map((a) => a.label)).toEqual(["Removed tag: Urgent"]);
    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    await device.settle();
    await expect.poll(rowChips).toBe("Urgent");
    expect(await device.query("SELECT id FROM record_tag WHERE entry_id = ?", [NOTE.id])).toEqual([
      { id: recordTagId(URGENT.id, NOTE.id) },
    ]);
    // Undone, it leaves Recent actions.
    expect(recentActions(TEST_GROUP.id)).toEqual([]);
    // The row was never opened.
    expect(document.querySelector("h1")?.textContent).not.toBe(`Entry page ${NOTE.id}`);
  });

  test("a viewer sees the chips with no × and no Add tag", async () => {
    await openTimeline({ role: "viewer", fixtures: world() });
    await expect.poll(rowChips).toBe("Urgent");
    const li = rowWith("Walked to the mailbox")!;
    expect(li.querySelector("[data-tag-remove], [data-quick-tag-add], [data-tag-more-open]")).toBeNull();
  });
});
