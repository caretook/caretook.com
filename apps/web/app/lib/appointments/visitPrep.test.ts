import type {
  PrepEntry,
  PrepMedication,
  PrepPeriod,
  VisitEvent,
  VisitPrepData,
  VisitWindow,
} from "./visitPrep";

import { dueDoses, resolveUnits } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import { coversVisit, hasVisitPrep, visitPrepHeading, visitPrepSection, visitWindow } from "./visitPrep";
import type { PeriodSpan } from "@caretook/data/domain";
import type { DatedLabResult } from "../timeline/labHistory.sync";

// Times are fixed in the recipient's zone, Los Angeles. Daylight saving
// ended on Sunday, Nov 1, 2026, inside most windows here.

const ZONE = "America/Los_Angeles";
const NOW = new Date("2026-11-19T18:00:00Z"); // Thu Nov 19, 10:00 AM in LA
const DR_LEE = "p-lee";
const DR_RAY = "p-ray";

const event = (v: Partial<VisitEvent> & { occurredAt: string }): VisitEvent => ({
  id: v.occurredAt,
  title: "Visit",
  timeZone: ZONE,
  providerIds: [DR_LEE],
  ...v,
});

describe("visitWindow", () => {
  it("starts at the last past visit with any of the providers", () => {
    const events = [
      event({ id: "old", occurredAt: "2026-09-01T17:00:00Z" }),
      event({ id: "last", occurredAt: "2026-10-12T17:00:00Z", title: "Checkup" }),
      event({ id: "other", occurredAt: "2026-11-01T17:00:00Z", providerIds: [DR_RAY] }),
      event({ id: "next", occurredAt: "2026-11-24T17:00:00Z" }),
    ];
    expect(visitWindow({ providerIds: [DR_LEE], events, now: NOW })).toEqual({
      from: "2026-10-12T17:00:00Z",
      to: NOW.toISOString(),
      lastVisit: { id: "last", title: "Checkup", occurredAt: "2026-10-12T17:00:00Z" },
    });
    expect(visitWindow({ providerIds: [DR_RAY, DR_LEE], events, now: NOW }).lastVisit?.id).toBe("other");
  });

  it("skips cancelled visits and ones still in progress", () => {
    const events = [
      event({ id: "kept", occurredAt: "2026-10-01T17:00:00Z" }),
      event({ id: "cancelled", occurredAt: "2026-11-10T17:00:00Z", cancelledAt: "2026-11-09T00:00:00Z" }),
      event({ id: "now", occurredAt: "2026-11-19T17:30:00Z", endsAt: "2026-11-19T18:30:00Z" }),
    ];
    expect(visitWindow({ providerIds: [DR_LEE], events, now: NOW }).lastVisit?.id).toBe("kept");
  });

  it("is the last 30 days when there's no past visit (or no provider)", () => {
    const thirty = new Date(NOW.getTime() - 30 * 86_400_000).toISOString();
    for (const providerIds of [[DR_RAY], []]) {
      const window = visitWindow({
        providerIds,
        events: [event({ occurredAt: "2026-10-12T17:00:00Z" })],
        now: NOW,
      });
      expect(window).toEqual({ from: thirty, to: NOW.toISOString(), lastVisit: null });
    }
  });

  it("counts an all-day visit as past only once its day is over", () => {
    const today = event({ id: "today", occurredAt: "2026-11-19T08:00:00Z", allDay: true });
    const yesterday = event({ id: "yesterday", occurredAt: "2026-11-18T08:00:00Z", allDay: true });
    expect(visitWindow({ providerIds: [DR_LEE], events: [today, yesterday], now: NOW }).lastVisit?.id).toBe(
      "yesterday",
    );
  });
});

// --- The section -------------------------------------------------------------

const WINDOW: VisitWindow = {
  from: "2026-10-20T17:00:00Z", // Oct 20 (before the DST change)
  to: NOW.toISOString(),
  lastVisit: { id: "last-visit", title: "Checkup", occurredAt: "2026-10-20T17:00:00Z" },
};
// The same length before: Sep 20 – Oct 20.

let n = 0;
const entry = (kind: string, occurredAt: string, v: Partial<PrepEntry> = {}): PrepEntry => ({
  id: `e${++n}`,
  kind,
  occurredAt,
  title: null,
  details: null,
  ...v,
});
const vital = (occurredAt: string, ...readings: object[]) =>
  entry("vital", occurredAt, { details: { readings } as PrepEntry["details"] });
const symptom = (occurredAt: string, name: string, severity: number | null = null) =>
  entry("symptom", occurredAt, { details: { name, severity } });

const LISINOPRIL: PrepMedication = {
  id: "m-lis",
  name: "Lisinopril",
  strength: "10 mg",
  dose: "1 tablet",
  status: "current",
  schedule: { type: "scheduled", slots: [{ passId: "pass-am" }] },
  deletedAt: null,
};
const OXY: PrepMedication = {
  id: "m-oxy",
  name: "Oxybutynin",
  strength: "5 mg",
  dose: "1 tablet",
  status: "discontinued",
  schedule: { type: "scheduled", slots: [{ time: "20:00" }] },
  deletedAt: null,
};
const PASSES = [{ id: "pass-am", name: "Morning", time: "08:00", sortOrder: 0 }];

const span = (
  id: string,
  type: string,
  startsAt: string,
  endsAt: string | null,
  placeProviderId: string | null = null,
): PeriodSpan<PrepPeriod> => ({
  period: {
    id,
    type,
    label: null,
    placeProviderId,
    startedAt: startsAt,
    createdAt: startsAt,
    deletedAt: null,
  },
  startsAt,
  endsAt,
});

