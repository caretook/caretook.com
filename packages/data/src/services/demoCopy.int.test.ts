import type { Tx } from "../db";
import type { TemplateRow } from "./demoCopyRegistry";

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
  timelineEntryNeedSchema,
  timelineEntrySchema,
} from "../db/schema";
import { seed } from "../db/seeds";
import { DEV_RECIPIENT_ID } from "../db/seeds/careGroups";
import { seriesVisitId } from "../domain/appointments";
import { nextTodoId } from "../domain/appointments/todoRepeat";
import { customRole } from "../domain/timeline";
import { isError } from "../errors";
import { DEMO_COPY_REGISTRY } from "./demoCopyRegistry";
import { copyFor, TEMPLATE_GROUP_IDS } from "./demoCopyService";

// The demo copier on the seeded database: two copies for two people,
// compared with the template groups table by table.

const TEMPLATES = Object.values(TEMPLATE_GROUP_IDS);
const DEV = TEMPLATE_GROUP_IDS.bells;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

const copiedTables = Object.entries(DEMO_COPY_REGISTRY)
  .filter(([, rule]) => rule.how !== "skip")
  .map(([table]) => table);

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
    name: "entry todo",
    table: "timeline_entry_todo",
    holds: (r) => r.id === entryTodoId(str(r, "entry_id"), str(r, "todo_id")),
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
      return !!d.passLogId && d.passLogId === passRoundId(`pass:${d.passId}`, utcDay(str(r, "occurred_at")));
    },
  },
];

// Derived rows the seed doesn't make, added to the bells template for this file and removed after.
const EXTRA_DAY = "2026-12-10";
const EXTRA_AT = `${EXTRA_DAY}T16:00:00.000Z`;
let extras: { entries: string[]; roles: string[]; needs: string[]; seriesRoles: string[] } = {
  entries: [],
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
  const seriesRoleRow = seriesRoleId(seriesId, role, null);
  await db
    .insert(appointmentSeriesRoleSchema)
    .values({ id: seriesRoleRow, groupId: DEV, seriesId, role, userId: null, ...audits });
  extras = {
    entries: entries.map((e) => e.id),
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
  await db.delete(timelineEntryNeedSchema).where(inArray(timelineEntryNeedSchema.id, extras.needs));
  await db.delete(groupRoleSchema).where(inArray(groupRoleSchema.id, extras.roles));
  await db.delete(timelineEntrySchema).where(inArray(timelineEntrySchema.id, extras.entries));
};

const copy = async (userId: string) => ok(await withTransaction((tx) => copyFor(tx, { userId })));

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
  copyA = await copy(visitorA);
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
        const res = await copyFor(tx, { userId: visitorA });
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
      const named = (await rowsOf(table, [copyA.bells, copyA.basics])).flatMap((row) =>
        (JSON.stringify(row).match(UUID) ?? []).map((id) => id.toLowerCase()),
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
          { userId: visitorA },
          { ...DEMO_COPY_REGISTRY, demo_copy_failing: { how: "copy" } },
        );
        seen = { res, before, after: await counts(tx) };
        tx.rollback();
      })
      .catch(() => undefined);
    expect(isError(seen?.res) && seen.res.code).toBe("db:transaction");
    expect(seen?.after).toEqual(seen?.before);
  });
});
