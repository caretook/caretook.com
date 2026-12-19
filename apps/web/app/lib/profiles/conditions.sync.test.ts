import type { SyncDb } from "../sync/index";

import { DatabaseSync } from "node:sqlite";
import { conditionChangeId } from "@caretook/data/schema";
import { wrapPowerSyncWithDrizzle } from "@powersync/drizzle-driver";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { drizzleSchema } from "../sync/schema";
import {
  addCondition,
  addedEntryRow,
  reactivateCondition,
  removeCondition,
  restoreCondition,
  updateCondition,
} from "./conditions.sync";

const CONDITION = {
  id: "5a1c7e2b-3d4f-4a6b-8c9d-0e1f2a3b4c5d",
  groupId: "g1",
  recipientId: "r1",
};
// A device's save at 21:30 on 7 December in Los Angeles (the 8th in UTC), as its SQLite text.
const NOW = "2026-12-08T05:30:00.000000Z";
const LA = "America/Los_Angeles";

const added = (since: { sinceYear: number | null; sinceMonth: number | null }) =>
  addedEntryRow("u1", CONDITION, { name: "Asthma", status: "active", note: null, ...since }, NOW, LA);

describe("addedEntryRow", () => {
  it("dates a new condition's entry the first of its since month, or 1 January for a year, at midnight in the zone", () => {
    expect(added({ sinceYear: 2024, sinceMonth: 3 })?.occurredAt).toBe("2024-03-01T08:00:00.000000Z");
    expect(added({ sinceYear: 2024, sinceMonth: null })?.occurredAt).toBe("2024-01-01T08:00:00.000000Z");
  });

  it("keeps the save's time with no since, or a since after the save, and the id from the save", () => {
    for (const since of [
      { sinceYear: null, sinceMonth: null },
      { sinceYear: 2027, sinceMonth: null },
    ]) {
      const entry = added(since);
      expect(entry).toMatchObject({
        occurredAt: NOW,
        createdAt: NOW,
        id: conditionChangeId(CONDITION.id, NOW),
      });
    }
    expect(added({ sinceYear: 2024, sinceMonth: 3 })?.id).toBe(conditionChangeId(CONDITION.id, NOW));
  });
});

/** A device's copy: one group the user writes in, and a condition diagnosed and managed by a provider that is now a lab. */
const device = () => {
  const sqlite = new DatabaseSync(":memory:");
  const writes: string[] = [];
  const put = (table: string, row: Record<string, string | number | null>) => {
    const keys = Object.keys(row);
    sqlite
      .prepare(`INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`)
      .run(...Object.values(row));
  };
  for (const table of [
    drizzleSchema.careGroups,
    drizzleSchema.careGroupMembers,
    drizzleSchema.careRecipients,
    drizzleSchema.careRecipientHomes,
    drizzleSchema.timelineEntries,
    drizzleSchema.providers,
    drizzleSchema.recipientConditions,
    drizzleSchema.conditionManagers,
  ]) {
    const { name, columns } = getTableConfig(table);
    // `_metadata` is PowerSync's own column, which an Undo writes.
    sqlite.exec(`CREATE TABLE ${name} (${columns.map((c) => c.name).join(", ")}, _metadata)`);
  }
  put("care_group", { id: "g1", name: "Example family" });
  put("care_group_member", { id: "gm1", group_id: "g1", user_id: "u1", role: "owner" });
  put("care_recipient", { id: "r1", group_id: "g1", name: "Example person", time_zone: LA });
  put("provider", { id: LAB, group_id: "g1", type: "lab", name: "Example Lab" });
  put("provider", { id: WAS_CLINIC, group_id: "g1", type: "lab", name: "Example Clinic" });
  put("recipient_condition", {
    id: CONDITION.id,
    group_id: "g1",
    recipient_id: "r1",
    name: "Asthma",
    status: "active",
    diagnosed_by_id: WAS_CLINIC,
  });
  put("recipient_condition", {
    id: PAST,
    group_id: "g1",
    recipient_id: "r1",
    name: "Pneumonia",
    status: "resolved",
    since_year: 2019,
    end_year: 2023,
    end_month: 6,
  });
  put("condition_manager", {
    id: "cm1",
    group_id: "g1",
    condition_id: CONDITION.id,
    provider_id: WAS_CLINIC,
  });

  type Value = string | number | null;
  const context = {
    getAll: (sql: string, params: Value[] = []) => Promise.resolve(sqlite.prepare(sql).all(...params)),
    execute: (sql: string, params: Value[] = []) => {
      writes.push(sql);
      return Promise.resolve(sqlite.prepare(sql).run(...params));
    },
  };
  const powersync = {
    ...context,
    writeLock: (run: (c: typeof context) => unknown) => run(context),
    writeTransaction: (run: (c: typeof context) => unknown) => run(context),
  } as unknown as SyncDb["powersync"];
  const db: SyncDb = {
    userId: "u1",
    powersync,
    drizzle: wrapPowerSyncWithDrizzle(powersync, { schema: drizzleSchema }),
  };
  /** The past condition's status and end, as stored. */
  const past = () => ({
    ...sqlite.prepare("SELECT status, end_year, end_month FROM recipient_condition WHERE id = ?").get(PAST),
  });
  return { db, writes, past };
};
const PAST = "3f8e2d1c-6b5a-4e9f-a7d6-2c3b4a5f6e7d";
const LAB = "0b9d3c1e-5f2a-4c7d-9e8b-1a2b3c4d5e6f";
const WAS_CLINIC = "7c6b5a49-3e2d-4f1c-8b0a-9d8e7f6a5b4c";

