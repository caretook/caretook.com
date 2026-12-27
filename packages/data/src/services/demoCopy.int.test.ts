import type { Tx } from "../db";
import type { DateRule, TemplateRow } from "./demoCopyRegistry";

import { inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createUser, ok } from "../../test/fixtures";
import { SYSTEM_USER } from "../constants";
import { getDb, withTransaction } from "../db";
import {
  appointmentSeriesRoleSchema,
  conditionChangeId,
  conditionManagerId,
  doseSlotId,
  entryEventId,
  entryMedicationId,
  providerPlaceId,
  entryMemberId,
  entryNeedId,
  entryProviderId,
  entryTodoId,
  groupRoleId,
  groupRoleSchema,
  isTagIdFor,
  medicationChangeId,
  medicationConditionId,
  passMovedId,
  passRoundId,
  recordTagId,
  seriesRoleId,
  symptomTypeId,
  timelineEntryEventSchema,
  timelineEntryMedicationSchema,
  timelineEntryNeedSchema,
  timelineEntrySchema,
} from "../db/schema";
import { seed } from "../db/seeds";
import { DEV_RECIPIENT_ID } from "../db/seeds/careGroups";
import { seriesVisitId } from "../domain/appointments";
import { nextTodoId } from "../domain/appointments/todoRepeat";
import { addDays } from "../domain/core/entryTiming";
import { dayInZone, zonedInstant } from "../domain/core/zonedDay";
import { daysBetween, moveInstant, moveRule } from "../domain/demo/dateShift";
import { customRole } from "../domain/timeline";
import { isError } from "../errors";
import { DEMO_COPY_REGISTRY, DEMO_GROUP_DATES, namesDatePath, UUID_PATTERN } from "./demoCopyRegistry";
import { copyFor, copyKeys, TEMPLATE_GROUP_IDS } from "./demoCopyService";

// The demo copier on the seeded database: two copies for two people,
// compared with the template groups table by table.

const TEMPLATES = Object.values(TEMPLATE_GROUP_IDS);
const DEV = TEMPLATE_GROUP_IDS.bells;
const UUID = new RegExp(UUID_PATTERN, "gi");

const copiedTables = Object.entries(DEMO_COPY_REGISTRY)
  .filter(([, rule]) => rule.how !== "skip")
  .map(([table]) => table);

/** Each copied table's date rule, the group's own row's included. */
const DATE_RULES: Record<string, DateRule> = {
  care_group: DEMO_GROUP_DATES,
  ...Object.fromEntries(
    Object.entries(DEMO_COPY_REGISTRY).flatMap(([table, rule]) =>
      rule.how === "skip" ? [] : [[table, rule.dates] as const],
    ),
  ),
};

/** How far copy A's dates move. */
const MOVE_DAYS = 10;

/** Each column of `tables` with its data type. */
const columnTypes = async (tables: readonly string[]) =>
  (
    await getDb().execute<{ table: string; column: string; type: string }>(sql`
      SELECT table_name AS table, column_name AS column, data_type AS type FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name IN (${sql.join([...tables], sql`, `)})`)
  ).rows;

/** Every string inside a JSON value, with its path (keys and array indexes). */
const jsonStrings = (value: unknown, path: string[] = []): { path: string[]; value: string }[] => {
  if (typeof value === "string") return [{ path, value }];
  if (Array.isArray(value)) return value.flatMap((v, i) => jsonStrings(v, [...path, String(i)]));
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([k, v]) => jsonStrings(v, [...path, k]));
  return [];
};

const LOOKS_DATED = /^\d{4}-\d{2}-\d{2}/;

