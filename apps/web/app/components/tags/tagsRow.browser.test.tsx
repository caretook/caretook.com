import { tags as words } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fx, hoursAgo, tag } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { openTimeline, rows, SAM, TIMELINE_URL } from "../../routes/app/groups/timeline/timelineWorld";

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
    await waitUntil(() => rows().length > 0 || !!document.querySelector("[data-easy-list]"), "the timeline");
    expect(ADD()).toBeNull();
    expect(SHEET()).toBeNull();
  });
});
