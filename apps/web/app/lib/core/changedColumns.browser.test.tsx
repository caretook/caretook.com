import type { MedicationSchedule } from "@caretook/data/schema";

import { describe, expect, test } from "vitest";
import { openDevice } from "../../../test/device";
import { TEST_NOW } from "../../../test/found";
import { fx, pgJson, series } from "../../../test/fixtures";
import { applySeriesEdit } from "../appointments/series.sync";
import { updateDose, updateMedication } from "../medications/medications.sync";
import { updateProvider } from "../providers/providers.sync";
import { updateEntry } from "../timeline/timeline.sync";

// What a device edit queues for upload (B-287). The fixtures hold JSON
// columns in the text form Postgres sends down (`pgJson`), so a write that
// rewrote one unchanged in JSON.stringify's form would show here as a PATCH
// carrying it, and on the server overwrite a co-member's newer value.

const SCHEDULE: MedicationSchedule = { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] };
const PHONES = [
  { label: "Office", number: "(555) 010-3300" },
  { label: "Fax", number: "(555) 010-3301" },
];

const device = (fixtures: NonNullable<Parameters<typeof openDevice>[0]>["fixtures"]) =>
  openDevice({ fixtures });

/** What the device queues from now on: each call returns the writes queued since the last one. */
const queuedSince = (d: Awaited<ReturnType<typeof device>>) => {
  let seen = 0;
  return async () => {
    const all = await d.queued();
    const fresh = all.slice(seen);
    seen = all.length;
    return fresh;
  };
};

/** The one write queued to `type` among `queued`: its columns. */
const onlyWrite = (queued: Awaited<ReturnType<ReturnType<typeof queuedSince>>>, type: string) => {
  const writes = queued.filter((q) => q.type === type);
  expect(writes).toHaveLength(1);
  return writes[0]?.data ?? {};
};

/** The one PATCH in `queued`, its columns' names sorted. */
const patched = (queued: Awaited<ReturnType<ReturnType<typeof queuedSince>>>) => {
  expect(queued.map((q) => q.op)).toEqual(["PATCH"]);
  return Object.keys(queued[0]!.data ?? {}).sort();
};

describe("a medication edit", () => {
  test("a save with nothing changed queues nothing; a refill edit queues a PATCH without the schedule; a schedule change sends the schedule", async () => {
    const med = fx.medication({ name: "Metoprolol", schedule: SCHEDULE, refillsLeft: 3 });
    const d = await device(med);
    const next = queuedSince(d);
    expect((await updateMedication(d.db, med.id, { name: "Metoprolol", schedule: SCHEDULE })).ok).toBe(true);
    expect(await next()).toEqual([]);
    expect((await updateMedication(d.db, med.id, { refillsLeft: 2, lastFilledOn: "2027-06-08" })).ok).toBe(
      true,
    );
    // The refill's own line goes up beside it (a PUT of its change entry): the medication's write is the PATCH.
    const refill = await next();
    expect(refill.map((q) => `${q.op} ${q.type}`).sort()).toEqual(["PATCH medication", "PUT timeline_entry"]);
    expect(JSON.stringify(onlyWrite(refill, "timeline_entry").details)).toContain("refilled");
    expect(Object.keys(onlyWrite(refill, "medication")).sort()).toEqual([
      "last_filled_on",
      "refills_left",
      "updated_at",
    ]);
    const schedule: MedicationSchedule = { type: "scheduled", slots: [{ time: "09:00" }, { time: "20:00" }] };
    expect((await updateMedication(d.db, med.id, { schedule })).ok).toBe(true);
    expect(JSON.parse(onlyWrite(await next(), "medication").schedule as string)).toEqual(schedule);
  });
});

describe("a provider edit", () => {
  test("a save with nothing changed queues nothing; a name edit queues a PATCH without the phones; a phones change sends the phones", async () => {
    const p = fx.provider({ name: "Dr. Iris Vale", phones: PHONES });
    const d = await device(p);
    const next = queuedSince(d);
    expect((await updateProvider(d.db, p.id, { name: "Dr. Iris Vale", phones: PHONES })).ok).toBe(true);
    expect(await next()).toEqual([]);
    expect((await updateProvider(d.db, p.id, { name: "Dr. Iris Vale-Moss" })).ok).toBe(true);
    expect(patched(await next())).toEqual(["name", "updated_at"]);
    const phones = [PHONES[0]!, { label: "Fax", number: "(555) 010-3309" }];
    expect((await updateProvider(d.db, p.id, { phones })).ok).toBe(true);
    expect(JSON.parse(onlyWrite(await next(), "provider").phones as string)).toEqual(phones);
  });

  test("a place that turns out to be a person clears its hours in the same PATCH", async () => {
    const p = fx.provider({ type: "place", name: "Dana Reyes", hours: "9 to 5" });
    const d = await device(p);
    expect((await updateProvider(d.db, p.id, { type: "person" })).ok).toBe(true);
    expect(onlyWrite(await d.queued(), "provider")).toMatchObject({ type: "person", hours: null });
  });
});

describe("other JSON columns", () => {
  test("an entry's body edit queues a PATCH without its details; so does a dose's time edit", async () => {
    const symptom = fx.symptom({ name: "Dizziness", severity: 2 });
    const med = fx.medication({ name: "Metoprolol", schedule: SCHEDULE });
    const dose = fx.dose({ medicationId: med.id, scheduledFor: "08:00" });
    const d = await device([symptom, med, dose]);
    expect((await updateEntry(d.db, symptom.id, { body: "After standing up" })).ok).toBe(true);
    const occurredAt = new Date(TEST_NOW - 2 * 3_600_000).toISOString();
    expect((await updateDose(d.db, dose.id, { occurredAt })).ok).toBe(true);
    const queued = await d.queued();
    expect(queued.map((q) => [q.op, q.id, Object.keys(q.data ?? {}).sort()])).toEqual([
      ["PATCH", symptom.id, ["body", "updated_at"]],
      ["PATCH", dose.id, ["occurred_at", "updated_at"]],
    ]);
  });

  test("ending a series at a visit queues a PATCH of its rule without its provider ids", async () => {
    const provider = fx.provider({ name: "Dr. Iris Vale" });
    const walks = series({
      title: "Physio",
      rule: "FREQ=DAILY;INTERVAL=1",
      startsOn: "2027-06-10",
      startTime: "06:00",
      durationMinutes: 60,
      providerIds: pgJson([provider.id]),
      toppedUpThrough: "2027-06-12",
    });
    const visits = ["2027-06-10", "2027-06-11", "2027-06-12"].map((day) =>
      fx.event({
        title: "Physio",
        occurredAt: `${day} 13:00:00.000Z`,
        endsAt: `${day} 14:00:00.000Z`,
        seriesId: walks.id,
        seriesDay: day,
      }),
    );
    const d = await device([provider, walks, visits]);
    const ended = await applySeriesEdit(d.db, {
      visitId: visits[1]!.id,
      scope: "later",
      change: { action: "delete" },
      now: new Date(TEST_NOW),
    });
    expect(ended.ok).toBe(true);
    const seriesWrites = (await d.queued()).filter((q) => q.type === "appointment_series");
    expect(seriesWrites.map((q) => [q.op, Object.keys(q.data ?? {}).sort()])).toEqual([
      ["PATCH", ["rule", "updated_at"]],
    ]);
  });
});
