import type { Fixture, GroupRole } from "../../../../../test/fixtures";

import { describe, expect, test } from "vitest";
import * as booklet from "./route";
import {
  ANSWER_LINES,
  BLANK_QUESTIONS,
  page as visitNotesPage,
  VISIT_MED_CHANGE_ROWS,
  visitWhen,
} from "./pages/visitNotes";
import { VISIT_PREP_HEADING } from "../../../../lib/appointments/visitPrep";
import { renderWithDevice } from "../../../../../test/device";
import {
  at,
  entryTodo,
  fx,
  hoursAgo,
  TEST_GROUP,
  TEST_TIME_ZONE,
  TEST_USER,
  todo,
} from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";

// The booklet's visit notes: a sheet per Event in the next 14 days (not
// cancelled), soonest first, each with the Event's title, day and time,
// place and providers; "Since your last visit" when visit prep has something
// to say; the Event's open linked todos as questions with answer lines, then
// blank pairs; the shared medication change rows; follow-up lines. With no
// Events, one blank sheet.

const BASE = `/app/groups/${TEST_GROUP.id}/booklet`;
const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };
// Every role that opens the booklet (the easy roles never reach it).
const ROLES: GroupRole[] = ["owner", "admin", "caretaker", "viewer"];

const H = 3_600_000;
const ahead = (hours: number) => new Date(Date.now() + hours * H);

const LARK = fx.provider({ name: "Dr. Mira Lark" });
const ORTIZ = fx.provider({ name: "Dr. Ben Ortiz", address: "40 Harbor Rd, Springfield" });
const LAST_VISIT = fx.event({ title: "Checkup with Dr. Lark", occurredAt: hoursAgo(20 * 24) });
const LISINOPRIL = fx.medication();
// Since the last visit with Dr. Lark: in that Event's summary.
const STARTED = fx.medicationChange({ medicationId: LISINOPRIL.id, occurredAt: hoursAgo(5 * 24) });

const SOON_AT = ahead(2 * 24);
const SOON_ENDS = ahead(2 * 24 + 1);
const SOON = fx.event({
  title: "Visit with Dr. Lark",
  occurredAt: at(SOON_AT),
  endsAt: at(SOON_ENDS),
  place: "Lark Clinic, 12 Elm St",
});
const LATER_AT = ahead(6 * 24);
// No place typed: the provider's address prints.
const LATER = fx.event({ title: "Heart check", occurredAt: at(LATER_AT) });
const CANCELLED = fx.event({ title: "Dentist", occurredAt: at(ahead(4 * 24)), cancelledAt: hoursAgo(1) });
const FAR = fx.event({ title: "Eye exam", occurredAt: at(ahead(20 * 24)) });

const OPEN_TODO = todo({ title: "Ask about the dizzy spells" });
const DONE_TODO = todo({ title: "Bring the pill box", doneAt: hoursAgo(2), doneBy: TEST_USER.id });

const base = (role: GroupRole): Fixture[] => [
  fx.group(),
  fx.recipient(),
  fx.member({ userId: TEST_USER.id, role }),
];

const world = (): Fixture[] => [
  LARK,
  ORTIZ,
  LAST_VISIT,
  fx.link(LAST_VISIT.id, LARK.id),
  LISINOPRIL,
  STARTED,
  // Later first, so the order comes from the sheet, not the seed.
  LATER,
  fx.link(LATER.id, ORTIZ.id),
  SOON,
  fx.link(SOON.id, LARK.id),
  CANCELLED,
  fx.link(CANCELLED.id, LARK.id),
  FAR,
  OPEN_TODO,
  DONE_TODO,
  entryTodo(SOON.id, OPEN_TODO.id),
  entryTodo(SOON.id, DONE_TODO.id),
];

const open = (fixtures: Fixture[], role: GroupRole = "owner", url = `${BASE}?pages=${visitNotesPage.id}`) =>
  renderWithDevice({ route: ROUTE, url, role, bareDevice: true, fixtures: [...base(role), ...fixtures] });

const sheet = () => document.querySelector(`main [data-booklet-page="${visitNotesPage.id}"]`);
const sections = () => [...(sheet()?.querySelectorAll<HTMLElement>("[data-visit-notes]") ?? [])];
const section = (id: string) => sheet()?.querySelector<HTMLElement>(`[data-visit-notes="${id}"]`);
const field = (el: Element | null | undefined, name: string) =>
  el?.querySelector(`[data-visit-field="${name}"]`)?.textContent?.trim();
const pick = () =>
  document.querySelector<HTMLInputElement>(`main [data-booklet-pick="${visitNotesPage.id}"]`);
const ready = async () => {
  await expect.element(getByCss(`main [data-booklet-page="${visitNotesPage.id}"]`)).toBeInTheDocument();
  await expect.poll(() => sections().length).toBeGreaterThan(0);
};

