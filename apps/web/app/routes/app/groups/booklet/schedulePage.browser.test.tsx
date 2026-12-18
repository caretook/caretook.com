import type { ScheduleSlot } from "@caretook/data/schema";
import type { Fixtures, GroupRole } from "../../../../../test/fixtures";

import { clockText, zonedInstant } from "@caretook/data/domain";
import { REMOVED_PASS } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import * as booklet from "./route";
import { page as schedulePage } from "./pages/schedule";
import { applyLanguage } from "~/lib/i18n/language";
import { activeWords } from "~/lib/i18n/useWords";
import { renderWithDevice } from "../../../../../test/device";
import {
  at,
  fx,
  medicationPass,
  pgJson,
  TEST_GROUP,
  TEST_TIME_ZONE,
  TEST_USER,
} from "../../../../../test/fixtures";

// The booklet's schedule sheet: the Med times in time order with their
// current medications and amounts, times of their own, then every few hours
// and as needed in words; then the next 14 days' Events by day, all-day
// first, with time, place and providers; cancelled and later ones left out.
// The test clock is Wednesday, Jun 9, 2027, 12:00 in Los Angeles, the
// recipient's zone, in which the sheet lists days and times whatever the
// device's zone (New York in the second-zone run).

const URL = `/app/groups/${TEST_GROUP.id}/booklet?pages=schedule`;
const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

const pad = (n: number) => String(n).padStart(2, "0");
/** `hour`:`minute` on June `day`, 2027, in the recipient's zone (an all-day Event's midnight there). */
const june = (day: number, hour = 0, minute = 0) =>
  at(zonedInstant(`2027-06-${pad(day)}`, `${pad(hour)}:${pad(minute)}`, TEST_TIME_ZONE));

// Evening is made first: the sheet orders by time, not by insertion.
const EVENING = medicationPass({ name: "Evening", time: "20:00", sortOrder: 1 });
const MORNING = medicationPass({ name: "Morning", time: "08:00", sortOrder: 0 });

const LISINOPRIL = fx.medication({
  name: "Lisinopril",
  strength: "10 mg",
  dose: "1 tablet",
  schedule: { type: "scheduled", slots: [{ passId: MORNING.id }] },
});
const METFORMIN = fx.medication({
  name: "Metformin",
  strength: "500 mg",
  dose: "1 tablet",
  schedule: {
    type: "scheduled",
    slots: [{ passId: MORNING.id, amount: "2 tablets" }, { passId: EVENING.id }],
  },
});
const VITAMIN_D = fx.medication({
  name: "Vitamin D",
  strength: "1000 IU",
  dose: "1 capsule",
  type: "supplement",
  schedule: { type: "scheduled", slots: [{ time: "14:00" }] },
});
const ACETAMINOPHEN = fx.medication({
  name: "Acetaminophen",
  strength: "500 mg",
  dose: "2 tablets",
  type: "otc",
  schedule: { type: "interval", everyMinutes: 360, from: "given", startsAt: "2027-06-01T15:00:00.000Z" },
});
const ONDANSETRON = fx.medication({
  name: "Ondansetron",
  strength: "4 mg",
  dose: "1 tablet",
  schedule: { type: "asNeeded", maxPerDay: 3 },
});
const AMOXICILLIN = fx.medication({
  name: "Amoxicillin",
  strength: "250 mg",
  status: "completed",
  stoppedOn: "2027-06-01",
  schedule: { type: "scheduled", slots: [{ passId: MORNING.id }] },
});

const TRAN = fx.provider({ name: "Dr. Ana Tran", specialty: "Cardiology" });
const CARDIOLOGY = fx.event({
  title: "Cardiology follow-up",
  occurredAt: june(10, 10, 30),
  endsAt: june(10, 11, 15),
  place: "48 Harbor Way",
});
const HOSPICE = fx.event({ title: "Hospice intake visit", occurredAt: june(10), allDay: 1 });
const RIDE = fx.event({ title: "Ride to the senior center", occurredAt: june(12, 9) });
const DENTIST = fx.event({ title: "Dental cleaning", occurredAt: june(11, 11), cancelledAt: june(8, 9) });
const LATER = fx.event({ title: "Eye doctor", occurredAt: june(29, 13) });
const PAST = fx.event({ title: "Blood draw", occurredAt: june(8, 8) });

