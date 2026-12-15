import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { at, fx, recordTag, tag } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { chipLabel, iconOf, openFilters, openTimeline, rowWith, unfold } from "./timelineWorld";

// The Filter sheet's chips wear the marks their rows do, on and off: a kind's
// icon in its accent, a member's avatar in their look, a tag's swatch in its
// color. A chip that is on is pressed, with a check after its label; the
// mark stays. All names are fictional.

const ROSA_ID = "5b0e3c71-8d2a-4f69-9c13-2e7a1d4b6f01";
const IVO_ID = "5b0e3c71-8d2a-4f69-9c13-2e7a1d4b6f02";
const ROSA = fx.user({ id: ROSA_ID, name: "Rosa Delgado", avatarColor: "jade" });
const IVO = fx.user({ id: IVO_ID, name: "Ivo Marsh" });
const URGENT = tag("Urgent", { color: "coral" });
const KNEE = tag("Knee", { color: "moss" });
const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
const WALK = fx.note({ occurredAt: minutesAgo(5), createdBy: ROSA_ID, text: "Rosa's walk note" });
const LUNCH = fx.note({ occurredAt: minutesAgo(10), createdBy: IVO_ID, text: "Ivo's lunch note" });
const FIXTURES = [
  ROSA,
  fx.member({ userId: ROSA_ID }),
  IVO,
  fx.member({ userId: IVO_ID }),
  URGENT,
  KNEE,
  WALK,
  LUNCH,
  recordTag(URGENT.id, WALK.id),
  recordTag(KNEE.id, WALK.id),
];

/** A section's chip in the sheet, by its section id and label. */
const chipIn = (sectionId: string, label: string) =>
  [
    ...document.querySelectorAll<HTMLButtonElement>(`[data-filter-section="${sectionId}"] ul > li > button`),
  ].find((b) => chipLabel(b) === label);
const isOn = (chip: HTMLButtonElement | undefined) =>
  chip?.getAttribute("aria-pressed") === "true" && !!chip.querySelector("[data-filter-on]");
const isOff = (chip: HTMLButtonElement | undefined) =>
  chip?.getAttribute("aria-pressed") === "false" && !chip.querySelector("[data-filter-on]");
const fill = (el: Element | null | undefined) => (el ? getComputedStyle(el).backgroundColor : null);

describe("the Filter sheet's marks", () => {
  test("each chip keeps its kind icon, member avatar or tag swatch, on or off; on adds a check", async () => {
    await openTimeline({ fixtures: FIXTURES });
    const noteIcon = (
      await found(() => rowWith("Rosa's walk note") && iconOf(rowWith("Rosa's walk note")!))
    ).querySelector("[data-icon-chip]");
    await openFilters();
    await unfold("author");
    await unfold("tag");

    const notes = await found(() => chipIn("kind", "Notes"));
    await userEvent.click(notes);
    const rosa = await found(() => chipIn("author", "Rosa Delgado"));
    await userEvent.click(rosa);
    const urgent = await found(() => chipIn("tag", "Urgent"));
    await userEvent.click(urgent);
    await waitUntil(() => isOn(chipIn("kind", "Notes")), "Notes on");
    await waitUntil(() => isOn(chipIn("author", "Rosa Delgado")), "Rosa on");
    await waitUntil(() => isOn(chipIn("tag", "Urgent")), "Urgent on");

    // Kinds: the row's icon in the row's accent, on and off.
    const otherKind = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-filter-section="kind"] ul > li > button'),
    ].find((b) => b !== chipIn("kind", "Notes"));
    expect(isOff(otherKind)).toBe(true);
    const onIcon = chipIn("kind", "Notes")?.querySelector("[data-icon-chip]");
    expect(fill(onIcon)).toBe(fill(noteIcon));
    expect(otherKind?.querySelector("[data-icon-chip]")).not.toBeNull();

    // People: each member's avatar in their look.
    expect(
      chipIn("author", "Rosa Delgado")?.querySelector<HTMLElement>("[data-avatar-color]")?.dataset
        .avatarColor,
    ).toBe("jade");
    const ivo = await found(() => chipIn("author", "Ivo Marsh"));
    expect(isOff(ivo)).toBe(true);
    expect(ivo.querySelector<HTMLElement>("[data-avatar-color]")?.hasAttribute("data-avatar-default")).toBe(
      true,
    );

    // Tags: each tag's swatch in its color.
    expect(chipIn("tag", "Urgent")?.querySelector<HTMLElement>("[data-tag-swatch]")?.dataset.tagSwatch).toBe(
      "coral",
    );
    const knee = chipIn("tag", "Knee");
    expect(isOff(knee)).toBe(true);
    expect(knee?.querySelector<HTMLElement>("[data-tag-swatch]")?.dataset.tagSwatch).toBe("moss");
  });
});