const data = (v: Partial<VisitPrepData> = {}): VisitPrepData => ({
  entries: [],
  medications: [],
  passes: PASSES,
  periods: [],
  placeNames: new Map(),
  appointmentId: "appt",
  units: resolveUnits(null),
  timeZone: ZONE,
  now: NOW,
  ...v,
});

const lab = (
  occurredAt: string,
  result: DatedLabResult["result"],
  v: Partial<DatedLabResult> = {},
): DatedLabResult => ({ entryId: `lab${++n}`, occurredAt, timeZone: ZONE, allDay: false, result, ...v });

const texts = (lines: { text: string }[]) => lines.map((l) => l.text);

describe("visitPrepSection", () => {
  it("dates the heading, and says so on a rerun", () => {
    expect(visitPrepHeading(WINDOW, data(), false)).toBe("Since your last visit · Oct 20 – Nov 19");
    expect(visitPrepHeading(WINDOW, data(), true)).toBe(
      "Since your last visit · Oct 20 – Nov 19 (updated Nov 19)",
    );
    expect(visitPrepSection(data(), WINDOW, { rerun: true })[0]).toEqual({
      text: "Since your last visit · Oct 20 – Nov 19 (updated Nov 19)",
      style: "heading",
    });
  });

  it("says nothing was logged when every section is empty", () => {
    expect(visitPrepSection(data(), WINDOW)).toEqual([
      { text: "Since your last visit · Oct 20 – Nov 19", style: "heading" },
      { text: "Nothing was logged in this time." },
    ]);
  });

  it("leaves out empty sections, and puts each line under its subheading", () => {
    const lines = visitPrepSection(
      data({ entries: [symptom("2026-11-02T20:00:00Z", "Dizziness", 4)] }),
      WINDOW,
    );
    expect(lines).toEqual([
      { text: "Since your last visit · Oct 20 – Nov 19", style: "heading" },
      { text: "Symptoms", style: "subheading" },
      { text: "Dizziness: once, worst 4/10, new", style: "bullet" },
    ]);
  });

  it("counts missed doses in the window per medication, with skips and refusals, after the current list", () => {
    const window: VisitWindow = { from: "2026-11-15T17:00:00Z", to: NOW.toISOString(), lastVisit: null };
    const given = (day: string, status: "given" | "refused" = "given") => ({
      id: `${day}-${status}`,
      occurredAt: `${day}T16:02:00.000Z`,
      details: { medicationId: LISINOPRIL.id, status, scheduledFor: "08:00", passId: "pass-am" },
    });
    const lines = texts(
      visitPrepSection(
        data({
          medications: [LISINOPRIL, { ...OXY, stoppedOn: "2026-11-17" }],
          // Morning on Nov 16 given, Nov 17 refused, Nov 18 nothing; today's is still open.
          doses: [given("2026-11-16"), given("2026-11-17", "refused")],
        }),
        window,
      ),
    );
    expect(lines.slice(lines.indexOf("Doses not recorded") - 2)).toEqual([
      "Current medications",
      "Lisinopril 10 mg · 1 tablet · Morning",
      "Doses not recorded",
      // Most first, then by name; Oxybutynin's 20:00 on Nov 15 and 16, until it stopped.
      "Lisinopril 10 mg: 1 not recorded, 1 refused (of 3)",
      "Oxybutynin 5 mg: 2 not recorded (of 2)",
    ]);
  });

  it("leaves out missed doses when every dose was given, or without the doses", () => {
    const window: VisitWindow = { from: "2026-11-17T17:00:00Z", to: NOW.toISOString(), lastVisit: null };
    const doses = ["2026-11-18"].map((day) => ({
      id: day,
      occurredAt: `${day}T16:00:00.000Z`,
      details: { medicationId: LISINOPRIL.id, status: "given" as const, scheduledFor: "08:00" },
    }));
    expect(texts(visitPrepSection(data({ medications: [LISINOPRIL], doses }), window))).not.toContain(
      "Doses not recorded",
    );
    expect(texts(visitPrepSection(data({ medications: [LISINOPRIL] }), WINDOW))).not.toContain(
      "Doses not recorded",
    );
  });

  it("counts missed doses against each day's schedule: a schedule change, a pass move and a pause", () => {
    const window: VisitWindow = { from: "2026-11-15T08:00:00Z", to: "2026-11-19T08:00:00Z", lastVisit: null };
    const taken = (id: string, day: string, utc: string, scheduledFor: string, passId?: string) => ({
      id: `${id}-${day}`,
      occurredAt: `${day}T${utc}:00.000Z`,
      details: { medicationId: id, status: "given" as const, scheduledFor, ...(passId ? { passId } : {}) },
    });
    const DAYS = ["2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18"];
    // An evening slot added on Nov 18 at 10:00: only that day's evening is a miss.
    const added: PrepMedication = {
      ...LISINOPRIL,
      id: "m-add",
      name: "Added",
      strength: null,
      schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] },
    };
    // Morning moved from 08:00 to 11:00 on Nov 17: every dose still counts.
    const moved: PrepMedication = { ...LISINOPRIL, id: "m-move", name: "Moved", strength: null };
    // Paused Nov 16 to Nov 18: the two days between aren't missed.
    const paused: PrepMedication = {
      ...LISINOPRIL,
      id: "m-pause",
      name: "Paused",
      strength: null,
      schedule: { type: "scheduled", slots: [{ time: "09:00" }] },
    };
    const lines = texts(
      visitPrepSection(
        data({
          medications: [added, moved, paused],
          passes: [{ id: "pass-am", name: "Morning", time: "11:00", sortOrder: 0 }],
          doses: [
            ...DAYS.map((d) => taken("m-add", d, "16:00", "08:00")),
            ...DAYS.slice(0, 2).map((d) => taken("m-move", d, "16:00", "08:00", "pass-am")),
            ...DAYS.slice(2).map((d) => taken("m-move", d, "19:00", "11:00", "pass-am")),
            taken("m-pause", "2026-11-15", "17:00", "09:00"),
            taken("m-pause", "2026-11-18", "17:00", "09:00"),
          ],
          changes: [
            {
              id: "c-add",
              occurredAt: "2026-11-18T18:00:00.000Z",
              details: {
                medicationId: "m-add",
                change: "changed",
                fields: ["schedule"],
                before: { schedule: { type: "scheduled", slots: [{ time: "08:00" }] } },
                after: { schedule: added.schedule },
              },
            },
            {
              id: "c-move",
              occurredAt: "2026-11-17T16:30:00.000Z",
              details: {
                change: "passMoved",
                passId: "pass-am",
                passName: "Morning",
                beforeTime: "08:00",
                afterTime: "11:00",
                medicationIds: ["m-move"],
              },
            },
            {
              id: "c-stop",
              occurredAt: "2026-11-16T16:00:00.000Z",
              details: { medicationId: "m-pause", change: "stopped", stopStatus: "discontinued" },
            },
            {
              id: "c-resume",
              occurredAt: "2026-11-18T16:00:00.000Z",
              details: { medicationId: "m-pause", change: "resumed" },
            },
          ],
        }),
        window,
      ),
    );
    const from = lines.indexOf("Doses not recorded");
    expect(lines.slice(from, from + 2)).toEqual(["Doses not recorded", "Added: 1 not recorded (of 5)"]);
    expect(lines.filter((l) => l.startsWith("Moved:") || l.startsWith("Paused:"))).toEqual([]);
  });

  it("counts an every-8-hours from-given Med time on from its last answer before the window, as Today did", () => {
    const window: VisitWindow = { from: "2026-11-15T17:00:00Z", to: NOW.toISOString(), lastVisit: null };
    const COMFORT = "pass-comfort";
    // On a grid from 08:00 on Nov 1, but given from 05:30, so its rounds run off the grid.
    const passes = [
      ...PASSES,
      {
        id: COMFORT,
        name: "Comfort",
        time: "08:00",
        sortOrder: 1,
        timing: {
          type: "interval" as const,
          everyMinutes: 480,
          from: "given" as const,
          startsAt: "2026-11-01T16:00:00.000Z",
        },
      },
    ];
    const inComfort = (id: string, name: string): PrepMedication => ({
      ...LISINOPRIL,
      id,
      name,
      strength: null,
      schedule: { type: "scheduled", slots: [{ passId: COMFORT }] },
      createdAt: "2026-11-01T00:00:00.000Z",
    });
    const morphine = inComfort("m-mor", "Morphine");
    const haloperidol = inComfort("m-hal", "Haloperidol");
    const given = (medicationId: string) => (utc: string) => ({
      id: `${medicationId}-${utc}`,
      occurredAt: `${utc}:00.000Z`,
      details: { medicationId, status: "given" as const, passId: COMFORT },
    });
    // Every 8 hours from 05:30 on Nov 14 (13:30 UTC), Morphine each round; Haloperidol some.
    const rounds = Array.from({ length: 16 }, (_, i) =>
      new Date(Date.parse("2026-11-14T13:30:00Z") + i * 8 * 3_600_000).toISOString().slice(0, 16),
    );
    const record = [
      ...rounds.map(given(morphine.id)),
      ...rounds.filter((_, i) => ![7, 10, 12].includes(i)).map(given(haloperidol.id)),
    ].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    // As the device reads them: the doses from 3 hours before the window, the answers before that.
    const split = Date.parse(window.from) - 3 * 3_600_000;
    const doses = record.filter((d) => Date.parse(d.occurredAt) >= split);
    const before = record.filter((d) => Date.parse(d.occurredAt) < split);
    const missedLines = (lastAnswers?: typeof before) => {
      const lines = texts(
        visitPrepSection(data({ medications: [morphine, haloperidol], passes, doses, lastAnswers }), window),
      );
      return lines.slice(lines.indexOf("Doses not recorded") + 1);
    };
    // Rounds at 21:30, 05:30 and 13:30 UTC, from Nov 15 21:30 to Nov 19 13:30.
    expect(missedLines(before)).toEqual(["Haloperidol: 3 not recorded (of 12)"]);

    // What Today showed each day, from the whole record as it was then.
    const todayMissed = new Set(
      ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20"].flatMap((day) => {
        const now = new Date(Math.min(Date.parse(`${day}T07:59:00Z`), NOW.getTime()));
        const yesterday = Date.parse(`${day}T08:00:00Z`) - 2 * 86_400_000;
        const known = record.filter((d) => Date.parse(d.occurredAt) <= now.getTime());
        return dueDoses({
          medications: [morphine, haloperidol],
          passes,
          doses: known.filter((d) => Date.parse(d.occurredAt) >= yesterday),
          lastAnswers: known.filter((d) => Date.parse(d.occurredAt) < yesterday),
          now,
          timeZone: ZONE,
        })
          .matched.filter((s) => s.state === "missed" && Date.parse(s.at) >= Date.parse(window.from))
          .map((s) => `${s.medication.id} ${s.at}`);
      }),
    );
    expect([...todayMissed].sort()).toEqual([7, 10, 12].map((i) => `${haloperidol.id} ${rounds[i]}:00.000Z`));
    // Without the answers before it, the chain starts from the window's first dose instead.
    expect(missedLines()).not.toEqual(missedLines(before));
  });

  it("lists medication changes in the window and the current medications", () => {
    const FILL = {
      lastFilledOn: "2026-09-28",
      quantity: "30 tablets",
      refillsLeft: 3,
      rxNumber: "RX 1234567",
    };
    const REFILL = { ...FILL, lastFilledOn: "2026-10-28", refillsLeft: 2 };
    const lines = texts(
      visitPrepSection(
        data({
          medications: [OXY, LISINOPRIL],
          entries: [
            entry("medicationChange", "2026-11-03T18:00:00Z", {
              details: {
                medicationId: OXY.id,
                change: "stopped",
                stopStatus: "discontinued",
                stopReason: "sideEffects",
              },
            }),
            entry("medicationChange", "2026-10-25T18:00:00Z", {
              details: {
                medicationId: LISINOPRIL.id,
                change: "changed",
                fields: ["dose"],
                before: { dose: "1 tablet" },
                after: { dose: "2 tablets" },
              },
            }),
            // Before the window: not a change since the last visit.
            entry("medicationChange", "2026-10-01T18:00:00Z", {
              details: { medicationId: LISINOPRIL.id, change: "started" },
            }),
            // A refill alone is no change in the treatment; saved with new directions, it is one line.
            entry("medicationChange", "2026-10-28T18:00:00Z", {
              details: { medicationId: LISINOPRIL.id, change: "refilled", before: FILL, after: REFILL },
            }),
            entry("medicationChange", "2026-10-30T18:00:00Z", {
              details: {
                medicationId: LISINOPRIL.id,
                change: "changed",
                fields: ["directions"],
                before: { directions: "Once a day", ...FILL },
                after: { directions: "Twice a day", ...REFILL },
              },
            }),
            entry("medicationChange", "2026-11-10T18:00:00Z", {
              details: {
                change: "passMoved",
                passId: "pass-am",
                passName: "Morning",
                beforeTime: "08:00",
                afterTime: "08:30",
                medicationIds: [LISINOPRIL.id],
              },
            }),
          ],
        }),
        WINDOW,
      ),
    );
    expect(lines).toEqual([
      "Since your last visit · Oct 20 – Nov 19",
      "Medication changes",
      "Lisinopril 10 mg: Changed dose 1 tablet → 2 tablets (Oct 25)",
      "Lisinopril 10 mg: Changed directions Once a day → Twice a day; refilled Oct 28: 30 tablets, 2 refills left (Oct 30)",
      "Oxybutynin 5 mg: Discontinued: side effects (Nov 3)",
      "Morning moved 8:00 → 8:30 (Nov 10)",
      "Current medications",
      "Lisinopril 10 mg · 1 tablet · Morning",
    ]);
  });

  it("names a deleted medication's change Removed medication changed, its summary gone", () => {
    const gone: PrepMedication = {
      ...OXY,
      name: "",
      strength: null,
      dose: null,
      deletedAt: "2026-11-12T18:00:00Z",
    };
    const lines = texts(
      visitPrepSection(
        data({
          medications: [gone, LISINOPRIL],
          entries: [
            entry("medicationChange", "2026-11-03T18:00:00Z", {
              details: { medicationId: OXY.id, change: "changed" },
            }),
          ],
        }),
        WINDOW,
      ),
    );
    expect(lines.slice(1, 3)).toEqual(["Medication changes", "Removed medication changed (Nov 3)"]);
  });

  it("gives each vital's range, average and direction against the time before", () => {
    const entries = [
      // Before (Sep 20 – Oct 20).
      vital("2026-10-01T16:00:00Z", { type: "bloodPressure", systolic: 120, diastolic: 76 }),
      vital(
        "2026-10-10T16:00:00Z",
        { type: "bloodPressure", systolic: 124, diastolic: 80 },
        { type: "heartRate", value: 72 },
      ),
      vital("2026-10-11T16:00:00Z", { type: "temperature", value: 37 }),
      // The window; one reading on each side of the DST change.
      vital(
        "2026-10-31T16:00:00Z",
        { type: "bloodPressure", systolic: 132, diastolic: 84 },
        { type: "heartRate", value: 70 },
      ),
      vital(
        "2026-11-02T17:00:00Z",
        { type: "bloodPressure", systolic: 140, diastolic: 88 },
        { type: "heartRate", value: 76 },
      ),
      vital("2026-11-05T17:00:00Z", { type: "temperature", value: 37.1 }),
      vital("2026-11-06T17:00:00Z", { type: "spo2", value: 95 }, { type: "bowelMovement", bristol: 3 }),
      vital(
        "2026-11-07T17:00:00Z",
        { type: "bowelMovement", bristol: 5 },
        { type: "urineOutput", value: null },
      ),
    ];
    const lines = texts(visitPrepSection(data({ entries }), WINDOW));
    expect(lines).toEqual([
      "Since your last visit · Oct 20 – Nov 19",
      "Vitals",
      "Blood pressure: 2 readings, 132–140 / 84–88 mmHg, average 136/86, up from 122/78",
      "Heart rate: 2 readings, 70–76 bpm, average 73 bpm, about the same as before (72 bpm)",
      "Temperature: 1 reading, 98.8 °F, average 98.8 °F, about the same as before (98.6 °F)",
      "Oxygen (SpO₂): 1 reading, 95%, average 95%",
      "Bowel movement: 2 times, types 3–5",
      "Urine output: 1 reading",
    ]);
  });

  it("shows vitals in the user's units", () => {
    const entries = [
      vital("2026-11-05T17:00:00Z", { type: "weight", value: 60 }, { type: "temperature", value: 38.5 }),
    ];
    const metric = texts(
      visitPrepSection(
        data({ entries, units: resolveUnits({ units: { temperature: "c", weight: "kg" } }) }),
        WINDOW,
      ),
    );
    expect(metric).toContain("Temperature: 1 reading, 38.5 °C, average 38.5 °C");
    expect(metric).toContain("Weight: 1 reading, 60 kg, average 60 kg");
    const imperial = texts(visitPrepSection(data({ entries }), WINDOW));
    expect(imperial).toContain("Weight: 1 reading, 132.3 lb, average 132.3 lb");
  });

  it("counts symptoms, with the worst severity, and marks the new ones", () => {
    const entries = [
      symptom("2026-10-05T16:00:00Z", "Headache", 2), // before
      symptom("2026-10-28T16:00:00Z", "headache ", 3),
      symptom("2026-11-02T16:00:00Z", "Dizziness", 6),
      symptom("2026-11-04T16:00:00Z", "Headache", 5),
      symptom("2026-11-06T16:00:00Z", "Dizziness"),
      symptom("2026-11-08T16:00:00Z", "Dizziness", 4),
      symptom("2026-11-09T16:00:00Z", "Cough"),
    ];
    const lines = texts(visitPrepSection(data({ entries }), WINDOW));
    expect(lines.slice(1)).toEqual([
      "Symptoms",
      "Dizziness: 3 times, worst 6/10, new",
      "Headache: 2 times, worst 5/10",
      "Cough: once, new",
    ]);
  });

  it('counts "Knee pain", "knee pain" and "Knee  Pain" as one symptom, for worst and new', () => {
    const entries = [
      symptom("2026-11-02T16:00:00Z", "Knee pain", 7),
      symptom("2026-11-04T16:00:00Z", "knee pain", 3),
      symptom("2026-11-06T16:00:00Z", "Knee  Pain"),
    ];
    expect(texts(visitPrepSection(data({ entries }), WINDOW)).slice(1)).toEqual([
      "Symptoms",
      "Knee  Pain: 3 times, worst 7/10, new",
    ]);
    const before = symptom("2026-10-05T16:00:00Z", "knee   PAIN", 2);
    expect(texts(visitPrepSection(data({ entries: [before, ...entries] }), WINDOW)).slice(1)).toEqual([
      "Symptoms",
      "Knee  Pain: 3 times, worst 7/10",
    ]);
  });

  it("lists events, leaving out cancelled ones, the last visit and the appointment itself", () => {
    const entries = [
      entry("event", WINDOW.from, { id: "last-visit", title: "Checkup" }),
      entry("event", "2026-10-30T22:00:00Z", { title: "Fell in the bathroom" }),
      entry("event", "2026-11-12T22:00:00Z", { title: "Eye exam", cancelledAt: "2026-11-11T00:00:00Z" }),
      entry("event", "2026-11-14T22:00:00Z", { title: null }),
      entry("event", "2026-11-18T22:00:00Z", { id: "appt", title: "Today's visit" }),
      entry("note", "2026-11-15T22:00:00Z", { title: "A note" }),
    ];
    expect(texts(visitPrepSection(data({ entries }), WINDOW)).slice(1)).toEqual([
      "Events",
      "Oct 30: Fell in the bathroom",
      "Nov 14: Event",
    ]);
  });

  it("lists stays that overlap the window, not time at home", () => {
    const periods = [
      span("home1", "home", "2026-08-01T07:00:00Z", "2026-10-02T07:00:00Z"),
      span("er", "emergency", "2026-10-02T07:00:00Z", "2026-10-03T07:00:00Z"), // before the window
      span("hosp", "hospital", "2026-10-03T07:00:00Z", "2026-10-25T07:00:00Z", "p-mercy"),
      span("rehab", "rehab", "2026-10-25T07:00:00Z", "2026-11-10T08:00:00Z"),
      span("home2", "home", "2026-11-10T08:00:00Z", null),
    ];
    const lines = texts(
      visitPrepSection(
        data({ periods, placeNames: new Map([["p-mercy", "Mercy General Hospital"]]) }),
        WINDOW,
      ),
    );
    expect(lines.slice(1)).toEqual([
      "Hospital and other stays",
      "Hospital · Mercy General Hospital: Oct 3 – Oct 25",
      "Rehab: Oct 25 – Nov 10",
    ]);
    const open = texts(
      visitPrepSection(data({ periods: [span("now", "rehab", "2026-11-15T08:00:00Z", null)] }), WINDOW),
    );
    expect(open.at(-1)).toBe("Rehab: Nov 15 – now");
  });

  it("orders its sections: medications, vitals, lab results, symptoms, events, stays", () => {
    const lines = visitPrepSection(
      data({
        medications: [LISINOPRIL],
        entries: [
          vital("2026-11-02T17:00:00Z", { type: "heartRate", value: 70 }),
          symptom("2026-11-02T17:00:00Z", "Cough"),
          entry("event", "2026-11-03T17:00:00Z", { title: "Fall" }),
        ],
        labs: [lab("2026-11-02T17:00:00Z", { name: "Sodium", value: 140 })],
        periods: [span("rehab", "rehab", "2026-11-01T08:00:00Z", null)],
      }),
      WINDOW,
    );
    expect(lines.filter((l) => l.style === "subheading").map((l) => l.text)).toEqual([
      "Current medications",
      "Vitals",
      "Lab results",
      "Symptoms",
      "Events",
      "Hospital and other stays",
    ]);
  });

  it("gives each test's latest result, flagged first, with the one before it from any time", () => {
    const mmol = { unit: "mmol/L", low: 135, high: 145 };
    const lines = visitPrepSection(
      data({
        labs: [
          lab("2026-11-05T17:00:00Z", { name: "potassium", value: 4.1 }),
          lab("2026-11-05T17:00:00Z", { name: "Albumin", text: "Normal" }),
          // Long before the time the vitals are compared with.
          lab("2026-08-03T17:00:00Z", { name: "sodium", value: 138, ...mmol }),
          lab("2026-11-12T17:00:00Z", { name: "Sodium", value: 131, ...mmol }),
          lab("2026-02-03T17:00:00Z", { name: "Sodium", value: 150, ...mmol }),
          lab("2026-10-19T17:00:00Z", { name: "Ferritin", value: 40 }),
        ],
      }),
      WINDOW,
    );
    expect(texts(lines).slice(1)).toEqual([
      "Lab results",
      "Sodium 131 mmol/L, Low (Nov 12). Before: 138 mmol/L (Aug 3)",
      "Albumin Normal (Nov 5)",
      "potassium 4.1 (Nov 5)",
    ]);
  });

  it("says the earlier value's name where it was saved under another", () => {
    const labs = [
      lab("2026-08-03T17:00:00Z", { name: "Sodium, Serum", value: 138 }),
      lab("2026-11-12T17:00:00Z", { name: "Sodium", value: 140 }),
    ];
    expect(visitPrepSection(data({ labs }), WINDOW).at(-1)?.text).toMatch(/138.*Sodium, Serum/);
  });

  it("dates an all-day report by its own zone's day", () => {
    const allDay = { allDay: true, timeZone: "Pacific/Auckland" };
    // Midnight on Nov 10 in Auckland, when it was still Nov 9 for the recipient.
    const labs = [lab("2026-11-09T11:00:00Z", { name: "Sodium", value: 140 }, allDay)];
    expect(visitPrepSection(data({ labs }), WINDOW).at(-1)?.text).toBe("Sodium 140 (Nov 10)");
  });

  it("has no lab results part when none fell in the window", () => {
    const labs = [lab("2026-10-19T17:00:00Z", { name: "Sodium", value: 140 })];
    expect(visitPrepSection(data({ labs }), WINDOW)).toEqual(visitPrepSection(data(), WINDOW));
  });
});