const MEDICATIONS = [
  EVENING,
  MORNING,
  LISINOPRIL,
  METFORMIN,
  VITAMIN_D,
  ACETAMINOPHEN,
  ONDANSETRON,
  AMOXICILLIN,
];
const EVENTS = [TRAN, CARDIOLOGY, fx.link(CARDIOLOGY.id, TRAN.id), HOSPICE, RIDE, DENTIST, LATER, PAST];

const open = ({
  role = "owner",
  world = [MEDICATIONS, EVENTS],
}: { role?: GroupRole; world?: Fixtures } = {}) =>
  renderWithDevice({
    route: ROUTE,
    url: URL,
    role,
    bareDevice: true,
    fixtures: [fx.group(), fx.recipient(), fx.member({ userId: TEST_USER.id, role }), world],
  });

const sheet = () => document.querySelector("main [data-booklet-page=schedule]");
const text = (root: Element | null | undefined, field: string) =>
  root?.querySelector(`[data-schedule-field="${field}"]`)?.textContent?.trim() ?? null;
const medicationsOf = (slot: Element) =>
  [...slot.querySelectorAll("[data-schedule-medication]")].map((row) => row.textContent?.trim());
/** A stored time as the sheet writes it: the clock of the language in use. */
const clockAs = (time: string) => clockText(time, activeWords());
const slots = () =>
  [...(sheet()?.querySelectorAll<HTMLElement>("[data-schedule-slot]") ?? [])].map((slot) => ({
    kind: slot.dataset.scheduleSlot,
    heading: slot.querySelector("p")?.textContent?.trim(),
    medications: medicationsOf(slot),
  }));
const days = () =>
  [...(sheet()?.querySelectorAll<HTMLElement>("[data-schedule-day]") ?? [])].map((day) => ({
    day: day.dataset.scheduleDay,
    events: [...day.querySelectorAll("[data-schedule-event]")].map((event) => ({
      time: text(event, "time"),
      title: text(event, "title"),
      place: text(event, "place"),
      providers: text(event, "providers"),
    })),
  }));
const picked = () => document.querySelector<HTMLInputElement>("main [data-booklet-pick=schedule]")?.checked;

