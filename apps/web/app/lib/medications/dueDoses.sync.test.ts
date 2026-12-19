import type { PassTiming } from "@caretook/data/schema";
import type { EntryRow, LocalQuery } from "../timeline/timeline.sync";
import type { DueDosesRows } from "./dueDoses.sync";

import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { dueFeedWindow } from "@caretook/data/domain";
import { dueFeedWorld } from "../../../../../packages/data/test/dueFeedWorld";
import { toLocalTimestamp } from "../timeline/timeline.sync";
import { lastAnswersQuery, scheduleChangesQuery } from "./doseFeed.sync";
import { dosesSinceQuery, dueMedicationsQuery, duePassesQuery, toDueDoses } from "./dueDoses.sync";

// The due-dose reads over SQLite, then through `dueDoses`: which medications
// and earlier answers a shared interval Med time needs, over the same feed as
// the server's (`dueFeedWindow`).

const GROUP = "g1";
const PASS = "5f0c2d1e-7a3b-4c8d-9e6f-1a2b3c4d5e6f";
const CLOCK = "0b9e6a3c-4a51-4f0e-9a7e-2c6d1f8e7b21";
const A = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9a1001";
const B = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9a1002";
const BEFORE = new Date("2026-11-18T00:00:00Z");
/** Where the 7 days' doses begin, for a read on 2026-11-19. */
const DOSES_FROM = new Date("2026-11-10T00:00:00Z");
const OLD = "2026-11-01T16:00:00.000000Z";
const TIMING: PassTiming = {
  type: "interval",
  everyMinutes: 240,
  from: "given",
  startsAt: "2026-11-01T08:00:00.000Z",
};

const inPass = (...passIds: string[]) => ({
  type: "scheduled",
  slots: passIds.map((passId) => ({ passId })),
});

type Med = { id: string; schedule: unknown; status?: string; stoppedOn?: string; deletedAt?: string };
type Dose = [id: string, medicationId: string, at: string];

