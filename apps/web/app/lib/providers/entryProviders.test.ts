import type { SyncDb } from "../sync/index";

import { DatabaseSync } from "node:sqlite";
import { entryProviderId } from "@caretook/data/schema";
import { wrapPowerSyncWithDrizzle } from "@powersync/drizzle-driver";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { drizzleSchema } from "../sync/schema";
import { groupLinksByEntry, linkTimes, withSummary } from "./entryProviders";
import { chipLabel, withText } from "./entryProvidersText";
import { entryProvidersQuery, linkProvider } from "./providers.sync";

const patel = { id: "p1", name: "Dr. Samuel Patel", deletedAt: null };
const lee = { id: "p2", name: "Dr. Ana Lee", deletedAt: null };
const gone = { id: "p3", name: "Dr. Gone", deletedAt: "2026-11-01T00:00:00.000Z" };
// Deleted since the scrub: no name left.
const scrubbed = { id: "p5", name: "", deletedAt: "2026-11-02T00:00:00.000Z" };

describe("chipLabel", () => {
  it("names a live provider, and a deleted one (scrubbed or not) only as removed", () => {
    expect(chipLabel(patel)).toBe("Dr. Samuel Patel");
    expect(chipLabel(gone)).toBe("Removed provider");
    expect(chipLabel(scrubbed)).toBe("Removed provider");
  });
});

describe("withSummary", () => {
  it("shows up to two names, then counts the rest", () => {
    expect(withSummary([])).toEqual({ names: [], more: 0 });
    expect(withSummary([patel])).toEqual({ names: [patel], more: 0 });
    expect(withSummary([patel, lee])).toEqual({ names: [patel, lee], more: 0 });
    expect(withSummary([patel, lee, gone])).toEqual({ names: [patel, lee], more: 1 });
  });
});

describe("withText", () => {
  it("reads the line as a sentence", () => {
    expect(withText([])).toBe("");
    expect(withText([patel])).toBe("with Dr. Samuel Patel");
    expect(withText([gone, patel])).toBe("with Removed provider, Dr. Samuel Patel");
    expect(withText([scrubbed])).toBe("with Removed provider");
    expect(withText([patel, lee, gone])).toBe("with Dr. Samuel Patel, Dr. Ana Lee and 1 more");
  });
});

describe("groupLinksByEntry", () => {
  it("groups rows by entry in their order, skipping nameless live ones but keeping scrubbed ones", () => {
    const byEntry = groupLinksByEntry(
      [
        { entry_id: "e1", provider_id: "p1", name: "Dr. Samuel Patel", deleted_at: null },
        { entry_id: "e2", provider_id: "p2", name: "Dr. Ana Lee", deleted_at: null },
        { entry_id: "e1", provider_id: "p3", name: "Dr. Gone", deleted_at: "2026-11-01 00:00:00Z" },
        { entry_id: "e1", provider_id: "p4", name: null, deleted_at: null },
        { entry_id: "e2", provider_id: "p5", name: "", deleted_at: "2026-11-02 00:00:00Z" },
      ],
      (v) => `iso:${v}`,
    );
    expect(byEntry.get("e1")).toEqual([
      patel,
      { id: "p3", name: "Dr. Gone", deletedAt: "iso:2026-11-01 00:00:00Z" },
    ]);
    expect(byEntry.get("e2")).toEqual([lee, { ...scrubbed, deletedAt: "iso:2026-11-02 00:00:00Z" }]);
    expect(byEntry.get("e3")).toBeUndefined();
  });
});

describe("linkTimes", () => {
  const AT = "2026-11-01T16:00:00.000000Z";

  it("times links written together a millisecond apart, after the entry's latest link", () => {
    expect(linkTimes(AT, 3)).toEqual([AT, "2026-11-01T16:00:00.001000Z", "2026-11-01T16:00:00.002000Z"]);
    // The server's copy, at microseconds, and a clock behind it.
    expect(linkTimes(AT, 2, "2026-11-01T16:00:00.004500Z")).toEqual([
      "2026-11-01T16:00:00.005000Z",
      "2026-11-01T16:00:00.006000Z",
    ]);
    expect(linkTimes(AT, 1, "2026-11-01 15:59:59.999999Z")).toEqual([AT]);
  });
});

/** A device's copy: one group the user writes in, an event and three providers. */
const device = () => {
  const sqlite = new DatabaseSync(":memory:");
  const put = (table: string, row: Record<string, string | null>) => {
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
    drizzleSchema.providerPlaces,
    drizzleSchema.timelineEntryProviders,
  ]) {
    const { name, columns } = getTableConfig(table);
    sqlite.exec(`CREATE TABLE ${name} (${columns.map((c) => c.name).join(", ")})`);
  }
  put("care_group", { id: "g1", name: "Example family" });
  put("care_group_member", { id: "gm1", group_id: "g1", user_id: "u1", role: "owner" });
  put("care_recipient", { id: "r1", group_id: "g1", name: "Example person" });
  put("timeline_entry", { id: "e1", group_id: "g1", recipient_id: "r1", kind: "event", deleted_at: null });
  for (const [id, name] of [
    ["p1", "Dr. Samuel Patel"],
    ["p2", "Dr. Ana Lee"],
    ["p3", "Dr. Elena Alvarez"],
  ] as const)
    put("provider", { id, group_id: "g1", type: "clinician", name, deleted_at: null });

  type Value = string | number | null;
  const context = {
    getAll: (sql: string, params: Value[] = []) => Promise.resolve(sqlite.prepare(sql).all(...params)),
    execute: (sql: string, params: Value[] = []) => Promise.resolve(sqlite.prepare(sql).run(...params)),
  };
  const powersync = {
    ...context,
    writeLock: (run: (c: typeof context) => unknown) => run(context),
    writeTransaction: (run: (c: typeof context) => unknown) => run(context),
  } as unknown as SyncDb["powersync"];
  return { userId: "u1", powersync, drizzle: wrapPowerSyncWithDrizzle(powersync, { schema: drizzleSchema }) };
};

describe("an event's providers, linked in the same millisecond", () => {
  afterEach(() => vi.useRealTimers());

  it("read back in the order they were linked, not their links' ids", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-01T16:00:00.000Z"));
    const db = device();
    // Linked in the reverse of their link ids' order, which a tie on created_at would fall to.
    const order = ["p1", "p2", "p3"].sort((a, b) =>
      entryProviderId("e1", b).localeCompare(entryProviderId("e1", a)),
    );
    for (const id of order) expect(await linkProvider(db, "e1", id)).toEqual({ ok: true });
    const linked = await db.powersync.getAll<{ id: string }>(
      entryProvidersQuery("e1").sql,
      entryProvidersQuery("e1").params,
    );
    expect(linked.map((p) => p.id)).toEqual(order);
  });
});
