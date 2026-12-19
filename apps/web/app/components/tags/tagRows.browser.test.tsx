import { recordTagId } from "@caretook/data/schema";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearRecentActions, recentActions } from "~/lib/app-shell/recentActions";
import { at, fx, recordTag, tag, TEST_GROUP, hoursAgo } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import {
  openOf,
  openTimeline,
  rowWith,
  TIMELINE_URL,
  rows,
  SAM,
} from "../../routes/app/groups/timeline/timelineWorld";
import { TagPlus } from "lucide-react";
import { renderInRouter } from "../../../test/device";
import { expectGhostHover } from "../../../test/ghostHover";
import { Button } from "../ui";
import { TagChips } from "./TagChips";
import { tags as words } from "@caretook/data/i18n";

describe("quick tags row", () => {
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
});

describe("tag chips", () => {
  // Add tag is the chips' list's last item. On the chips' line it keeps a wider
  // gap from the last one (10px: the chips' 4px gap and that item's 6px right
  // padding) and their centre line (B-1021); wrapped to a line of its own, it
  // starts flush with the chips' left edge (B-1023: its 6px left margin went
  // with it, as in a ~238px medication row or a ~246px provider header).

  const TAGS = [
    { id: "t1", name: "Pharmacy", color: "teal" },
    { id: "t2", name: "Refill", color: null },
    { id: "t3", name: "Morning", color: "amber" },
  ];

  const box = (el: Element) => el.getBoundingClientRect();
  const mid = (el: Element) => box(el).top + box(el).height / 2;

  const renderChips = async () => {
    await renderInRouter(
      <div data-testid="column" style={{ width: 400 }}>
        <TagChips
          tags={TAGS}
          max={2}
          onRemove={() => undefined}
          onMore={() => undefined}
          add={
            <Button
              variant="ghost"
              size="xs"
              icon={TagPlus}
              label="Add tag"
              onClick={() => undefined}
              data-quick-tag-add=""
            />
          }
        />
      </div>,
    );
    const list = await found(() => document.querySelector<HTMLElement>("[data-tag-chips]"));
    return {
      column: document.querySelector<HTMLElement>('[data-testid="column"]'),
      list,
      add: list.querySelector<HTMLElement>("[data-quick-tag-add]"),
      chips: [...list.querySelectorAll("[data-tag-chip], [data-tag-more]")],
    };
  };

  describe("Add tag in the chips' wrap (B-1021, B-1023)", () => {
    test("on the chips' line it keeps its gap from the last chip and their centre line", async () => {
      const { add, chips } = await renderChips();
      expect(add).not.toBeNull();
      expect(chips).toHaveLength(3);
      const more = chips.at(-1);
      expect(more?.hasAttribute("data-tag-more")).toBe(true);
      if (!add || !more) return;

      expect(box(add).top).toBeLessThan(box(more).bottom);
      expect(Math.abs(box(add).left - box(more).right - 10)).toBeLessThanOrEqual(1);
      for (const chip of chips) expect(Math.abs(mid(add) - mid(chip))).toBeLessThanOrEqual(1);
    });

    test("wrapped to a line of its own, it starts flush with the first chip", async () => {
      const { column, list, add, chips } = await renderChips();
      const more = list.querySelector("[data-tag-more]")?.closest("li");
      const first = chips[0];
      expect(column && add && more && first).toBeTruthy();
      if (!column || !add || !more || !first) return;

      // Just room for the two chips and "+1" (with its padding), not Add tag.
      const width = Math.ceil(box(more).right - box(list).left) + 2;
      column.style.width = `${width}px`;
      await waitUntil(() => box(add).top >= box(more).bottom, "Add tag on a line of its own");

      // The chips stay on the first line together.
      expect(new Set(chips.map((c) => Math.round(box(c).top))).size).toBe(1);
      expect(Math.abs(box(add).left - box(first).left)).toBeLessThanOrEqual(1);
    });
  });

  test("the +N chip, a button, takes the kit's ghost fill when hovered (B-1574)", async () => {
    const { list } = await renderChips();
    await expectGhostHover(await found(() => list.querySelector<HTMLElement>("[data-tag-more-open]")));
  });
});

describe("tags row", () => {
  // The Tags row on an entry's edit sheet (`QuickTags` `look="row"` in a
  // `FormRow`): its title, "None" while empty, Add tag as its control, and a
  // tag change that never counts as the form's own. Who can't change the entry
  // gets no sheet, so no control.

  const MED = fx.medication();
  const SYMPTOM = fx.symptom({ occurredAt: hoursAgo(1), name: "Sore knee" });
  const SAMS_DOSE = fx.dose({ medicationId: MED.id, occurredAt: hoursAgo(2), createdBy: SAM.id });
  const URGENT = tag("Urgent");
  const fixtures = [SAM, MED, SYMPTOM, SAMS_DOSE, URGENT];

  const { chips } = words.text;

  const SHEET = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
  const ROW = () => document.querySelector<HTMLElement>("[data-entry-edit-tags] [role=group]");
  const ADD = () => document.querySelector<HTMLElement>("[data-entry-edit-tags] [data-quick-tag-add]");
  const PICKER = () => document.querySelector<HTMLElement>("[data-tag-picker]");
  const DIALOG = () => document.querySelector("dialog[open]");
  const chipNames = () =>
    [...(ROW()?.querySelectorAll("[data-tag-chip]") ?? [])].map((c) => c.textContent?.trim()).join(",");
  /** What the row says besides its chips and controls: its title, and "None" while empty. */
  const said = () => ROW()?.textContent;

  describe("the Tags row on an edit sheet", () => {
    test("titled, says None, adds and removes; a tag change alone closes without asking", async () => {
      const device = await openTimeline({
        role: "caretaker",
        fixtures,
        url: `${TIMELINE_URL}/${SYMPTOM.id}/edit`,
      });
      await found(ROW);
      await expect.element(page.getByRole("group", { name: chips.label })).toBeVisible();
      await expect.poll(said).toBe(`${chips.label}${chips.none}`);

      await userEvent.click(await found(ADD));
      await found(PICKER);
      await userEvent.click(page.getByRole("checkbox", { name: "Urgent" }));
      await device.settle();
      await userEvent.click(page.getByRole("button", { name: words.text.picker.done, exact: true }));
      await expect.poll(PICKER).toBeNull();
      await expect.poll(chipNames).toBe("Urgent");
      expect(said()).not.toContain(chips.none);

      await userEvent.click(page.getByRole("button", { name: "Remove tag Urgent" }));
      await device.settle();
      await expect.poll(said).toBe(`${chips.label}${chips.none}`);

      await userEvent.keyboard("{Escape}");
      await waitUntil(() => !SHEET(), "the sheet closed");
      expect(DIALOG()).toBeNull();
    });

    test.each(["viewer", "easy_helper"] as const)("%s gets no control on another's dose", async (role) => {
      await openTimeline({ role, fixtures, url: `${TIMELINE_URL}/${SAMS_DOSE.id}/edit` });
      // Sent to the timeline instead of the sheet.
      await waitUntil(
        () => rows().length > 0 || !!document.querySelector("[data-easy-list]"),
        "the timeline",
      );
      expect(ADD()).toBeNull();
      expect(SHEET()).toBeNull();
    });
  });
});