describe("the booklet's schedule sheet", () => {
  test("each Med time in time order with its medications and amounts, then own times, every few hours and as needed in words; then the next 14 days' Events, and one added on another device shows live", async () => {
    const device = await open();
    await expect.poll(slots).toEqual([
      {
        kind: "pass",
        heading: `Morning ${clockAs("08:00")}`,
        medications: ["Lisinopril 10 mg · 1 tablet", "Metformin 500 mg · 2 tablets"],
      },
      { kind: "pass", heading: `Evening ${clockAs("20:00")}`, medications: ["Metformin 500 mg · 1 tablet"] },
      { kind: "time", heading: clockAs("14:00"), medications: ["Vitamin D 1000 IU · 1 capsule"] },
      {
        kind: "interval",
        heading: "Every few hours",
        medications: ["Acetaminophen 500 mg · 2 tablets · Every 6 hours, from when given"],
      },
      {
        kind: "asNeeded",
        heading: "As needed",
        medications: ["Ondansetron 4 mg · 1 tablet · As needed, up to 3 a day"],
      },
    ]);
    expect(sheet()?.textContent).not.toContain("Amoxicillin");
    expect(sheet()?.querySelector("[data-booklet-field=title]")?.textContent).toBe(schedulePage.title);
    // A read-only page: no marks line.
    expect(sheet()?.querySelector("[data-booklet-marks]")).toBeNull();

    // The next 14 days' Events by day, soonest first, all-day first, with time, place and provider; cancelled and later ones left out.
    await expect.poll(days).toEqual([
      {
        day: "2027-06-10",
        events: [
          { time: "All day", title: "Hospice intake visit", place: null, providers: null },
          {
            time: "10:30 AM–11:15 AM",
            title: "Cardiology follow-up",
            place: "48 Harbor Way",
            providers: "with Dr. Ana Tran",
          },
        ],
      },
      {
        day: "2027-06-12",
        events: [{ time: "9:00 AM", title: "Ride to the senior center", place: null, providers: null }],
      },
    ]);
    expect(sheet()?.querySelector("[data-schedule-field=day]")?.textContent).toBe("Thursday, Jun 10");
    for (const gone of ["Dental cleaning", "Eye doctor", "Blood draw"]) {
      expect(sheet()?.textContent).not.toContain(gone);
    }
    expect(sheet()?.querySelector("[data-schedule-empty]")).toBeNull();

    // It stays live: an Event added on another device shows before printing.
    await device.sync([fx.event({ title: "Home nurse visit", occurredAt: june(11, 15) })]);
    await device.settle();
    await expect.poll(() => days().map((d) => d.day)).toEqual(["2027-06-10", "2027-06-11", "2027-06-12"]);
  });

  test("an interval Med time's medications are in the every-few-hours list with its words, deleted or not, and in no clock group", async () => {
    const timing = pgJson({
      type: "interval",
      everyMinutes: 240,
      from: "given",
      startsAt: "2027-06-01T15:00:00.000Z",
    });
    const comfort = medicationPass({ name: "Comfort", time: "09:00", timing });
    const gone = medicationPass({ name: "", time: "10:00", timing, deletedAt: june(8, 9) });
    const inPass = (name: string, slots: ScheduleSlot[]) =>
      fx.medication({ name, strength: "5 mg", dose: "1 tablet", schedule: { type: "scheduled", slots } });
    await open({
      world: [
        MORNING,
        LISINOPRIL,
        comfort,
        gone,
        inPass("Morphine", [{ passId: comfort.id }]),
        // A clock slot beside it: read as the interval alone.
        inPass("Haloperidol", [{ passId: MORNING.id }, { passId: comfort.id }, { time: "14:00" }]),
        inPass("Lorazepam", [{ passId: gone.id, amount: "2 tablets" }]),
      ],
    });
    const rhythm = "every 4 hours, from when given";
    await expect.poll(slots).toEqual([
      { kind: "pass", heading: `Morning ${clockAs("08:00")}`, medications: ["Lisinopril 10 mg · 1 tablet"] },
      {
        kind: "interval",
        heading: "Every few hours",
        medications: [
          `Haloperidol 5 mg · 1 tablet · Comfort, ${rhythm}`,
          `Lorazepam 5 mg · 1 tablet · ${REMOVED_PASS}, ${rhythm} (2 tablets)`,
          `Morphine 5 mg · 1 tablet · Comfort, ${rhythm}`,
        ],
      },
    ]);
  });

  test("with no Events, the No Events line; a viewer gets the page", async () => {
    await open({ role: "viewer", world: [MEDICATIONS, DENTIST, LATER] });
    await expect
      .poll(() => sheet()?.querySelector("[data-schedule-empty=events]")?.textContent?.trim())
      .toBe("No Events in the next 14 days.");
    expect(days()).toEqual([]);
    expect(picked()).toBe(true);
  });
  test("in Spanish, the sheet's headings, its days and an event line follow the language", async () => {
    await applyLanguage("es");
    try {
      await open();
      await expect
        .poll(() => sheet()?.querySelector("[data-schedule-field=day]")?.textContent)
        .toMatch(/^jueves/);
      expect(sheet()?.querySelector("[data-booklet-field=title]")?.textContent).toBe("Horario");
      expect(days()[0]?.events.map((e) => e.time)[0]).toBe("Todo el día");
      expect(days()[0]?.events[1]?.providers).toBe("con Dr. Ana Tran");
      expect(slots().map((slot) => slot.heading)).toContain("Cada pocas horas");
    } finally {
      await applyLanguage("en");
    }
  });
  // The easy roles can't open the booklet at all (its route is "Not found" for them), so only the viewer is checked.
});
