import type { DueDose, DueDosesInput, DueMedication } from "../../db/schema";

import { describe, expect, it } from "vitest";
import { dueDoses } from "../../db/schema";
import { serverWords } from "../../i18n/server";
import { dosePushText, planDosePushes } from "./dosePush";

// Which dose pings are due, on what the real core (`dueDoses`) says is. Los
// Angeles times; all data is made up.

const LA = "America/Los_Angeles";
const PASS = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1001";
// 8:00 AM on Thu 19 Nov 2026 (PST).
const EIGHT = "2026-11-19T16:00:00.000Z";
const plus = (iso: string, minutes: number) => new Date(Date.parse(iso) + minutes * 60_000);

const timed = (...times: string[]): DueMedication["schedule"] => ({
  type: "scheduled",
  slots: times.map((time) => ({ time })),
});
const every = (hours: number, from: "due" | "given", startsAt: string): DueMedication["schedule"] => ({
  type: "interval",
  everyMinutes: hours * 60,
  from,
  startsAt,
});
const med = (id: string, over: Partial<DueMedication> = {}): DueMedication => ({
  id,
  name: id,
  strength: null,
  dose: "1 tablet",
  schedule: timed("08:00"),
  status: "current",
  deletedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...over,
});
const dose = (medicationId: string, occurredAt: string, status: DueDose["details"]["status"] = "given") => ({
  id: `${medicationId}-${occurredAt}`,
  occurredAt,
  details: { medicationId, status, scheduledFor: null },
});

const plan = (medications: DueMedication[], now: Date, over: Partial<DueDosesInput> = {}) =>
  planDosePushes(dueDoses({ medications, doses: [], lastAnswers: [], now, timeZone: LA, ...over }), now);
const kinds = (sends: ReturnType<typeof plan>) => sends.map((s) => `${s.kind} ${s.at}`);