/** The wall-clock day and time (to the millisecond) of `iso` in `zone`. */
const wallClock = (iso: string, zone: string) => {
  const at = new Date(iso);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const ms = String(at.getUTCMilliseconds()).padStart(3, "0");
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}:${parts.second}.${ms}`,
  };
};

/** A date or time as its wall-clock day `days` later and its time of day in `zone`; anything else as it is. */
const shifted = (value: unknown, zone: string, days: number) => {
  if (typeof value !== "string") return value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return addDays(value, days);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value)) return value;
  const { day, time } = wallClock(value, zone);
  return `${addDays(day, days)} ${time}`;
};

const groupTables = async (tx: Tx | ReturnType<typeof getDb> = getDb()) =>
  (
    await tx.execute<{ name: string }>(sql`
      SELECT DISTINCT table_name AS name FROM information_schema.columns
      WHERE table_schema = current_schema() AND column_name = 'group_id' ORDER BY 1`)
  ).rows.map((r) => r.name);

const rowsOf = async (
  table: string,
  groupIds: readonly string[],
  db: Tx | ReturnType<typeof getDb> = getDb(),
) =>
  (
    await db.execute<{ row: TemplateRow }>(sql`
      SELECT to_json(r) AS row FROM ${sql.identifier(table)} r
      WHERE group_id IN (${sql.join([...groupIds], sql`, `)})`)
  ).rows.map((r) => r.row);

const str = (row: TemplateRow, column: string) => row[column] as string;
const details = (row: TemplateRow) => (row.details ?? {}) as Record<string, string>;
const utcDay = (at: string) => new Date(at).toISOString().slice(0, 10);

/** Each derived id, as a row's own columns build it: true when the row's id is that. */
const DERIVED: { name: string; table: string; holds: (row: TemplateRow) => boolean }[] = [
  {
    name: "tag",
    table: "tag",
    holds: (r) => isTagIdFor(str(r, "group_id"), str(r, "name_key"), str(r, "id")),
  },
  {
    name: "symptom type",
    table: "symptom_type",
    holds: (r) => r.id === symptomTypeId(str(r, "group_id"), str(r, "name")),
  },
  {
    name: "record tag",
    table: "record_tag",
    holds: (r) =>
      r.id ===
      recordTagId(
        str(r, "tag_id"),
        str(r, "entry_id") ?? str(r, "todo_id") ?? str(r, "provider_id") ?? str(r, "medication_id"),
      ),
  },
  {
    name: "group role",
    table: "group_role",
    holds: (r) => r.id === groupRoleId(str(r, "group_id"), str(r, "name")),
  },
  {
    name: "series role",
    table: "appointment_series_role",
    holds: (r) => r.id === seriesRoleId(str(r, "series_id"), str(r, "role") as never, null),
  },
  {
    name: "condition manager",
    table: "condition_manager",
    holds: (r) => r.id === conditionManagerId(str(r, "condition_id"), str(r, "provider_id")),
  },
  {
    name: "medication condition",
    table: "medication_condition",
    holds: (r) => r.id === medicationConditionId(str(r, "medication_id"), str(r, "condition_id")),
  },
  {
    name: "entry member",
    table: "timeline_entry_member",
    holds: (r) =>
      !!r.user_id && r.id === entryMemberId(str(r, "entry_id"), str(r, "role") as never, str(r, "user_id")),
  },
  {
    name: "entry need",
    table: "timeline_entry_need",
    holds: (r) => r.id === entryNeedId(str(r, "entry_id"), str(r, "role") as never),
  },
  {
    name: "entry provider",
    table: "timeline_entry_provider",
    holds: (r) => r.id === entryProviderId(str(r, "entry_id"), str(r, "provider_id")),
  },
  {
    name: "provider place",
    table: "provider_place",
    holds: (r) => r.id === providerPlaceId(str(r, "provider_id"), str(r, "place_id")),
  },
  {
    name: "entry todo",
    table: "timeline_entry_todo",
    holds: (r) => r.id === entryTodoId(str(r, "entry_id"), str(r, "todo_id")),
  },
  {
    name: "entry event",
    table: "timeline_entry_event",
    holds: (r) => r.id === entryEventId(str(r, "entry_id"), str(r, "event_id")),
  },
  {
    name: "entry medication",
    table: "timeline_entry_medication",
    holds: (r) => r.id === entryMedicationId(str(r, "entry_id"), str(r, "medication_id")),
  },
  {
    name: "note document",
    table: "note_document",
    holds: (r) =>
      [r.entry_id, r.provider_id, r.medication_id, r.care_period_id, r.todo_id].includes(r.id) && !!r.id,
  },
  {
    name: "later todo",
    table: "todo",
    holds: (r) => !!r.repeat_id && !!r.due_on && r.id === nextTodoId(str(r, "repeat_id"), str(r, "due_on")),
  },
  {
    name: "series visit",
    table: "timeline_entry",
    holds: (r) => !!r.series_id && r.id === seriesVisitId(str(r, "series_id"), str(r, "series_day")),
  },
  {
    name: "medication change",
    table: "timeline_entry",
    holds: (r) =>
      r.kind === "medicationChange" &&
      r.id === medicationChangeId(details(r).medicationId ?? "", str(r, "occurred_at")),
  },
  {
    name: "pass moved",
    table: "timeline_entry",
    holds: (r) =>
      details(r).change === "passMoved" && r.id === passMovedId(details(r).passId!, str(r, "occurred_at")),
  },
  {
    name: "condition change",
    table: "timeline_entry",
    holds: (r) =>
      r.kind === "conditionChange" &&
      r.id === conditionChangeId(details(r).conditionId!, str(r, "occurred_at")),
  },
  {
    name: "dose slot",
    table: "timeline_entry",
    holds: (r) => {
      const d = details(r);
      return (
        r.kind === "dose" &&
        !!d.passId &&
        r.id === doseSlotId(d.medicationId!, utcDay(str(r, "occurred_at")), d.passId, d.status as never)
      );
    },
  },
  {
    name: "pass round",
    table: "timeline_entry",
    holds: (r) => {
      const d = details(r);
      // The recipient's day: an evening's round is on the next UTC day.
      const day = dayInZone(new Date(str(r, "occurred_at")), str(r, "time_zone"));
      return !!d.passLogId && d.passLogId === passRoundId(`pass:${d.passId}`, day);
    },
  },
];

// Derived rows the seed doesn't make, added to the bells template for this file and removed after.
const EXTRA_DAY = "2026-12-10";
const EXTRA_AT = `${EXTRA_DAY}T16:00:00.000Z`;
/** A paper no seed makes, naming a seeded medication. */
const EXTRA_PAPER = "6f2b9c1e-3a47-4d58-8e0b-5c7a1d9f4e20";
let extras: {
  entries: string[];
  events: string[];
  roles: string[];
  needs: string[];
  seriesRoles: string[];
} = {
  entries: [],
  events: [],
  roles: [],
  needs: [],
  seriesRoles: [],
};

const addExtras = async () => {
  const db = getDb();
  const audits = { createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id };
  const [medication] = (await rowsOf("medication", [DEV])).filter((m) =>
    ((m.schedule as { slots?: { passId?: string }[] }).slots ?? []).some((s) => s.passId),
  );
  const passId = (medication!.schedule as { slots: { passId: string }[] }).slots[0]!.passId;
  const medicationId = str(medication!, "id");
  const conditionId = str((await rowsOf("recipient_condition", [DEV]))[0]!, "id");
  const seriesId = str((await rowsOf("appointment_series", [DEV]))[0]!, "id");
  const note = (await rowsOf("timeline_entry", [DEV])).find((e) => e.kind === "note")!;
  const base = { groupId: DEV, recipientId: DEV_RECIPIENT_ID, timeZone: "America/Los_Angeles", ...audits };

  const entries = [
    {
      ...base,
      id: doseSlotId(medicationId, EXTRA_DAY, passId, "given"),
      kind: "dose" as const,
      occurredAt: EXTRA_AT,
      details: {
        medicationId,
        passId,
        status: "given",
        amount: "1 tablet",
        scheduledFor: "08:00",
        passLogId: passRoundId(`pass:${passId}`, EXTRA_DAY),
      },
    },
    {
      ...base,
      id: passMovedId(passId, EXTRA_AT),
      kind: "medicationChange" as const,
      occurredAt: EXTRA_AT,
      details: {
        change: "passMoved",
        passId,
        passName: "Morning",
        beforeTime: "08:00",
        afterTime: "08:30",
        medicationIds: [medicationId],
      },
    },
    {
      ...base,
      id: EXTRA_PAPER,
      kind: "paperwork" as const,
      title: "Made-up discharge papers",
      occurredAt: EXTRA_AT,
      details: null,
    },
    {
      ...base,
      id: conditionChangeId(conditionId, EXTRA_AT),
      kind: "conditionChange" as const,
      occurredAt: EXTRA_AT,
      details: {
        conditionId,
        conditionName: "Made-up condition",
        change: "added",
        after: { status: "active" },
      },
    },
  ];
  await db.insert(timelineEntrySchema).values(entries as never);
  const roleId = groupRoleId(DEV, "Ride home");
  await db.insert(groupRoleSchema).values({ id: roleId, groupId: DEV, name: "Ride home", ...audits });
  const role = customRole(roleId);
  const needId = entryNeedId(str(note, "id"), role);
  await db
    .insert(timelineEntryNeedSchema)
    .values({ id: needId, groupId: DEV, entryId: str(note, "id"), role, ...audits });
  // Seeded events and notes are copied whatever their time, so the link is too.
  const event = (await rowsOf("timeline_entry", [DEV])).find((e) => e.kind === "event" && !e.deleted_at)!;
  const linkId = entryEventId(str(note, "id"), str(event, "id"));
  await db.insert(timelineEntryEventSchema).values({
    id: linkId,
    groupId: DEV,
    entryId: str(note, "id"),
    eventId: str(event, "id"),
    ...audits,
  });
  // The paper's link is removed with the paper (the key cascades).
  await db.insert(timelineEntryMedicationSchema).values({
    id: entryMedicationId(EXTRA_PAPER, medicationId),
    groupId: DEV,
    entryId: EXTRA_PAPER,
    medicationId,
    ...audits,
  });
  const seriesRoleRow = seriesRoleId(seriesId, role, null);
  await db
    .insert(appointmentSeriesRoleSchema)
    .values({ id: seriesRoleRow, groupId: DEV, seriesId, role, userId: null, ...audits });
  extras = {
    entries: entries.map((e) => e.id),
    events: [linkId],
    roles: [roleId],
    needs: [needId],
    seriesRoles: [seriesRoleRow],
  };
};

const removeExtras = async () => {
  const db = getDb();
  await db
    .delete(appointmentSeriesRoleSchema)
    .where(inArray(appointmentSeriesRoleSchema.id, extras.seriesRoles));
  await db.delete(timelineEntryEventSchema).where(inArray(timelineEntryEventSchema.id, extras.events));
  await db.delete(timelineEntryNeedSchema).where(inArray(timelineEntryNeedSchema.id, extras.needs));
  await db.delete(groupRoleSchema).where(inArray(groupRoleSchema.id, extras.roles));
  await db.delete(timelineEntrySchema).where(inArray(timelineEntrySchema.id, extras.entries));
};

const copy = async (userId: string, now?: number) => {
  const keys = ok(await copyKeys());
  return ok(await withTransaction((tx) => copyFor(tx, { userId, now, keys })));
};

/** Each template group's creation instant, day and zone (its care recipient's). */
const templateDays = async () => {
  const groups = (
    await getDb().execute<{ id: string; created_at: string; zone: string }>(sql`
      SELECT g.id, g.created_at, r.time_zone AS zone FROM care_group g JOIN care_recipient r ON r.group_id = g.id
      WHERE g.id IN (${sql.join(TEMPLATES, sql`, `)})`)
  ).rows;
  return groups.map((g) => ({
    id: g.id,
    zone: g.zone,
    created: new Date(g.created_at).toISOString(),
    day: dayInZone(new Date(g.created_at), g.zone),
  }));
};

let visitorA: string;
let visitorB: string;
let copyA: { bells: string; basics: string };
let copyB: { bells: string; basics: string };

beforeAll(async () => {
  const seeded = await seed();
  if (isError(seeded)) throw seeded;
  await addExtras();
  visitorA = (await createUser("demo-a")).user.id;
  visitorB = (await createUser("demo-b")).user.id;
  // Copy A is made MOVE_DAYS after the templates were, at the time of day the later one was (so no
  // entry logged before then lands after copy A's now); copy B the day they were seeded.
  const at = Math.max(
    ...(await templateDays()).map((g) => new Date(moveInstant(g.created, MOVE_DAYS, g.zone)).getTime()),
  );
  copyA = await copy(visitorA, at);
  copyB = await copy(visitorB);
}, 120_000);

afterAll(async () => {
  const copies = [copyA, copyB].filter(Boolean).flatMap((c) => [c.bells, c.basics]);
  if (copies.length)
    await getDb().execute(sql`DELETE FROM care_group WHERE id IN (${sql.join(copies, sql`, `)})`);
  await removeExtras();
});

describe("demoCopyService.copyFor", () => {
  it("has a registry entry for every table with a group column, and none for a table without", async () => {
    expect(Object.keys(DEMO_COPY_REGISTRY).sort()).toEqual(await groupTables());
  });

  it("refuses, writing nothing, while a table with a group column has no entry", async () => {
    const db = getDb();
    let seen: { res: unknown; before: number; after: number } | undefined;
    await db
      .transaction(async (tx) => {
        await tx.execute(
          sql`CREATE TABLE demo_copy_unlisted (id uuid PRIMARY KEY, group_id uuid REFERENCES care_group (id))`,
        );
        const groups = async () =>
          (await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM care_group`)).rows[0]!.n;
        const before = await groups();
        const res = await copyFor(tx, { userId: visitorA, keys: ok(await copyKeys()) });
        seen = { res, before, after: await groups() };
        tx.rollback();
      })
      .catch(() => undefined);
    expect(isError(seen?.res) && seen.res.code).toBe("demoCopyService:unlisted");
    expect(seen?.after).toBe(seen?.before);
  });

  it("gives each copy the template's rows, table by table, and nothing of the skipped tables", async () => {
    for (const table of await groupTables()) {
      const rule = DEMO_COPY_REGISTRY[table]!;
      for (const [template, a, b] of [
        [TEMPLATE_GROUP_IDS.bells, copyA.bells, copyB.bells],
        [TEMPLATE_GROUP_IDS.basics, copyA.basics, copyB.basics],
      ] as const) {
        const want = rule.how === "skip" ? 0 : (await rowsOf(table, [template])).length;
        const extra = table === "care_group_member" ? 1 : 0;
        expect({ table, n: (await rowsOf(table, [a])).length }).toEqual({ table, n: want + extra });
        expect({ table, n: (await rowsOf(table, [b])).length }).toEqual({ table, n: want + extra });
      }
    }
  });

  it("gives every copied row a fresh id, and every id in a copy's rows, JSON and text included, is the copy's own", async () => {
    const idsOf = async (groups: string[]) => {
      const ids = new Set(groups);
      for (const table of copiedTables)
        for (const row of await rowsOf(table, groups)) if (row.id) ids.add(str(row, "id"));
      return ids;
    };
    const template = await idsOf(TEMPLATES);
    const a = await idsOf([copyA.bells, copyA.basics]);
    const b = await idsOf([copyB.bells, copyB.basics]);
    expect([...a].filter((id) => template.has(id) || b.has(id))).toEqual([]);
    expect([...b].filter((id) => template.has(id))).toEqual([]);

    for (const table of copiedTables) {
      // A document names the template document whose stored bytes it shares (`sealed_as`).
      const named = (await rowsOf(table, [copyA.bells, copyA.basics])).flatMap((row) =>
        (JSON.stringify({ ...row, sealed_as: null }).match(UUID) ?? []).map((id) => id.toLowerCase()),
      );
      expect({ table, foreign: named.filter((id) => template.has(id) || b.has(id)) }).toEqual({
        table,
        foreign: [],
      });
    }

    // What JSON names in the template, the copy names its own of.
    const entries = await rowsOf("timeline_entry", [copyA.bells]);
    const medications = new Set((await rowsOf("medication", [copyA.bells])).map((m) => str(m, "id")));
    const passes = new Set((await rowsOf("medication_pass", [copyA.bells])).map((p) => str(p, "id")));
    const named = entries.map((e) => details(e).medicationId).filter(Boolean);
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((id) => !medications.has(id!))).toEqual([]);
    const scheduled = (await rowsOf("medication", [copyA.bells])).flatMap((m) =>
      ((m.schedule as { slots?: { passId?: string }[] }).slots ?? []).map((s) => s.passId).filter(Boolean),
    );
    expect(scheduled.length).toBeGreaterThan(0);
    expect(scheduled.filter((id) => !passes.has(id!))).toEqual([]);
  });

  it("builds each derived id again from the copy's own ids", async () => {
    for (const { name, table, holds } of DERIVED) {
      const want = (await rowsOf(table, TEMPLATES)).filter(holds).length;
      expect({ name, want: want > 0 }).toEqual({ name, want: true });
      for (const groups of [
        [copyA.bells, copyA.basics],
        [copyB.bells, copyB.basics],
      ])
        expect({ name, n: (await rowsOf(table, groups)).filter(holds).length }).toEqual({ name, n: want });
    }
  });

  it("names every date column of the copied tables, every date inside their JSON and every repeat rule", async () => {
    const tables = Object.keys(DATE_RULES);
    const types = await columnTypes(tables);
    const dated = types.filter((c) => c.type === "date" || c.type.startsWith("timestamp"));
    const unnamed = dated
      .filter(({ table, column }) => {
        const rule = DATE_RULES[table]!;
        return !rule.move.includes(column) && !(rule.keep ?? []).includes(column);
      })
      .map(({ table, column }) => `${table}.${column}`);
    expect(unnamed).toEqual([]);
    // A name with no column would move nothing.
    const exists = new Set(types.map((c) => `${c.table}.${c.column}`));
    const named = Object.entries(DATE_RULES).flatMap(([table, rule]) =>
      [...rule.move, ...(rule.keep ?? []), ...(rule.rules ?? []), ...Object.keys(rule.json ?? {})].map(
        (column) => `${table}.${column}`,
      ),
    );
    expect(named.filter((c) => !exists.has(c))).toEqual([]);

    const json = types.filter((c) => c.type === "json" || c.type === "jsonb");
    const texts = types.filter((c) => c.type === "text");
    const unnamedJson = new Set<string>();
    const unnamedRules = new Set<string>();
    for (const table of copiedTables) {
      const rule = DATE_RULES[table]!;
      const rows = await rowsOf(table, TEMPLATES);
      for (const { column } of json.filter((c) => c.table === table))
        for (const row of rows)
          for (const { path, value } of jsonStrings(row[column]))
            if (LOOKS_DATED.test(value) && !namesDatePath(rule.json?.[column] ?? [], path))
              unnamedJson.add(`${table}.${column}:${path.join(".")}`);
      for (const { column } of texts.filter((c) => c.table === table))
        if (
          rows.some((r) => typeof r[column] === "string" && r[column].includes("FREQ=")) &&
          !(rule.rules ?? []).includes(column)
        )
          unnamedRules.add(`${table}.${column}`);
    }
    expect([...unnamedJson]).toEqual([]);
    expect([...unnamedRules]).toEqual([]);
  });

  it("moves every named date by the days since the template's creation, keeping wall-clock times; keeps the rest", async () => {
    // Both templates were seeded the same day, so copy A moves both by MOVE_DAYS.
    const [bells, basics] = await templateDays();
    expect(daysBetween(bells!.day, basics!.day)).toBe(0);

    const zones = new Map(
      (await rowsOf("care_recipient", [...TEMPLATES, copyA.bells, copyA.basics])).map(
        (r) => [str(r, "group_id"), str(r, "time_zone")] as const,
      ),
    );
    const zoneOf = (row: TemplateRow, group: string) =>
      typeof row.time_zone === "string" ? row.time_zone : zones.get(group)!;
    // What a column holds, each value seen as its wall-clock day `days` later and its time.
    const seen = (
      rows: TemplateRow[],
      group: (r: TemplateRow) => string,
      pick: (r: TemplateRow) => unknown[],
      days: number,
    ) => rows.flatMap((r) => pick(r).map((v) => String(shifted(v, zoneOf(r, group(r)), days)))).sort();

    const groupRows = async (ids: string[]) =>
      (
        await getDb().execute<{ row: TemplateRow }>(sql`
          SELECT to_json(g) AS row FROM care_group g WHERE id IN (${sql.join(ids, sql`, `)})`)
      ).rows.map((r) => r.row);
    const timeOfDay = /^\d{2}:\d{2}(:\d{2})?$/;

    for (const [table, rule] of Object.entries(DATE_RULES)) {
      const isGroup = table === "care_group";
      const template = isGroup ? await groupRows(TEMPLATES) : await rowsOf(table, TEMPLATES);
      const pair = [copyA.bells, copyA.basics];
      // The visitor's own membership is new, not copied.
      const copied = (isGroup ? await groupRows(pair) : await rowsOf(table, pair)).filter(
        (r) => r.user_id !== visitorA,
      );
      const group = (r: TemplateRow) => (isGroup ? str(r, "id") : str(r, "group_id"));
      const compare = (what: string, pick: (r: TemplateRow) => unknown[], days: number) =>
        expect({ table, what, values: seen(copied, group, pick, 0) }).toEqual({
          table,
          what,
          values: seen(template, group, pick, days),
        });
      for (const column of rule.move) compare(column, (r) => [r[column]], MOVE_DAYS);
      for (const column of rule.keep ?? []) compare(column, (r) => [r[column]], 0);
      for (const column of rule.rules ?? [])
        expect({ table, column, rules: copied.map((r) => r[column]).sort() }).toEqual({
          table,
          column,
          rules: template
            .map((r) => (typeof r[column] === "string" ? moveRule(r[column], MOVE_DAYS) : r[column]))
            .sort(),
        });
      for (const [column, patterns] of Object.entries(rule.json ?? {})) {
        const dates = (r: TemplateRow) =>
          jsonStrings(r[column])
            .filter(({ path, value }) => LOOKS_DATED.test(value) && namesDatePath(patterns, path))
            .map(({ value }) => value);
        compare(`${column} (JSON)`, dates, MOVE_DAYS);
        // Times of day inside JSON (a dose's "08:00") stay.
        const times = (r: TemplateRow) =>
          jsonStrings(r[column])
            .map(({ value }) => value)
            .filter((v) => timeOfDay.test(v));
        compare(`${column} (times of day)`, times, 0);
      }
      // Times of day in columns (a pass's "08:00") stay.
      const timeColumns = Object.keys(template[0] ?? {}).filter((c) =>
        template.some((r) => typeof r[c] === "string" && timeOfDay.test(r[c])),
      );
      for (const column of timeColumns) compare(column, (r) => [r[column]], 0);
    }
  });

  /** Rows of the copy `groupId` naming an entry (`entry_id`) it doesn't hold, by table. */
  const strays = async (groupId: string, tx: Tx) => {
    const entries = new Set((await rowsOf("timeline_entry", [groupId], tx)).map((e) => str(e, "id")));
    const tables = [
      ...new Set(
        (await columnTypes(copiedTables)).filter((c) => c.column === "entry_id").map((c) => c.table),
      ),
    ];
    const found: string[] = [];
    for (const table of tables)
      for (const row of await rowsOf(table, [groupId], tx))
        if (row.entry_id && !entries.has(str(row, "entry_id"))) found.push(table);
    return found;
  };

  it("leaves out an entry logged before the template was made that would land after the copy's now", async () => {
    const db = getDb();
    const marker = "Logged before the reset";
    let seen:
      | { res: unknown; ahead: number; planned: number; kept: number; notes: number; strays: string[] }
      | undefined;
    await db
      .transaction(async (tx) => {
        // The template made at 15:00; one of its notes, with members, logged at 14:00 that day; the copy made at 10:00.
        const { zone, day } = (await templateDays()).find((g) => g.id === DEV)!;
        const reset = zonedInstant(day, "15:00", zone).toISOString();
        await tx.execute(sql`UPDATE care_group SET created_at = ${reset} WHERE id = ${DEV}`);
        const withMembers = new Set(
          (await rowsOf("timeline_entry_member", [DEV], tx)).map((m) => str(m, "entry_id")),
        );
        const notes = (await rowsOf("timeline_entry", [DEV], tx)).filter(
          (e) => e.kind === "note" && !e.all_day && !e.series_id,
        );
        const note = notes.find((e) => withMembers.has(str(e, "id"))) ?? notes[0]!;
        const logged = zonedInstant(day, "14:00", zone).toISOString();
        await tx.execute(
          sql`UPDATE timeline_entry SET occurred_at = ${logged}, title = ${marker} WHERE id = ${str(note, "id")}`,
        );
        await tx.execute(sql`
          INSERT INTO note_document (id, group_id, subject, entry_id, created_by, updated_by)
          VALUES (${str(note, "id")}, ${DEV}, 'entry', ${str(note, "id")}, ${SYSTEM_USER.id}, ${SYSTEM_USER.id})
          ON CONFLICT (id) DO NOTHING`);
        const now = zonedInstant(addDays(day, 3), "10:00", zone).getTime();
        const res = await copyFor(tx, { userId: visitorA, now, keys: ok(await copyKeys()) });
        if (isError(res)) {
          seen = { res, ahead: 0, planned: 0, kept: 0, notes: 0, strays: [] };
          return tx.rollback();
        }
        const at = (e: TemplateRow) => new Date(str(e, "occurred_at")).getTime();
        const copied = await rowsOf("timeline_entry", [res.bells], tx);
        const held = new Set(copied.map((e) => str(e, "id")));
        seen = {
          res,
          // Ahead of the copy's now: only what was still to come when the template was made.
          ahead: copied.filter((e) => at(e) > now).length,
          planned: (await rowsOf("timeline_entry", [DEV], tx)).filter((e) => at(e) >= Date.parse(reset))
            .length,
          kept: copied.filter((e) => e.title === marker).length,
          notes: (await rowsOf("note_document", [res.bells], tx)).filter(
            (d) => d.entry_id && !held.has(str(d, "entry_id")),
          ).length,
          strays: await strays(res.bells, tx),
        };
        tx.rollback();
      })
      .catch(() => undefined);
    expect(isError(seen?.res)).toBe(false);
    expect(seen?.ahead).toBe(seen?.planned);
    expect(seen?.kept).toBe(0);
    expect(seen?.notes).toBe(0);
    expect(seen?.strays).toEqual([]);
  });

  it("copies one round a day of a Med time when today's round, logged before the reset, is left out", async () => {
    const db = getDb();
    type Seen = {
      res: unknown;
      found: boolean;
      ahead: number;
      planned: number;
      splitRounds: string[];
      roundsADay: number[];
      merged: string[];
      ids: number;
      unique: number;
      kept: string[];
      strays: string[];
    };
    let seen: Seen | undefined;
    await db
      .transaction(async (tx) => {
        const { zone } = (await templateDays()).find((g) => g.id === DEV)!;
        const dayOf = (e: TemplateRow) => dayInZone(new Date(str(e, "occurred_at")), zone);
        const at = (e: TemplateRow) => new Date(str(e, "occurred_at")).getTime();
        // A Med time with rounds on two days in a row: yesterday's and today's.
        const rounds = new Map<string, TemplateRow[]>();
        for (const e of await rowsOf("timeline_entry", [DEV], tx)) {
          const d = details(e);
          if (e.kind !== "dose" || !d.passId || !d.passLogId || e.deleted_at) continue;
          rounds.set(d.passLogId, [...(rounds.get(d.passLogId) ?? []), e]);
        }
        const byPass = [...rounds.values()].map((doses) => ({
          pass: details(doses[0]!).passId!,
          day: dayOf(doses[0]!),
          doses,
        }));
        const pair = byPass
          .map((today) => ({
            today,
            yesterday: byPass.find((r) => r.pass === today.pass && r.day === addDays(today.day, -1)),
          }))
          .find((p) => p.yesterday);
        if (!pair) {
          seen = { found: false } as Seen;
          return tx.rollback();
        }
        const { today } = pair;
        const first = Math.min(...today.doses.map(at));
        const last = Math.max(...today.doses.map(at));
        // The template made a minute after today's round; the copy, three days on, a minute before its time.
        const reset = new Date(last + 60_000).toISOString();
        await tx.execute(sql`UPDATE care_group SET created_at = ${reset} WHERE id = ${DEV}`);
        const now = new Date(moveInstant(new Date(first).toISOString(), 3, zone)).getTime() - 60_000;
        const res = await copyFor(tx, { userId: visitorA, now, keys: ok(await copyKeys()) });
        if (isError(res)) {
          seen = { res, found: true } as Seen;
          return tx.rollback();
        }
        const copied = await rowsOf("timeline_entry", [res.bells], tx);
        const doses = copied.filter((e) => e.kind === "dose" && details(e).passLogId);
        const daysOfRound = new Map<string, Set<string>>();
        const sizes = new Map<string, number>();
        const largest = Math.max(...[...rounds.values()].map((r) => r.length));
        const roundsOfDay = new Map<string, Set<string>>();
        for (const e of doses) {
          const d = details(e);
          daysOfRound.set(d.passLogId!, (daysOfRound.get(d.passLogId!) ?? new Set()).add(dayOf(e)));
          sizes.set(d.passLogId!, (sizes.get(d.passLogId!) ?? 0) + 1);
          const key = `${d.passId}|${dayOf(e)}`;
          roundsOfDay.set(key, (roundsOfDay.get(key) ?? new Set()).add(d.passLogId!));
        }
        seen = {
          res,
          found: true,
          ahead: copied.filter((e) => at(e) > now).length,
          planned: (await rowsOf("timeline_entry", [DEV], tx)).filter((e) => at(e) >= Date.parse(reset))
            .length,
          splitRounds: [...daysOfRound].filter(([, days]) => days.size > 1).map(([round]) => round),
          roundsADay: [...roundsOfDay.values()].map((r) => r.size).filter((n) => n > 1),
          // Two days' rounds merged into one: more doses than any template round.
          merged: [...sizes].filter(([, n]) => n > largest).map(([round]) => round),
          ids: copied.length,
          unique: new Set(copied.map((e) => str(e, "id"))).size,
          // Doses logged before the reset (today's round) ahead of the copy's now: none.
          kept: doses
            .filter(
              (e) =>
                at(e) > now &&
                new Date(moveInstant(str(e, "occurred_at"), -3, zone)).getTime() < Date.parse(reset),
            )
            .map((e) => str(e, "occurred_at")),
          strays: await strays(res.bells, tx),
        };
        tx.rollback();
      })
      .catch(() => undefined);
    expect(seen?.found).toBe(true);
    expect(isError(seen?.res)).toBe(false);
    expect(seen?.ahead).toBe(seen?.planned);
    expect(seen?.splitRounds).toEqual([]);
    expect(seen?.roundsADay).toEqual([]);
    expect(seen?.merged).toEqual([]);
    expect(seen?.unique).toBe(seen?.ids);
    expect(seen?.kept).toEqual([]);
    expect(seen?.strays).toEqual([]);
  });

  it("keeps the template's members, its owner the owner, and adds the visitor as a caretaker", async () => {
    const members = async (groupId: string) =>
      (await rowsOf("care_group_member", [groupId]))
        .map((m) => `${str(m, "user_id")}:${str(m, "role")}`)
        .sort();
    for (const key of ["bells", "basics"] as const) {
      const template = await members(TEMPLATE_GROUP_IDS[key]);
      expect(template.some((m) => m.endsWith(":owner"))).toBe(true);
      expect(await members(copyA[key])).toEqual([...template, `${visitorA}:caretaker`].sort());
      expect(await members(copyB[key])).toEqual([...template, `${visitorB}:caretaker`].sort());
    }
  });

  it("leaves no row when a write fails midway", async () => {
    const db = getDb();
    const counts = async (tx: Tx) => {
      const out: Record<string, number> = {};
      for (const table of ["care_group", ...copiedTables])
        out[table] = (
          await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM ${sql.identifier(table)}`)
        ).rows[0]!.n;
      return out;
    };
    // A table copied after the timeline whose one row can't be copied (its marker is unique).
    let seen: { res: unknown; before: Record<string, number>; after: Record<string, number> } | undefined;
    await db
      .transaction(async (tx) => {
        await tx.execute(sql`
          CREATE TABLE demo_copy_failing (
            id uuid PRIMARY KEY, group_id uuid NOT NULL, entry_id uuid NOT NULL REFERENCES timeline_entry (id),
            marker text NOT NULL UNIQUE)`);
        const entry = str((await rowsOf("timeline_entry", [DEV], tx))[0]!, "id");
        await tx.execute(
          sql`INSERT INTO demo_copy_failing VALUES (gen_random_uuid(), ${DEV}, ${entry}, 'only one')`,
        );
        const before = await counts(tx);
        const res = await copyFor(
          tx,
          { userId: visitorA, keys: ok(await copyKeys()) },
          { ...DEMO_COPY_REGISTRY, demo_copy_failing: { how: "copy", dates: { move: [] } } },
        );
        seen = { res, before, after: await counts(tx) };
        tx.rollback();
      })
      .catch(() => undefined);
    expect(isError(seen?.res) && seen.res.code).toBe("db:transaction");
    expect(seen?.after).toEqual(seen?.before);
  });
});