describe("a lab on a condition", () => {
  it("is refused when newly chosen, with nothing written; one already there stays", async () => {
    const { db, writes } = device();
    const refusedOn = (path: string) => ({ ok: false, issues: [{ path }] });
    const condition = { name: "Gout", status: "active" as const };
    expect(await addCondition(db, "g1", { ...condition, diagnosedById: LAB })).toMatchObject(
      refusedOn("diagnosedById"),
    );
    expect(await addCondition(db, "g1", condition, { managerIds: [LAB] })).toMatchObject(
      refusedOn("managedBy"),
    );
    expect(await updateCondition(db, CONDITION.id, { diagnosedById: LAB })).toMatchObject(
      refusedOn("diagnosedById"),
    );
    expect(await updateCondition(db, CONDITION.id, {}, { managerIds: [WAS_CLINIC, LAB] })).toMatchObject(
      refusedOn("managedBy"),
    );
    expect(writes).toEqual([]);

    expect(
      await updateCondition(
        db,
        CONDITION.id,
        { note: "Worse in spring", diagnosedById: WAS_CLINIC },
        { managerIds: [WAS_CLINIC] },
      ),
    ).toEqual({ ok: true, id: CONDITION.id });
  });
});

describe("a past condition's end", () => {
  const ENDED = { status: "resolved", end_year: 2023, end_month: 6 };

  it("stays through a save that changes nothing, which writes nothing, and goes when it's made active", async () => {
    const { db, writes, past } = device();
    const same = { name: "Pneumonia", sinceYear: 2019, sinceMonth: null, note: null };
    expect(await updateCondition(db, PAST, same)).toEqual({ ok: true, id: PAST });
    expect(await updateCondition(db, PAST, { ...same, endYear: 2023, endMonth: 6 })).toMatchObject({
      ok: true,
    });
    expect(writes).toEqual([]);
    expect(past()).toEqual(ENDED);

    expect(await reactivateCondition(db, PAST)).toEqual({ ok: true, id: PAST });
    expect(past()).toEqual({ status: "active", end_year: null, end_month: null });
  });

  it("goes with a delete and comes back with its Undo", async () => {
    const { db, past } = device();
    const removal = await removeCondition(db, PAST);
    expect(past()).toEqual({ status: "resolved", end_year: null, end_month: null });
    if (!removal.ok || !removal.kept) throw new Error("nothing kept");
    expect(await restoreCondition(db, removal.kept)).toEqual({ ok: true });
    expect(past()).toEqual(ENDED);
  });
});