describe("hasVisitPrep", () => {
  it("finds a prepared section's heading anywhere in the text", () => {
    expect(hasVisitPrep("Questions\nSince your last visit · Oct 20 – Nov 19\n• x")).toBe(true);
    expect(hasVisitPrep("Since your last visit we talked")).toBe(false);
    expect(hasVisitPrep("")).toBe(false);
  });
});

describe("coversVisit", () => {
  const prepared = (to: string, from = "Oct 20") =>
    `Since your last visit · ${from} – ${to}\nVitals\n• x\n\nBring the log`;
  const before = symptom("2026-11-10T17:00:00Z", "Nausea");
  const world = data({ entries: [before], medications: [LISINOPRIL], passes: PASSES });

  it("holds while nothing was logged after the prepared section's last day", () => {
    expect(coversVisit(prepared("Nov 19"), world, WINDOW)).toBe(true);
    expect(coversVisit(prepared("Nov 12"), world, WINDOW)).toBe(true);
    expect(coversVisit(prepared("Nov 12").replace("Nov 12", "Nov 12 (updated Nov 12)"), world, WINDOW)).toBe(
      true,
    );
    expect(coversVisit(prepared("Nov 9"), world, WINDOW)).toBe(false);
  });

  it("isn't undone by a stay that only goes on, but is by one that ended since", () => {
    const stay = (endsAt: string | null) =>
      data({ periods: [span("s1", "hospital", "2026-11-01T17:00:00Z", endsAt)] });
    expect(coversVisit(prepared("Nov 12"), stay(null), WINDOW)).toBe(true);
    expect(coversVisit(prepared("Nov 12"), stay("2026-11-15T17:00:00Z"), WINDOW)).toBe(false);
  });

  it("needs a line under the heading, not the notes' own further down", () => {
    const heading = "Since your last visit · Oct 20 – Nov 19";
    for (const rest of [
      "",
      "\nVitals\nSymptoms",
      "\nVitals\n\nBring the log\n• Park at the back",
      // The prepared lines deleted, and the writer's own list next.
      "\n\n• Ask about parking",
      "\n• Ask about parking",
      "\nVitals\n\n• Ask about parking",
    ])
      expect(coversVisit(heading + rest, world, WINDOW)).toBe(false);
  });

  it("starts no later than the visit's own would, and may start before", () => {
    expect(coversVisit(prepared("Nov 19", "Nov 10"), world, WINDOW)).toBe(false);
    expect(coversVisit(prepared("Nov 19", "Oct 1"), world, WINDOW)).toBe(true);
  });

  // Prepared at 9 AM, a symptom at 3 PM: it must be on one part or the other.
  it("on its last day, holds only what it says", () => {
    const section = (entries: PrepEntry[], to = "2026-11-12T17:00:00Z") =>
      visitPrepSection(data({ entries, now: new Date(to) }), { ...WINDOW, to })
        .map(({ text, style }) => (style === "bullet" ? `• ${text}` : text))
        .join("\n");
    const morning = symptom("2026-11-12T16:00:00Z", "Cough");
    const evening = symptom("2026-11-12T23:00:00Z", "Dizziness");
    expect(coversVisit(section([before, morning]), data({ entries: [before, morning] }), WINDOW)).toBe(true);
    expect(
      coversVisit(section([before, morning]), data({ entries: [before, morning, evening] }), WINDOW),
    ).toBe(false);
    // One more of a symptom it has already.
    const again = symptom("2026-11-12T23:00:00Z", "Cough");
    expect(coversVisit(section([before, morning]), data({ entries: [before, morning, again] }), WINDOW)).toBe(
      false,
    );
    // The same day still: printed that evening.
    const tonight = { ...WINDOW, to: "2026-11-13T02:00:00Z" };
    const world = data({ entries: [before, morning, evening], now: new Date(tonight.to) });
    expect(coversVisit(section([before, morning]), world, tonight)).toBe(false);
  });

  // Lisinopril at 8:00; prepared Nov 12 at 9 AM, or the evening after.
  it("is undone by a dose missed, skipped or refused that it doesn't say", () => {
    const answers = (status: "given" | "refused" | "skipped", days: string[], createdAt?: string) =>
      days.map((day) => ({
        id: `${day}-${status}`,
        occurredAt: `${day}T16:05:00.000Z`,
        createdAt: createdAt ?? `${day}T16:05:00.000Z`,
        details: { medicationId: LISINOPRIL.id, status, scheduledFor: "08:00", passId: "pass-am" },
      }));
    const window = { ...WINDOW, from: "2026-11-09T17:00:00Z", to: "2026-11-13T06:00:00Z" };
    const taking = (doses: VisitPrepData["doses"], to = window.to) =>
      data({ entries: [before], medications: [LISINOPRIL], passes: PASSES, doses, now: new Date(to) });
    const section = (doses: VisitPrepData["doses"], to = "2026-11-12T17:00:00Z") =>
      visitPrepSection(taking(doses, to), { ...window, to })
        .map(({ text, style }) => (style === "bullet" ? `• ${text}` : text))
        .join("\n");

    const given = answers("given", ["2026-11-10", "2026-11-11"]);
    const morning = answers("given", ["2026-11-12"]);
    expect(coversVisit(section([...given, ...morning]), taking([...given, ...morning]), window)).toBe(true);
    for (const status of ["refused", "skipped"] as const) {
      const that = answers(status, ["2026-11-12"]);
      expect(coversVisit(section(given), taking([...given, ...that]), window), status).toBe(false);
      expect(coversVisit(section([...given, ...that]), taking([...given, ...that]), window), status).toBe(
        true,
      );
    }
    // Nothing logged that day: missed once it has ended.
    const nextDay = { ...window, to: "2026-11-13T15:00:00Z" };
    expect(coversVisit(section(given), taking(given, nextDay.to), nextDay)).toBe(false);
    // One it says already, with more doses in all since.
    const refused = [...answers("refused", ["2026-11-10"]), ...answers("given", ["2026-11-11"])];
    expect(coversVisit(section(refused), taking([...refused, ...morning]), window)).toBe(true);
    // An earlier day's, logged since.
    const late = answers("refused", ["2026-11-10"], "2026-11-12T23:00:00Z");
    const rest = [...answers("given", ["2026-11-11"]), ...morning];
    expect(coversVisit(section(rest), taking([...late, ...rest]), window)).toBe(false);
    // Given on an earlier day, corrected to refused once the section was in.
    const all = [...given, ...morning];
    const corrected = all.map((dose, n) =>
      n === 0
        ? {
            ...dose,
            updatedAt: "2026-11-12T23:00:00Z",
            details: { ...dose.details, status: "refused" as const },
          }
        : dose,
    );
    expect(coversVisit(section(all), taking(corrected), window)).toBe(false);
    expect(coversVisit(section(corrected), taking(corrected), window)).toBe(true);
    // Deleted since, or moved to a later day: its own day is now missed, and the section doesn't say so.
    const [first, ...others] = all;
    const changed = {
      occurredAt: first!.occurredAt,
      createdAt: first!.createdAt,
      updatedAt: "2026-11-12T23:00:00Z",
    };
    const deleted = { ...taking(others), goneDoses: [changed] };
    expect(coversVisit(section(all), deleted, window)).toBe(false);
    expect(coversVisit(section(others), deleted, window)).toBe(true);
    const moved = [...others, { ...first!, ...changed, occurredAt: "2026-11-12T20:00:00.000Z" }];
    expect(coversVisit(section(all), taking(moved), window)).toBe(false);
    // The same for one logged on the prepared day itself, for the earlier day.
    const sameDay = { ...changed, createdAt: "2026-11-12T15:00:00Z", updatedAt: "2026-11-12T23:00:00Z" };
    expect(coversVisit(section(all), { ...taking(others), goneDoses: [sameDay] }, window)).toBe(false);
    const movedToo = [...others, { ...first!, ...sameDay, occurredAt: "2026-11-12T20:00:00.000Z" }];
    expect(coversVisit(section(all), taking(movedToo), window)).toBe(false);
  });

  // A tick undone, or put on another time, on Nov 13: the section of Nov 12 never counted it.
  it("isn't undone by a dose first logged after its last day and deleted or moved since", () => {
    const dose = (
      day: string,
      status: "given" | "refused",
      times: { createdAt: string; updatedAt: string },
    ) => ({
      id: day,
      occurredAt: `${day}T16:05:00.000Z`,
      ...times,
      details: { medicationId: LISINOPRIL.id, status, scheduledFor: "08:00", passId: "pass-am" },
    });
    const at = (createdAt: string, updatedAt = createdAt) => ({ createdAt, updatedAt });
    const window = { ...WINDOW, from: "2026-11-09T17:00:00Z", to: "2026-11-13T20:00:00Z" };
    const doses = [
      dose("2026-11-10", "refused", at("2026-11-10T16:05:00.000Z")),
      dose("2026-11-11", "given", at("2026-11-11T16:05:00.000Z")),
      dose("2026-11-12", "given", at("2026-11-12T16:05:00.000Z")),
    ];
    const today = {
      occurredAt: "2026-11-13T16:05:00.000Z",
      ...at("2026-11-13T16:05:00.000Z", "2026-11-13T18:00:00.000Z"),
    };
    const taking = (own: typeof doses, goneDoses: VisitPrepData["goneDoses"] = []) => ({
      ...data({ medications: [LISINOPRIL], passes: PASSES, doses: own, now: new Date(window.to) }),
      goneDoses,
    });
    const given = dose("2026-11-13", "given", at("2026-11-13T18:00:00.000Z"));
    const to = "2026-11-12T17:00:00Z";
    const lines = visitPrepSection({ ...taking(doses), now: new Date(to) }, { ...window, to });
    const missed = lines.filter(({ text }) => text.includes("refused"));
    expect(missed).toHaveLength(1);
    // The missed-dose line in the family's own words: only the doses as they stood tell it is old.
    const reworded = lines
      .map(({ text, style }) => (style !== "bullet" ? text : `• ${text}`))
      .map((line) => (line.includes("refused") ? "• She refused one on Tuesday" : line))
      .join("\n");
    expect(coversVisit(reworded, taking([...doses, given]), window)).toBe(true);
    expect(coversVisit(reworded, taking([...doses, given], [today]), window)).toBe(true);
    expect(coversVisit(reworded, taking([...doses, { ...given, ...today }]), window)).toBe(true);
    // One logged before that day ended may have been in it.
    const counted = { ...today, createdAt: "2026-11-12T23:00:00.000Z" };
    expect(coversVisit(reworded, taking([...doses, given], [counted]), window)).toBe(false);
    // So may one for that day logged offline, that reached the server on the next.
    const offline = { ...today, occurredAt: "2026-11-12T16:05:00.000Z" };
    expect(coversVisit(reworded, taking([...doses, given], [offline]), window)).toBe(false);
  });

  it("is undone by a second medication's missed dose worded like the first's", () => {
    const twin = { ...LISINOPRIL, id: "lisinopril-too" };
    const refused = (medicationId: string) => ({
      id: `refused-${medicationId}`,
      occurredAt: "2026-11-12T16:05:00.000Z",
      details: { medicationId, status: "refused" as const, scheduledFor: "08:00", passId: "pass-am" },
    });
    const given = (medicationId: string) => ({
      ...refused(medicationId),
      id: `given-${medicationId}`,
      details: { ...refused(medicationId).details, status: "given" as const },
    });
    const window = { ...WINDOW, from: "2026-11-11T17:00:00Z", to: "2026-11-13T06:00:00Z" };
    const taking = (doses: VisitPrepData["doses"]) =>
      data({ medications: [LISINOPRIL, twin], passes: PASSES, doses, now: new Date(window.to) });
    const section = (doses: VisitPrepData["doses"]) =>
      visitPrepSection(taking(doses), window)
        .map(({ text, style }) => (style === "bullet" ? `• ${text}` : text))
        .join("\n");
    const one = [refused(LISINOPRIL.id), given(twin.id)];
    const both = [refused(LISINOPRIL.id), refused(twin.id)];
    expect(coversVisit(section(one), taking(one), window)).toBe(true);
    expect(coversVisit(section(one), taking(both), window)).toBe(false);
    expect(coversVisit(section(both), taking(both), window)).toBe(true);
    // Prepared twice, the first one's line is there twice, once in each section.
    expect(coversVisit(`${section(one)}\n\n${section(one)}`, taking(both), window)).toBe(false);
    expect(coversVisit(`${section(both)}\n\n${section(one)}`, taking(both), window)).toBe(true);
  });

  it("is undone by what was added since with an earlier date", () => {
    const createdAt = "2026-11-15T17:00:00Z";
    const late = { ...symptom("2026-11-05T17:00:00Z", "Fall"), createdAt };
    expect(coversVisit(prepared("Nov 12"), data({ entries: [before, late] }), WINDOW)).toBe(false);
    expect(coversVisit(prepared("Nov 12"), data({ entries: [{ ...before, createdAt: "" }] }), WINDOW)).toBe(
      true,
    );
    const labs = [lab("2026-11-05T17:00:00Z", { name: "Sodium", value: 131, unit: "mmol/L" }, { createdAt })];
    expect(coversVisit(prepared("Nov 12"), data({ labs }), WINDOW)).toBe(false);
    expect(coversVisit(prepared("Nov 19"), data({ labs }), WINDOW)).toBe(true);
    const stay = span("s1", "hospital", "2026-11-01T17:00:00Z", "2026-11-03T17:00:00Z");
    const periods = [{ ...stay, period: { ...stay.period, createdAt } }];
    expect(coversVisit(prepared("Nov 12"), data({ periods }), WINDOW)).toBe(false);
  });

  it("is not an earlier visit's section, even with nothing logged since", () => {
    expect(coversVisit(prepared("Oct 12", "Sep 1"), data(), WINDOW)).toBe(false);
    expect(coversVisit(prepared("Nov 19, 2025"), data(), WINDOW)).toBe(false);
    // Prepared on the last visit's own day, for that visit.
    expect(coversVisit(prepared("Oct 20", "Sep 1"), data(), WINDOW)).toBe(false);
    // A visit a year ago: the same days, worded the same then.
    const last = "2025-11-12T17:00:00Z";
    const year = { from: last, to: WINDOW.to, lastVisit: { id: "v", title: null, occurredAt: last } };
    expect(coversVisit(prepared("Nov 12", "Oct 1"), data(), year)).toBe(false);
    expect(coversVisit(prepared("Nov 12", "Nov 12, 2025"), data(), year)).toBe(true);
  });
});
