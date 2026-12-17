import type { TimelineEntryKind } from "@caretook/data/schema";
import type { KindChip } from "~/lib/timeline/entryDisplay";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderWithDevice } from "../../../../../test/device";
import { rgba } from "../../../../../test/contrast";
import { at, condition, conditionChangeEntry, fx } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { medicationTypeFill } from "~/components/medications";
import { accentClass } from "~/components/ui";
import { entryKind, entryKinds } from "@caretook/data/labels/timeline";
import { KIND_META, TODO_CHIP } from "~/lib/timeline/entryDisplay";
import { isTimelineKind } from "~/lib/timeline/timelineFilters";
import * as timeline from "./timelineWithBox";
import { iconOf, openTimeline, rowOf, TIMELINE_URL } from "./timelineWorld";

// The entry-type colours as painted: a timeline day with one entry of every
// kind, and quick entry's cards. Each chip paints its kind's accent (a dose,
// its medication's type color), never a status colour, and keeps its icon and name.

const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
const MEDICATION = fx.medication({
  name: "Metformin",
  strength: "500 mg",
  dose: "1 tablet",
  type: "prescription",
});
const HIP = condition({ name: "Hip fracture" });

const EVERY_KIND = [
  MEDICATION,
  HIP,
  fx.note({ occurredAt: minutesAgo(5), text: "A quiet morning" }),
  fx.symptom({ occurredAt: minutesAgo(10), name: "Dizzy" }),
  fx.event({ occurredAt: minutesAgo(15), title: "Clinic visit", text: "Went well." }),
  fx.vital({ occurredAt: minutesAgo(20), readings: [{ type: "heartRate", value: 66 }] } as never),
  fx.dose({ occurredAt: minutesAgo(25), medicationId: MEDICATION.id }),
  fx.medicationChange({ occurredAt: minutesAgo(30), medicationId: MEDICATION.id }),
  conditionChangeEntry({ occurredAt: minutesAgo(35), conditionId: HIP.id, conditionName: "Hip fracture" }),
  fx.nutrition({ occurredAt: minutesAgo(40), title: "Lunch" }),
  fx.labResults({ occurredAt: minutesAgo(45), text: "Iron is a little low" }),
];

// Only the kinds the Timeline lists show a row; a kind joining TIMELINE_KINDS needs a fixture in EVERY_KIND.
const KINDS = (Object.keys(KIND_META) as TimelineEntryKind[]).filter((kind) => isTimelineKind(kind));
const STATUSES = ["bg-warning", "bg-error", "bg-success", "bg-info"];

const fill = (el: Element) => rgba(getComputedStyle(el).backgroundColor);

/** What a class paints, from a probe beside the screen. */
const painted = (classes: string) => {
  const probe = document.createElement("span");
  probe.className = classes;
  document.body.append(probe);
  const colour = fill(probe);
  probe.remove();
  return colour;
};

describe("entry colours", () => {
  test.each(["light", "dark"] as const)("a day with every kind, in %s", async (theme) => {
    await openTimeline({ fixtures: EVERY_KIND, theme });
    for (const kind of KINDS) {
      const { accent, look } = KIND_META[kind];
      const [label, plural] = [entryKind[kind], entryKinds[kind]];
      const row = await found(() => rowOf(label));
      const link = iconOf(row);
      expect(link.getAttribute("aria-label"), kind).toBe(`Show only ${plural.toLowerCase()}`);
      // A dose wears its medication's own icon, in its type's color (B-2510).
      const dose = kind === "dose";
      const chip = await found(() =>
        link.querySelector(dose ? "[data-medication-icon]" : "[data-icon-chip]"),
      );
      expect(chip.querySelector("svg"), kind).not.toBeNull();
      const expected = dose ? medicationTypeFill("prescription")! : accentClass(accent, look);
      expect(fill(chip), kind).toEqual(painted(expected));
      for (const status of STATUSES) expect(fill(chip), `${kind} / ${status}`).not.toEqual(painted(status));
    }
  });
});

describe("quick entry's cards", () => {
  test("a card per kind takes its accent, and the to-do is soft orange", async () => {
    await renderWithDevice({
      route: { path: "/app/groups/:groupId/timeline", module: timeline },
      url: TIMELINE_URL,
      fixtures: [MEDICATION],
    });
    const box = page.getByRole("textbox", { name: "What happened?" });
    const expectCards = async (expected: Record<string, KindChip>) => {
      for (const [kind, { accent, look }] of Object.entries(expected)) {
        const chip = await found(() =>
          document.querySelector(`[data-quick-card="${kind}"] [data-icon-chip]`),
        );
        expect(fill(chip), kind).toEqual(painted(accentClass(accent, look)));
      }
    };
    // `n:` and `e:` keep the rest of their line, so each closes a line of its own.
    await userEvent.fill(box, "bp 120/80, gave metformin, pain 4, todo: call the pharmacy, n: slept well");
    await expectCards({
      vital: KIND_META.vital,
      dose: KIND_META.dose,
      symptom: KIND_META.symptom,
      todo: TODO_CHIP,
      note: KIND_META.note,
    });
    const todo = await found(() => document.querySelector('[data-quick-card="todo"] [data-icon-chip]'));
    expect(fill(todo)).toEqual(painted(accentClass("orange", "soft")));
    await userEvent.fill(box, "e: Clinic visit");
    await expectCards({ event: KIND_META.event });
  });
});