describe("the booklet's visit notes", () => {
  test("a sheet per upcoming Event, soonest first, each with its title, day and time, place and providers; cancelled and far-off ones get none", async () => {
    await open(world());
    await ready();
    expect(sections().map((s) => s.dataset.visitNotes)).toEqual([SOON.id, LATER.id]);

    const soon = section(SOON.id);
    expect(field(soon, "title")).toBe("Visit with Dr. Lark");
    expect(field(soon, "when")).toBe(
      visitWhen(
        {
          id: SOON.id,
          occurredAt: SOON_AT.toISOString(),
          endsAt: SOON_ENDS.toISOString(),
          timeZone: TEST_TIME_ZONE,
        },
        TEST_TIME_ZONE,
      ),
    );
    expect(field(soon, "place")).toBe("Lark Clinic, 12 Elm St");
    expect(field(soon, "providers")).toBe("With Dr. Mira Lark");

    const later = section(LATER.id);
    expect(field(later, "title")).toBe("Heart check");
    expect(field(later, "when")).toBe(
      visitWhen(
        { id: LATER.id, occurredAt: LATER_AT.toISOString(), timeZone: TEST_TIME_ZONE },
        TEST_TIME_ZONE,
      ),
    );
    expect(field(later, "place")).toBe("40 Harbor Rd, Springfield");
    expect(field(later, "providers")).toBe("With Dr. Ben Ortiz");

    // Each sheet but the first starts a new sheet of paper, under the booklet's header and the marks.
    expect(sections().map((s) => s.classList.contains("print:break-before-page"))).toEqual([false, true]);
    for (const s of sections()) {
      expect(field(s, "title")).toBeTruthy();
      expect(s.querySelector("[data-booklet-field=title]")?.textContent?.trim()).toBe(visitNotesPage.title);
      expect(s.querySelector("[data-booklet-marks]")?.textContent?.trim()).toBe(visitNotesPage.marks);
    }
  });

  test("an open linked todo is a question with answer lines, a done one isn't printed, and blank questions follow", async () => {
    await open(world());
    await ready();
    const questions = [...(section(SOON.id)?.querySelectorAll<HTMLElement>("[data-visit-question]") ?? [])];
    expect(questions.map((q) => q.dataset.visitQuestion)).toEqual([
      OPEN_TODO.id,
      ...Array<string>(BLANK_QUESTIONS).fill(""),
    ]);
    expect(field(questions[0], "question")).toBe("Ask about the dizzy spells");
    expect(questions[0]?.querySelectorAll("[data-booklet-write-line]")).toHaveLength(ANSWER_LINES);
    // A blank pair: a line for the question, then the answer's.
    expect(questions[1]?.querySelectorAll("[data-booklet-write-line]")).toHaveLength(1 + ANSWER_LINES);
    expect(section(SOON.id)?.textContent).not.toContain("Bring the pill box");

    // The other Event has no linked todos: blank questions only.
    expect(
      [...(section(LATER.id)?.querySelectorAll<HTMLElement>("[data-visit-question]") ?? [])].map(
        (q) => q.dataset.visitQuestion,
      ),
    ).toEqual(Array<string>(BLANK_QUESTIONS).fill(""));
  });

  test("an Event whose provider had a past visit shows what's changed since; one with nothing to summarise leaves it out", async () => {
    await open(world());
    await ready();
    const summary = () => section(SOON.id)?.querySelector("[data-visit-summary]")?.textContent ?? "";
    await expect.poll(summary).toContain(VISIT_PREP_HEADING);
    expect(summary()).toContain("Medication changes");
    expect(summary()).toContain("Lisinopril");
  });

  test("with nothing logged, an Event's sheet has no summary", async () => {
    const quiet = fx.event({ title: "Quiet visit", occurredAt: at(ahead(3 * 24)) });
    await open([quiet]);
    await ready();
    expect(sections().map((s) => s.dataset.visitNotes)).toEqual([quiet.id]);
    expect(section(quiet.id)?.querySelector("[data-visit-summary]")).toBeNull();
  });

  test("each sheet has the shared medication change rows and follow-up lines", async () => {
    await open(world());
    await ready();
    for (const s of sections()) {
      expect(s.querySelectorAll("[data-visit-med-changes] [data-med-change-row]")).toHaveLength(
        VISIT_MED_CHANGE_ROWS,
      );
      expect(s.querySelectorAll("[data-visit-follow-ups] [data-booklet-write-line]").length).toBeGreaterThan(
        0,
      );
    }
  });

  test("with no upcoming Events, one blank sheet prints, with lines for the Event and the shared rows", async () => {
    await open([CANCELLED, FAR]);
    await ready();
    expect(sections().map((s) => s.dataset.visitNotes)).toEqual([""]);
    const blank = sections()[0];
    expect(blank?.querySelectorAll("[data-visit-event] [data-booklet-write-line]")).toHaveLength(4);
    expect(blank?.querySelector("[data-visit-summary]")).toBeNull();
    expect(blank?.querySelectorAll("[data-visit-question]")).toHaveLength(BLANK_QUESTIONS);
    expect(blank?.querySelectorAll("[data-med-change-row]")).toHaveLength(VISIT_MED_CHANGE_ROWS);
  });

  test.each(ROLES)("a %s gets it in the checklist", async (role) => {
    await open([], role, BASE);
    await expect.poll(() => pick()?.checked).toBe(true);
  });
});