describe("planDosePushes", () => {
  it("makes one ping for every medication at one moment, in a med time or at a time of its own", () => {
    const inPass = med("a", { schedule: { type: "scheduled", slots: [{ passId: PASS }] } });
    const passes = [{ id: PASS, time: "08:00", timing: null }];
    expect(plan([inPass, med("b")], new Date(EIGHT), { passes })).toEqual([
      { kind: "due", at: EIGHT, expiresAt: plus(EIGHT, 60).toISOString() },
    ]);
  });

  it.each(["given", "skipped", "refused"] as const)(
    "pings while any dose at the moment is open, and not once each is answered (%s)",
    (status) => {
      const both = [med("a"), med("b")];
      const one = [dose("a", plus(EIGHT, 5).toISOString(), status)];
      const now = plus(EIGHT, 70);
      expect(kinds(plan(both, now, { doses: one }))).toEqual([`unmarked ${EIGHT}`]);
      const all = [...one, dose("b", plus(EIGHT, 6).toISOString(), status)];
      expect(plan(both, now, { doses: all })).toEqual([]);
    },
  );

  it("opens and closes each kind's window: due for 30 minutes, unmarked from 1 to 3 hours", () => {
    const at = (minutes: number) => plan([med("a")], plus(EIGHT, minutes)).map((s) => s.kind);
    expect([-1, 0, 29, 30, 59, 60, 179, 180].map((m) => [m, ...at(m)])).toEqual([
      [-1],
      [0, "due"],
      [29, "due"],
      [30],
      [59],
      [60, "unmarked"],
      [179, "unmarked"],
      [180],
    ]);
    expect(plan([med("a")], plus(EIGHT, 60))[0]!.expiresAt).toBe(plus(EIGHT, 180).toISOString());
  });

  it("gives 11:30 PM its second ping after midnight", () => {
    const late = "2026-11-20T07:30:00.000Z";
    expect(kinds(plan([med("a", { schedule: timed("23:30") })], plus(late, 65)))).toEqual([
      `unmarked ${late}`,
    ]);
  });

  it("gives an hourly dose its second ping though the next is due", () => {
    const hourly = med("a", { schedule: every(1, "due", EIGHT) });
    expect(kinds(plan([hourly], plus(EIGHT, 60)))).toEqual([
      `unmarked ${EIGHT}`,
      `due ${plus(EIGHT, 60).toISOString()}`,
    ]);
  });

  describe("an open interval dose whose schedule changed after it was due", () => {
    const changedAt = plus(EIGHT, 20).toISOString();
    const change = (before: DueMedication["schedule"], after: DueMedication["schedule"]) => ({
      id: "changed",
      occurredAt: changedAt,
      details: {
        medicationId: "a",
        change: "changed",
        fields: ["schedule"],
        before: { schedule: before },
        after: { schedule: after },
      },
    });
    const before = every(6, "due", EIGHT);

    it.each<[string, DueMedication["schedule"]]>([
      ["another interval", every(8, "due", "2026-11-20T00:00:00.000Z")],
      ["as needed", { type: "asNeeded" }],
    ])("pings nobody once it's %s", (_name, after) => {
      const changes = [change(before, after)];
      expect(plan([med("a", { schedule: after })], plus(EIGHT, 61), { changes })).toEqual([]);
      // Unchanged, it would.
      expect(kinds(plan([med("a", { schedule: before })], plus(EIGHT, 61)))).toEqual([`unmarked ${EIGHT}`]);
    });

    it("nor in a shared round, once its med time's rule changed", () => {
      const inPass = med("a", { schedule: { type: "scheduled", slots: [{ passId: PASS }] } });
      const timing = (hours: number, startsAt: string) => ({
        type: "interval" as const,
        everyMinutes: hours * 60,
        from: "given" as const,
        startsAt,
      });
      const [six, eight] = [timing(6, EIGHT), timing(8, "2026-11-20T00:00:00.000Z")];
      const moved = {
        id: "moved",
        occurredAt: changedAt,
        details: {
          change: "passMoved",
          passId: PASS,
          passName: "Comfort",
          beforeTime: "08:00",
          afterTime: "16:00",
          beforeTiming: six,
          afterTiming: eight,
          medicationIds: ["a"],
        },
      };
      const now = plus(EIGHT, 61);
      expect(
        plan([inPass], now, { passes: [{ id: PASS, time: "16:00", timing: eight }], changes: [moved] }),
      ).toEqual([]);
      expect(kinds(plan([inPass], now, { passes: [{ id: PASS, time: "08:00", timing: six }] }))).toEqual([
        `unmarked ${EIGHT}`,
      ]);
    });
  });

  it("never pings for as needed, unknown or stopped medications, or a time before one was added", () => {
    const none = [
      med("asNeeded", { schedule: { type: "asNeeded" } }),
      med("unknown", { schedule: { type: "unknown" } }),
      med("stopped", { status: "discontinued", stoppedOn: "2026-11-19" }),
    ];
    expect(plan(none, new Date(EIGHT))).toEqual([]);
    const added = plus(EIGHT, 10).toISOString();
    const started = { id: "s", occurredAt: added, details: { medicationId: "new", change: "started" } };
    expect(plan([med("new", { createdAt: added })], plus(EIGHT, 15), { changes: [started] })).toEqual([]);
  });

  describe("an every-few-hours medication whose first dose was set in the past", () => {
    const added = plus(EIGHT, 70).toISOString();
    const own = (change: string, over: object = {}) => ({
      id: change,
      occurredAt: added,
      details: { medicationId: "a", change, ...over },
    });
    const sixHourly = every(6, "due", EIGHT);
    const clock = timed("20:00");
    const switched = own("changed", {
      fields: ["schedule"],
      before: { schedule: clock },
      after: { schedule: sixHourly },
    });

    it.each([
      ["added", med("a", { schedule: sixHourly, createdAt: added }), own("started")],
      [
        "added, counted from given",
        med("a", { schedule: every(6, "given", EIGHT), createdAt: added }),
        own("started"),
      ],
      ["switched from clock times", med("a", { schedule: sixHourly }), switched],
    ])("pings nobody for that dose, still due on Today, once %s", (_name, medication, change) => {
      const now = plus(EIGHT, 71);
      const due = dueDoses({
        medications: [medication],
        doses: [],
        lastAnswers: [],
        changes: [change],
        now,
        timeZone: LA,
      });
      expect(due.matched).toContainEqual(expect.objectContaining({ at: EIGHT, state: "overdue" }));
      expect(planDosePushes(due, now)).toEqual([]);
    });

    it("pings for the next one, and for a first dose at the minute it was added", () => {
      const m = [med("a", { schedule: sixHourly, createdAt: added })];
      expect(kinds(plan(m, plus(EIGHT, 360), { changes: [own("started")] }))).toEqual([
        `due ${plus(EIGHT, 360).toISOString()}`,
      ]);
      const sameMinute = new Date(Date.parse(EIGHT) + 40_000).toISOString();
      const now = [med("a", { schedule: sixHourly, createdAt: sameMinute })];
      const changes = [{ ...own("started"), occurredAt: sameMinute }];
      expect(kinds(plan(now, plus(EIGHT, 1), { changes }))).toEqual([`due ${EIGHT}`]);
    });
  });

  it("keeps to the moment across a clock change", () => {
    // 1:30 AM comes twice on Sun 1 Nov 2026; the dose is the first one's.
    const first = "2026-11-01T08:30:00.000Z";
    const m = [med("a", { schedule: timed("01:30") })];
    expect(kinds(plan(m, new Date(first)))).toEqual([`due ${first}`]);
    // The second 1:30 is an hour on: unmarked, not due again.
    expect(kinds(plan(m, plus(first, 60)))).toEqual([`unmarked ${first}`]);
  });
});

describe("dosePushText: the lock screen says a time and nothing else", () => {
  it("in English and Spanish", () => {
    const due = { kind: "due", at: EIGHT } as const;
    const unmarked = { kind: "unmarked", at: EIGHT } as const;
    expect(dosePushText(due, LA)).toEqual({ title: "Caretook reminder", body: "Due at 8:00 AM" });
    expect(dosePushText(unmarked, LA).body).toBe("Not marked yet: 8:00 AM");
    const es = serverWords("es");
    expect(dosePushText(due, LA, es)).toEqual({ title: "Recordatorio de Caretook", body: "Toca: 8:00 a.m." });
    expect(dosePushText(unmarked, LA, es).body).toBe("Aún sin marcar: 8:00 a.m.");
  });
});
