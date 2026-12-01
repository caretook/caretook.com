import type { PassTiming } from "@caretook/data/schema";
import type { PassRow } from "./medicationPasses.sync";
import type { LocalQuery } from "../timeline/timeline.sync";

import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { dueMedicationsQuery, lastAnswersQuery, toDueDoses } from "./dueDoses.sync";

// The due-dose reads over SQLite, then through `dueDoses`: which medications
// and earlier answers a shared interval Med time needs.

const GROUP = "g1";
const PASS = "5f0c2d1e-7a3b-4c8d-9e6f-1a2b3c4d5e6f";
const CLOCK = "0b9e6a3c-4a51-4f0e-9a7e-2c6d1f8e7b21";
const A = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9a1001";
const B = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9a1002";
const BEFORE = new Date("2026-11-18T00:00:00Z");
const CHANGES_FROM = new Date("2026-11-17T00:00:00Z");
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

type Med = { id: string; schedule: unknown; status?: string; updatedAt?: string };

/** A device with these medications, two Med times (`PASS` every 4 hours, `CLOCK` at 08:00) and doses (`[id, medication, time]`). */
const device = (
  meds: Med[],
  doses: [string, string, string][],
  pass: { deletedAt?: string; timing?: PassTiming } = {},
) => {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE medication (id TEXT, group_id TEXT, name TEXT, schedule TEXT, status TEXT, created_at TEXT, updated_at TEXT, deleted_at TEXT);
    CREATE TABLE medication_pass (id TEXT, group_id TEXT, name TEXT, time TEXT, timing TEXT, deleted_at TEXT);
    CREATE TABLE timeline_entry (id TEXT, group_id TEXT, kind TEXT, occurred_at TEXT, time_zone TEXT, details TEXT, created_at TEXT, deleted_at TEXT);
  `);
  for (const m of meds)
    db.prepare("INSERT INTO medication VALUES (?, ?, ?, ?, ?, ?, ?, NULL)").run(
      m.id,
      GROUP,
      m.id,
      JSON.stringify(m.schedule),
      m.status ?? "current",
      OLD,
      m.updatedAt ?? OLD,
    );
  const addPass = db.prepare("INSERT INTO medication_pass VALUES (?, ?, ?, '08:00', ?, ?)");
  addPass.run(PASS, GROUP, "Pain relief", JSON.stringify(pass.timing ?? TIMING), pass.deletedAt ?? null);
  addPass.run(CLOCK, GROUP, "Morning", null, null);
  for (const [id, medicationId, at] of doses)
    db.prepare("INSERT INTO timeline_entry VALUES (?, ?, 'dose', ?, 'UTC', ?, ?, NULL)").run(
      id,
      GROUP,
      `${at}:00.000000Z`,
      JSON.stringify({ medicationId, status: "given" }),
      `${at}:00.000000Z`,
    );
  return <T>({ sql, params }: LocalQuery) =>
    db.prepare(sql).all(...(params as string[])) as unknown as (T & { id: string })[];
};
type Read = ReturnType<typeof device>;

const answers = (read: Read) => read(lastAnswersQuery(GROUP, BEFORE, CHANGES_FROM)).map((r) => r.id);

// 08:00, 12:00, an extra 90 minutes later (inside the 4-hour gap of 2 hours), then nothing.
const DOSES: [string, string, string][] = [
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
    const both: [string, string, string][] = [
      ["old", B, "2026-11-17T10:00"],
      ["b1", B, "2026-11-17T19:00"],
      ["a1", A, "2026-11-17T20:00"],
      ["a2", A, "2026-11-17T21:30"],
      ["b2", B, "2026-11-17T23:00"],
    ];
    // B, which joined later, was last given on its own after A's last answer.
    const joined: [string, string, string][] = [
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
      const due: PassTiming = { ...TIMING!, from: "due" };
      expect(answers(device(meds, both, { timing: due }))).toEqual(["a1", "a2", "b2"]);
      const own = [meds[0]!, { id: B, schedule: TIMING }];
      expect(answers(device(own, both))).toEqual(["a1", "a2", "b2"]);
    });

    it("takes a dose exactly the gap after another as a sure answer, at any minute", () => {
      for (let minute = 0; minute < 60; minute++) {
        const mm = String(minute).padStart(2, "0");
        const doses: [string, string, string][] = [
          ["a", A, `2026-11-17T10:${mm}`],
          ["b", A, `2026-11-17T12:${mm}`],
        ];
        expect(answers(device([meds[0]!], doses))).toEqual(["b"]);
      }
    });
  });

  it("includes one stopped since the history starts, never one stopped long ago", () => {
    const stopped = { id: A, schedule: inPass(PASS), status: "discontinued" };
    expect(answers(device([{ ...stopped, updatedAt: "2026-11-18T09:00:00.000000Z" }], DOSES))).toEqual([
      "a2",
      "a3",
    ]);
    expect(answers(device([stopped], DOSES))).toEqual([]);
  });
});

describe("what's due in an interval Med time on this device", () => {
  const NOW = new Date("2026-11-19T01:00:00Z");
  const dueOf = (meds: Med[], doses: [string, string, string][], timing: PassTiming = TIMING) => {
    const read = device(meds, doses);
    const from = new Date("2026-11-18T00:00:00Z");
    const rows = read<Parameters<typeof toDueDoses>[0]["medications"][number]>(
      dueMedicationsQuery(GROUP, CHANGES_FROM),
    );
    const passes: PassRow[] = [
      {
        id: PASS,
        group_id: GROUP,
        recipient_id: "r1",
        name: "Pain relief",
        time: "08:00",
        timing: timing && JSON.stringify(timing),
        sort_order: 0,
        deleted_at: null,
        created_at: OLD,
        updated_at: OLD,
        created_by: "u1",
        updated_by: "u1",
      },
    ];
    return toDueDoses(
      {
        medications: rows,
        passes,
        doses: [],
        lastAnswers: read(lastAnswersQuery(GROUP, from, CHANGES_FROM)),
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

  it("reads a Med time with no timing at its clock time", () => {
    expect(dueOf([{ id: A, schedule: inPass(PASS) }], [], null)).toEqual([
      [A, "2026-11-19T08:00:00.000Z", PASS],
    ]);
  });
});

describe("dueMedicationsQuery", () => {
  it("reads current ones and those changed since the history starts", () => {
    const schedule = inPass(PASS);
    const read = device(
      [
        { id: "current", schedule },
        { id: "recent", schedule, status: "discontinued", updatedAt: "2026-11-17T00:00:00.000000Z" },
        { id: "old", schedule, status: "completed" },
      ],
      [],
    );
    expect(read(dueMedicationsQuery(GROUP, CHANGES_FROM)).map((r) => r.id)).toEqual(["current", "recent"]);
  });
});