/** A device with these medications, two Med times (`PASS` every 4 hours, `CLOCK` at 08:00) and doses (`[id, medication, time]`). */
/** An empty device: the medication, Med time and timeline tables, as much of each as the reads need. */
const emptyDevice = () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE medication (id TEXT, group_id TEXT, name TEXT, schedule TEXT, status TEXT, stopped_on TEXT, created_at TEXT, updated_at TEXT, deleted_at TEXT);
    CREATE TABLE medication_pass (id TEXT, group_id TEXT, name TEXT, time TEXT, timing TEXT, deleted_at TEXT);
    CREATE TABLE timeline_entry (id TEXT, group_id TEXT, kind TEXT, occurred_at TEXT, time_zone TEXT, details TEXT, created_at TEXT, deleted_at TEXT);
  `);
  const insert = {
    medication: db.prepare("INSERT INTO medication VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"),
    pass: db.prepare("INSERT INTO medication_pass VALUES (?, ?, ?, ?, ?, ?)"),
    dose: db.prepare("INSERT INTO timeline_entry VALUES (?, ?, 'dose', ?, 'UTC', ?, ?, NULL)"),
    change: db.prepare("INSERT INTO timeline_entry VALUES (?, ?, 'medicationChange', ?, 'UTC', ?, ?, ?)"),
  };
  const read = <T>({ sql, params }: LocalQuery) =>
    db.prepare(sql).all(...(params as string[])) as unknown as (T & { id: string })[];
  return { insert, read };
};

const device = (
  meds: Med[],
  doses: Dose[],
  pass: { deletedAt?: string; timing?: PassTiming | null } = {},
) => {
  const { insert, read } = emptyDevice();
  for (const m of meds)
    insert.medication.run(
      m.id,
      GROUP,
      m.id,
      JSON.stringify(m.schedule),
      m.status ?? "current",
      m.stoppedOn ?? null,
      OLD,
      OLD,
      m.deletedAt ?? null,
    );
  const timing = pass.timing === undefined ? TIMING : pass.timing;
  insert.pass.run(
    PASS,
    GROUP,
    "Pain relief",
    "08:00",
    timing && JSON.stringify(timing),
    pass.deletedAt ?? null,
  );
  insert.pass.run(CLOCK, GROUP, "Morning", "08:00", null, null);
  for (const [id, medicationId, at] of doses)
    insert.dose.run(
      id,
      GROUP,
      `${at}:00.000000Z`,
      JSON.stringify({ medicationId, status: "given" }),
      `${at}:00.000000Z`,
    );
  return read;
};
type Read = ReturnType<typeof device>;

/** The sure-answer runs alone: no days of doses before `BEFORE`. */
const answers = (read: Read) => read(lastAnswersQuery(GROUP, BEFORE, BEFORE)).map((r) => r.id);
/** With the 7 days' doses. */
const wideAnswers = (read: Read) => read(lastAnswersQuery(GROUP, BEFORE, DOSES_FROM)).map((r) => r.id);

// 08:00, 12:00, an extra 90 minutes later (inside the 4-hour gap of 2 hours), then nothing.
const DOSES: Dose[] = [
  ["a1", A, "2026-11-17T08:00"],
  ["a2", A, "2026-11-17T12:00"],
  ["a3", A, "2026-11-17T13:30"],
  ["late", A, "2026-11-18T08:00"],
];

describe("lastAnswersQuery", () => {
  it("reads a medication in an interval Med time from its last sure answer, by the Med time's gap", () => {
    expect(answers(device([{ id: A, schedule: inPass(PASS) }], DOSES))).toEqual(["a2", "a3"]);
    // Whichever of its slots names it, and when the Med time was deleted.
    expect(answers(device([{ id: A, schedule: inPass(CLOCK, PASS) }], DOSES))).toEqual(["a2", "a3"]);
    const deleted = device([{ id: A, schedule: inPass(PASS) }], DOSES, { deletedAt: OLD });
    expect(answers(deleted)).toEqual(["a2", "a3"]);
  });

  it("reads an interval of its own by its own gap, and none for a clock Med time, a time or as needed", () => {
    const own = { ...TIMING, everyMinutes: 120 };
    expect(answers(device([{ id: A, schedule: own }], DOSES))).toEqual(["a3"]);
    for (const schedule of [
      inPass(CLOCK),
      { type: "scheduled", slots: [{ time: "08:00" }] },
      { type: "scheduled", times: ["08:00"] },
      { type: "asNeeded" },
    ])
      expect(answers(device([{ id: A, schedule }], DOSES))).toEqual([]);
  });

  describe("two medications in one interval Med time", () => {
    const meds = [A, B].map((id) => ({ id, schedule: inPass(PASS) }));
    // Each read alone would go on from A's 20:00 and B's 23:00, dropping the 19:00 that answered.
    const both: Dose[] = [
      ["old", B, "2026-11-17T10:00"],
      ["b1", B, "2026-11-17T19:00"],
      ["a1", A, "2026-11-17T20:00"],
      ["a2", A, "2026-11-17T21:30"],
      ["b2", B, "2026-11-17T23:00"],
    ];
    // B, which joined later, was last given on its own after A's last answer.
    const joined: Dose[] = [
      ["a1", A, "2026-11-17T10:00"],
      ["a2", A, "2026-11-17T18:00"],
      ["b1", B, "2026-11-17T22:00"],
    ];

    it("are read from their shared sure answer", () => {
      expect(answers(device(meds, both))).toEqual(["b1", "a1", "a2", "b2"]);
      const deleted = device(meds, both, { deletedAt: OLD });
      expect(answers(deleted)).toEqual(["b1", "a1", "a2", "b2"]);
    });

    it("keep the last answer before one's lone dose of its own", () => {
      expect(answers(device(meds, joined))).toEqual(["a2", "b1"]);
    });

    it("are each read alone from due, as is one with an interval of its own", () => {
      const due: PassTiming = { ...TIMING, from: "due" };
      expect(answers(device(meds, both, { timing: due }))).toEqual(["a1", "a2", "b2"]);
      const own = [meds[0]!, { id: B, schedule: TIMING }];
      expect(answers(device(own, both))).toEqual(["a1", "a2", "b2"]);
    });

    it("takes a dose exactly the gap after another as a sure answer, at any minute", () => {
      for (let minute = 0; minute < 60; minute++) {
        const mm = String(minute).padStart(2, "0");
        const doses: Dose[] = [
          ["a", A, `2026-11-17T10:${mm}`],
          ["b", A, `2026-11-17T12:${mm}`],
        ];
        expect(answers(device([meds[0]!], doses))).toEqual(["b"]);
      }
    });
  });

  it("includes a medication stopped long ago, never a deleted one", () => {
    const stopped = { id: A, schedule: inPass(PASS), status: "discontinued" };
    expect(answers(device([stopped], DOSES))).toEqual(["a2", "a3"]);
    expect(wideAnswers(device([stopped], DOSES))).toEqual(["a1", "a2", "a3"]);
    const deleted = { id: A, schedule: inPass(PASS), deletedAt: OLD };
    expect(answers(device([deleted], DOSES))).toEqual([]);
    expect(wideAnswers(device([deleted], DOSES))).toEqual([]);
  });

  it("adds every medication's doses from dosesFrom, whatever its schedule, each once", () => {
    const doses: Dose[] = [["early", A, "2026-11-09T08:00"], ...DOSES];
    expect(wideAnswers(device([{ id: A, schedule: inPass(PASS) }], doses))).toEqual(["a1", "a2", "a3"]);
    for (const schedule of [inPass(CLOCK), { type: "asNeeded" }])
      expect(wideAnswers(device([{ id: A, schedule }], doses))).toEqual(["a1", "a2", "a3"]);
  });
});

describe("what's due in an interval Med time on this device", () => {
  const NOW = new Date("2026-11-19T01:00:00Z");
  const dueOf = (meds: Med[], doses: Dose[], timing: PassTiming | null = TIMING) => {
    const read = device(meds, doses, { timing });
    return toDueDoses(
      {
        medications: read(dueMedicationsQuery(GROUP)),
        passes: read(duePassesQuery(GROUP)),
        doses: read(dosesSinceQuery(GROUP, BEFORE)),
        lastAnswers: read(lastAnswersQuery(GROUP, BEFORE, DOSES_FROM)),
        changes: [],
        recipient: [],
      },
      NOW,
    ).slots.map((s) => [s.medication.id, s.at, s.passId]);
  };

  it("has its next round an interval after the last answer, shared by its medications", () => {
    const meds = [
      { id: A, schedule: inPass(PASS) },
      { id: B, schedule: inPass(PASS) },
    ];
    expect(
      dueOf(meds, [
        ["a", A, "2026-11-17T21:00"],
        ["b", B, "2026-11-17T21:05"],
      ]),
    ).toEqual([
      [A, "2026-11-18T01:00:00.000Z", PASS],
      [B, "2026-11-18T01:00:00.000Z", PASS],
    ]);
  });

  it("goes on from a medication stopped long ago, not a deleted one", () => {
    const doses: Dose[] = [
      ["a", A, "2026-11-17T13:00"],
      ["b", B, "2026-11-17T21:00"],
    ];
    const fromB = [[A, "2026-11-18T01:00:00.000Z", PASS]];
    const stopped = { id: B, schedule: inPass(PASS), status: "discontinued", stoppedOn: "2026-11-18" };
    expect(dueOf([{ id: A, schedule: inPass(PASS) }, stopped], doses)).toEqual(fromB);
    const deleted = { ...stopped, deletedAt: OLD };
    expect(dueOf([{ id: A, schedule: inPass(PASS) }, deleted], doses)).not.toEqual(fromB);
  });

  it("reads a Med time with no timing at its clock time", () => {
    expect(dueOf([{ id: A, schedule: inPass(PASS) }], [], null)).toEqual([
      [A, "2026-11-19T08:00:00.000Z", PASS],
    ]);
  });

  it("reads a clock Med time's answers from the doses alone, the 7 days' doses taking none", () => {
    const doses: Dose[] = ["10", "11", "12", "13", "14", "15", "16", "17", "18"].map((day) => [
      `d${day}`,
      A,
      `2026-11-${day}T08:30`,
    ]);
    const read = device([{ id: A, schedule: inPass(CLOCK) }], doses);
    const rows: Omit<DueDosesRows, "lastAnswers"> = {
      medications: read(dueMedicationsQuery(GROUP)),
      passes: read(duePassesQuery(GROUP)),
      doses: read(dosesSinceQuery(GROUP, BEFORE)),
      changes: [],
      recipient: [],
    };
    const wide = read<EntryRow>(lastAnswersQuery(GROUP, BEFORE, DOSES_FROM));
    expect(wide).toHaveLength(8);
    const slotsOf = (lastAnswers: typeof wide) =>
      toDueDoses({ ...rows, lastAnswers }, NOW).matched.map((s) => [
        s.day,
        s.at,
        s.state,
        s.dose?.id ?? null,
      ]);
    expect(slotsOf(wide)).toEqual(slotsOf(read<EntryRow>(lastAnswersQuery(GROUP, BEFORE, BEFORE))));
    expect(slotsOf(wide)).toContainEqual(["2026-11-18", "2026-11-18T08:00:00.000Z", "given", "d18"]);
  });
});

describe("the shared due feed world (dueFeedWorld)", () => {
  const W = dueFeedWorld();
  const NOW = new Date(W.now);
  const FEED = dueFeedWindow(W.day, W.timeZone);
  const seeded = () => {
    const { insert, read } = emptyDevice();
    insert.pass.run(W.pass.id, GROUP, W.pass.name, W.pass.time, JSON.stringify(W.pass.timing), null);
    for (const m of W.medications)
      insert.medication.run(
        m.id,
        GROUP,
        m.name,
        JSON.stringify(m.schedule),
        m.status,
        m.stoppedOn,
        toLocalTimestamp("2026-01-01T00:00:00Z"),
        toLocalTimestamp(m.deleted ? W.now : "2026-01-01T00:00:00Z"),
        m.deleted ? toLocalTimestamp(W.now) : null,
      );
    for (const d of W.doses)
      insert.dose.run(
        d.id,
        GROUP,
        toLocalTimestamp(d.occurredAt),
        JSON.stringify({
          medicationId: d.medicationId,
          status: "given",
          ...(d.passId ? { passId: d.passId, scheduledFor: d.scheduledFor } : {}),
        }),
        toLocalTimestamp(d.occurredAt),
      );
    return read;
  };
  const nameOf = new Map(W.medications.map((m) => [m.id, m.name]));
  const medicationOf = (row: { details: unknown }) =>
    nameOf.get((JSON.parse(row.details as string) as { medicationId: string }).medicationId);

  it("reads the same lastAnswers as the server", () => {
    const read = seeded();
    const rows = read<{ details: unknown }>(lastAnswersQuery(GROUP, FEED.answersBefore, FEED.dosesFrom));
    expect(rows.map((r) => r.id)).toEqual(W.expected.lastAnswerIds);
    // Stopped Morphine and Haloperidol, moved out of the Med time, still anchor it; deleted Oxycodone doesn't.
    expect(rows.filter((r) => medicationOf(r) === "Morphine")).toHaveLength(2);
    expect(rows.filter((r) => medicationOf(r) === "Haloperidol")).toHaveLength(2);
    expect(rows.some((r) => medicationOf(r) === "Oxycodone")).toBe(false);
    expect(read(dueMedicationsQuery(GROUP)).map((m) => nameOf.get(m.id))).toEqual([
      "Acetaminophen",
      "Haloperidol",
      "Lorazepam",
      "Morphine",
    ]);
  });

  it("reads the next round at 03:00 two days on", () => {
    const read = seeded();
    const due = toDueDoses(
      {
        medications: read(dueMedicationsQuery(GROUP)),
        passes: read(duePassesQuery(GROUP)),
        doses: read(dosesSinceQuery(GROUP, FEED.answersBefore)),
        lastAnswers: read(lastAnswersQuery(GROUP, FEED.answersBefore, FEED.dosesFrom)),
        changes: [],
        recipient: [{ time_zone: W.timeZone } as never],
      },
      NOW,
    );
    const at = W.expected.nextRoundAt;
    expect(
      due.matched
        .filter((s) => s.passId === W.pass.id && !s.dose && s.state !== "missed")
        .map((s) => `${nameOf.get(s.medication.id)} ${s.at} ${s.state}`),
    ).toEqual([`Acetaminophen ${at} overdue`, `Lorazepam ${at} overdue`]);
  });
});

describe("scheduleChangesQuery", () => {
  const FROM = new Date("2026-11-11T00:00:00Z");
  const schedule = inPass(PASS);
  const stopped = { schedule, status: "completed" };
  type Change = [
    medicationId: string,
    change: string,
    day: string,
    over?: { group?: string; deleted?: true },
  ];
  /** The device's read of these medications and changes, each change "medication change day". */
  const changesOn = (meds: Med[], changes: Change[]) => {
    const { insert, read } = emptyDevice();
    for (const m of meds)
      insert.medication.run(
        m.id,
        GROUP,
        m.id,
        JSON.stringify(m.schedule),
        m.status ?? "current",
        m.stoppedOn ?? null,
        OLD,
        OLD,
        m.deletedAt ?? null,
      );
    for (const [medicationId, change, day, over] of changes) {
      const at = `2026-11-${day}T09:00:00.000000Z`;
      insert.change.run(
        `${medicationId} ${change} ${day}`,
        over?.group ?? GROUP,
        at,
        JSON.stringify({ medicationId, change }),
        at,
        over?.deleted ? at : null,
      );
    }
    return { insert, read };
  };

  it("reads the last stop from before the changes only for a medication stopped with no date", () => {
    const { read } = changesOn(
      [
        { id: "undated", ...stopped },
        { id: "lateStop", ...stopped },
        { id: "noEntry", ...stopped },
        { id: "dated", ...stopped, stoppedOn: "2026-11-04" },
        { id: "resumed", schedule },
        { id: "current", schedule },
        { id: "removed", ...stopped, deletedAt: OLD },
      ],
      [
        ["undated", "started", "01"],
        ["undated", "stopped", "02"],
        ["undated", "stopped", "04", { deleted: true }],
        ["undated", "changed", "05"],
        ["undated", "stopped", "06", { group: "g2" }],
        ["lateStop", "stopped", "02"],
        ["lateStop", "stopped", "13"],
        ["noEntry", "started", "01"],
        ["dated", "stopped", "04"],
        ["resumed", "stopped", "02"],
        ["resumed", "resumed", "04"],
        ["current", "started", "01"],
        ["current", "changed", "12"],
        ["removed", "stopped", "04"],
      ],
    );
    expect(read(scheduleChangesQuery(GROUP, FROM)).map((r) => r.id)).toEqual([
      "undated stopped 04",
      "current changed 12",
      "lateStop stopped 13",
    ]);
    const all = read(scheduleChangesQuery(GROUP, new Date("2026-11-03T00:00:00Z"))).map((r) => r.id);
    expect(all.filter((id) => id === "undated stopped 04")).toHaveLength(1);
  });

  it("keeps a medication stopped with no date anchoring its Med time, its stop older than the changes", () => {
    const NOW = new Date("2026-11-19T01:00:00Z");
    const { insert, read } = changesOn(
      [
        { id: A, schedule },
        { id: B, ...stopped },
      ],
      [[B, "stopped", "04"]],
    );
    insert.pass.run(PASS, GROUP, "Pain relief", "08:00", JSON.stringify(TIMING), null);
    for (const [medicationId, at] of [
      [A, "2026-11-03T13:00:00.000000Z"],
      [B, "2026-11-03T13:00:00.000000Z"],
      [B, "2026-11-03T16:30:00.000000Z"],
    ] as const)
      insert.dose.run(
        `${medicationId} ${at}`,
        GROUP,
        at,
        JSON.stringify({ medicationId, status: "given" }),
        at,
      );
    const nextFrom = (changesFrom: Date) =>
      toDueDoses(
        {
          medications: read(dueMedicationsQuery(GROUP)),
          passes: read(duePassesQuery(GROUP)),
          doses: read(dosesSinceQuery(GROUP, BEFORE)),
          lastAnswers: read(lastAnswersQuery(GROUP, BEFORE, DOSES_FROM)),
          changes: read(scheduleChangesQuery(GROUP, changesFrom)),
          recipient: [],
        },
        NOW,
      ).slots.map((s) => [s.medication.id, s.at]);
    // B's 16:30 and 4 hours, as every change ever made reads it.
    expect(nextFrom(FROM)).toEqual([[A, "2026-11-03T20:30:00.000Z"]]);
    expect(nextFrom(FROM)).toEqual(nextFrom(new Date(0)));
  });
});

describe("dueMedicationsQuery", () => {
  it("reads every medication not deleted, whatever its status", () => {
    const schedule = inPass(PASS);
    const read = device(
      [
        { id: "current", schedule },
        { id: "stopped", schedule, status: "discontinued" },
        { id: "completed", schedule, status: "completed" },
        { id: "deleted", schedule, deletedAt: OLD },
      ],
      [],
    );
    expect(read(dueMedicationsQuery(GROUP)).map((r) => r.id)).toEqual(["completed", "current", "stopped"]);
  });
});
