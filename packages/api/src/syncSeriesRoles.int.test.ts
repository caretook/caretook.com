import type { EntryRole } from "@caretook/data/domain";

import {
  appointmentSeriesService,
  providerService,
  seriesRoleId,
  timelineEntryService,
} from "@caretook/data";
import {
  ENTRY_MEMBER_CLAIM_METADATA,
  ENTRY_MEMBER_FILL_METADATA,
  SERIES_SENT_METADATA,
  seriesVisitId,
} from "@caretook/data/domain";
import { entryContactId, entryMemberId, entryNeedId, seriesContactRoleId } from "@caretook/data/schema";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "../../data/src/db/client";
import { SYNC_CONFIG_PATH } from "../../data/src/db/roles/applyRoles";
import { parseYaml } from "../../data/src/db/roles/syncConfig";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, deleteOp, outcomes, patchOp, putOp, sqliteTime, upload } from "./testing";

// sync.upload for a repeating event's roles on every visit
// (appointment_series_role): a writer marks a need, a member takes it as
// their own, a second taker is refused, and a row naming someone else lands
// only from a writer: plain, as them putting that member on, or as a copy
// from the series it was split from. Every name is made up.

const TABLE = "appointment_series_role";
const UNAUTHORIZED = "permissions:unauthorized";
const NOT_COPIED = "seriesRoleService:notCopied";

const setup = async () => {
  const world = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_viewer"],
    names: { viewer: "Judy", caretaker: "Rosa" },
  });
  const { u, groupId } = world;
  const series = async () =>
    ok(
      await appointmentSeriesService.create(u.caretaker.ctx, {
        groupId,
        kind: "event",
        rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TU",
        startsOn: "2026-11-17",
        startTime: "09:00",
        timeZone: "America/Los_Angeles",
        title: "Dialysis",
        durationMinutes: 240,
        toppedUpThrough: "2027-02-16",
      }),
    );
  const audit = () => ({ created_at: sqliteTime(), updated_at: sqliteTime() });
  /** A series role's row as a device writes it: the need, or `userId`'s standing claim. */
  const row = (
    seriesId: string,
    userId: string | null = null,
    { role = "driver", from = null, write }: { role?: EntryRole; from?: string | null; write?: number } = {},
  ) =>
    putOp(
      TABLE,
      seriesRoleId(seriesId, role, userId),
      { group_id: groupId, series_id: seriesId, role, user_id: userId, from_series_id: from, ...audit() },
      write,
    );
  /** A split's new series as a device uploads it, from 2026-12-01, in `write` (none: op by op). */
  const splitSeries = (id: string, write?: number) =>
    putOp(
      "appointment_series",
      id,
      {
        group_id: groupId,
        recipient_id: world.recipient.id,
        kind: "event",
        rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TU",
        starts_on: "2026-12-01",
        start_time: "09:00",
        all_day: 0,
        time_zone: "America/Los_Angeles",
        title: "Dialysis",
        duration_minutes: 240,
        place: null,
        provider_ids: "[]",
        topped_up_through: "2027-02-16",
        deleted_at: null,
        ...audit(),
      },
      write,
    );
  const api = {
    admin: clientFor(u.admin.ctx.authUser),
    caretaker: clientFor(u.caretaker.ctx.authUser),
    viewer: clientFor(u.viewer.ctx.authUser),
    easy_viewer: clientFor(u.easy_viewer.ctx.authUser),
  };
  return { ...world, series, row, splitSeries, api };
};

let w: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  w = await setup();
});

type Stream = { with: Record<string, string>; queries: string[] };

/**
 * The `appointment_series_role` rows the `care_groups` stream gives `userId`:
 * its query from the real sync-config.yaml, run on the test database with the
 * member as `auth.user_id()` (a fixture's UUID, so safe to inline).
 */
const streamed = async (userId: string, seriesId: string) => {
  if (!/^[0-9a-f-]{36}$/.test(userId)) throw new Error("not a UUID");
  const root = parseYaml(readFileSync(SYNC_CONFIG_PATH, "utf8")) as { streams: Record<string, Stream> };
  const stream = root.streams.care_groups!;
  const query = stream.queries.find((q) => /\bFROM appointment_series_role\b/.test(q));
  if (!query) throw new Error("no appointment_series_role query in the care_groups stream");
  const myGroups = stream.with.my_groups!.replace("auth.user_id()", `'${userId}'`);
  const run = query.replace(/\bmy_groups\b/, `(${myGroups})`);
  if (run.includes("auth.")) throw new Error("unexpected auth parameter in the query");
  const rows = (await getDb().$client.query<Record<string, unknown>>(run)).rows;
  return rows
    .filter((r) => r.series_id === seriesId)
    .map((r) => ({
      role: r.role,
      user_id: r.user_id,
      from_series_id: r.from_series_id,
      ...(r.contact_id ? { contact_id: r.contact_id } : {}),
    }))
    .sort((a, b) => String(a.user_id).localeCompare(String(b.user_id)));
};

describe("sync.upload: appointment_series_role", () => {
  it("lands a writer's need and a member's own take, streams both to another member, and removes each by its row", async () => {
    const { u, row, api } = w;
    const { id } = await w.series();
    expect(await outcomes(api.caretaker, [row(id), row(id)])).toEqual(["applied", "applied"]);
    expect(await outcomes(api.viewer, [row(id, u.viewer.user.id)])).toEqual(["applied"]);
    expect(await streamed(u.easy_viewer.user.id, id)).toEqual([
      { role: "driver", user_id: u.viewer.user.id, from_series_id: null },
      { role: "driver", user_id: null, from_series_id: null },
    ]);

    // Rows are never changed; a DELETE ends the take, then unmarks the need.
    const take = row(id, u.viewer.user.id);
    expect(await outcomes(api.viewer, [patchOp(TABLE, take.id, { role: "going" })])).toEqual([
      "sync:readOnlyTable",
    ]);
    expect(await outcomes(api.viewer, [deleteOp(TABLE, take.id), deleteOp(TABLE, take.id)])).toEqual([
      "applied",
      "applied",
    ]);
    expect(await streamed(u.easy_viewer.user.id, id)).toEqual([
      { role: "driver", user_id: null, from_series_id: null },
    ]);
    expect(await outcomes(api.caretaker, [deleteOp(TABLE, row(id).id)])).toEqual(["applied"]);
    expect(await streamed(u.easy_viewer.user.id, id)).toEqual([]);
  });

  it("refuses the second device's take of a role someone already takes, naming them", async () => {
    const { u, row, api } = w;
    const { id } = await w.series();
    expect(await outcomes(api.caretaker, [row(id)])).toEqual(["applied"]);
    expect(await outcomes(api.viewer, [row(id, u.viewer.user.id)])).toEqual(["applied"]);
    const [second] = await upload(api.admin, [row(id, u.admin.user.id)]);
    expect(second).toMatchObject({
      status: "rejected",
      code: "seriesRoleService:taken",
      issues: [{ path: "holder", message: "Judy" }],
    });
    expect((await streamed(u.viewer.user.id, id)).map((r) => r.user_id)).toEqual([u.viewer.user.id, null]);
  });

  it("lands a writer's put of another member, streams it to them, and lets them stop it; refuses anyone else's", async () => {
    const { u, row, api } = w;
    const judy = u.viewer.user.id;
    const { id } = await w.series();
    // As the device sends it: the need, then the standing claim.
    expect(await outcomes(api.caretaker, [row(id), row(id, judy)])).toEqual(["applied", "applied"]);
    expect((await streamed(judy, id)).filter((r) => r.user_id)).toEqual([
      { role: "driver", user_id: judy, from_series_id: null },
    ]);
    expect(await outcomes(api.viewer, [deleteOp(TABLE, row(id, judy).id)])).toEqual(["applied"]);
    expect((await streamed(judy, id)).filter((r) => r.user_id)).toEqual([]);

    expect(await outcomes(api.viewer, [row(id, u.caretaker.user.id)])).toEqual([UNAUTHORIZED]);
    expect(await outcomes(api.easy_viewer, [row(id, judy)])).toEqual([UNAUTHORIZED]);
    expect(await outcomes(api.admin, [row(id, randomUUID())])).toEqual(["seriesRoleService:notMember"]);
  });

  it("lands a device's whole put of a member on every visit, in its order, and their own stop of it all", async () => {
    const { u, groupId, recipient, row, api } = w;
    const judy = u.viewer.user.id;
    const { id } = await w.series();
    const visits = ["2099-11-17", "2099-11-24"].map((day) => ({ day, entry: seriesVisitId(id, day) }));
    for (const { day, entry } of visits)
      ok(
        await timelineEntryService.upsert(u.caretaker.ctx, {
          id: entry,
          groupId,
          recipientId: recipient.id,
          kind: "event",
          title: "Dialysis",
          occurredAt: `${day}T17:00:00.000Z`,
          timeZone: "America/Los_Angeles",
          seriesId: id,
          seriesDay: day,
        }),
      );
    const on = (entry: string, table: string, rowId: string, more: Record<string, unknown>) =>
      putOp(table, rowId, {
        group_id: groupId,
        entry_id: entry,
        role: "driver",
        created_at: sqliteTime(),
        updated_at: sqliteTime(),
        ...more,
      });
    const members = visits.map(({ entry }) =>
      on(entry, "timeline_entry_member", entryMemberId(entry, "driver", judy), {
        user_id: judy,
        name: null,
        claimed: 1,
      }),
    );
    const ops = [
      row(id),
      ...visits.map(({ entry }) => on(entry, "timeline_entry_need", entryNeedId(entry, "driver"), {})),
      row(id, judy),
      ...members,
    ];
    expect(await outcomes(api.caretaker, ops)).toEqual(ops.map(() => "applied"));

    // Judy isn't a writer: the rows must be hers to give back.
    const stop = [row(id, judy), ...members].map((op) => deleteOp(op.table, op.id));
    expect(await outcomes(api.viewer, stop)).toEqual(stop.map(() => "applied"));
    const left = await getDb().$client.query(
      "SELECT id FROM timeline_entry_member WHERE entry_id = ANY($1)",
      [visits.map(({ entry }) => entry)],
    );
    expect(left.rows).toEqual([]);
  });

  it("leaves a visit someone took meanwhile to them, and puts the member on the others, in one write", async () => {
    const { u, groupId, recipient, row, api } = w;
    const judy = u.viewer.user.id;
    const taker = u.easy_viewer.user.id;
    const { id } = await w.series();
    const visits = ["2099-12-01", "2099-12-08", "2099-12-15"].map((day) => ({
      day,
      entry: seriesVisitId(id, day),
    }));
    for (const { day, entry } of visits)
      ok(
        await timelineEntryService.upsert(u.caretaker.ctx, {
          id: entry,
          groupId,
          recipientId: recipient.id,
          kind: "event",
          title: "Dialysis",
          occurredAt: `${day}T17:00:00.000Z`,
          timeZone: "America/Los_Angeles",
          seriesId: id,
          seriesDay: day,
        }),
      );
    const audit = { created_at: sqliteTime(), updated_at: sqliteTime() };
    const place = (entry: string) => ({ group_id: groupId, entry_id: entry, role: "driver", ...audit });
    const drives = (entry: string, userId: string, metadata: string, write?: number) => ({
      ...putOp(
        "timeline_entry_member",
        entryMemberId(entry, "driver", userId),
        { ...place(entry), user_id: userId, name: null, claimed: 1 },
        write,
      ),
      metadata,
    });
    const needs = visits.map(({ entry }) =>
      putOp("timeline_entry_need", entryNeedId(entry, "driver"), place(entry)),
    );
    expect(await outcomes(api.caretaker, [row(id), ...needs])).toEqual(Array(4).fill("applied"));
    const taken = visits[1]!.entry;
    expect(await outcomes(api.easy_viewer, [drives(taken, taker, ENTRY_MEMBER_CLAIM_METADATA)])).toEqual([
      "applied",
    ]);

    const fills = visits.map(({ entry }) => drives(entry, judy, ENTRY_MEMBER_FILL_METADATA, 4));
    expect(await outcomes(api.caretaker, [row(id, judy, { write: 4 }), ...fills])).toEqual(
      Array(4).fill("applied"),
    );
    const { rows } = await getDb().$client.query<{ entry_id: string; user_id: string }>(
      "SELECT entry_id, user_id FROM timeline_entry_member WHERE entry_id = ANY($1)",
      [visits.map(({ entry }) => entry)],
    );
    expect(rows).toHaveLength(3);
    expect(Object.fromEntries(rows.map((r) => [r.entry_id, r.user_id]))).toEqual(
      Object.fromEntries(visits.map(({ entry }) => [entry, entry === taken ? taker : judy])),
    );
  });

  it("lands a row copied from another series only as a writer's copy in the split that made the series", async () => {
    const { u, row, splitSeries, api } = w;
    const judy = u.viewer.user.id;
    const old = await w.series();
    const other = await w.series();
    expect(await outcomes(api.caretaker, [row(old.id), row(other.id)])).toEqual(["applied", "applied"]);
    expect(await outcomes(api.viewer, [row(old.id, judy)])).toEqual(["applied"]);

    /** A split's write: its new series, the needs, then `copy`; the copy's outcome. */
    const split = async (id: string, copy: ReturnType<typeof row>, write: number) =>
      (
        await outcomes(api.caretaker, [
          splitSeries(id, write),
          row(id, null, { write }),
          row(id, null, { role: "going", write }),
          { ...copy, write },
        ])
      ).at(-1);
    const to = randomUUID();
    // A copy from where they don't take it is refused.
    expect(await split(to, row(to, judy, { from: other.id }), 1)).toBe(NOT_COPIED);
    expect(await split(to, row(to, judy, { role: "going", from: old.id }), 2)).toBe(NOT_COPIED);
    expect(await split(to, row(to, judy, { from: old.id }), 3)).toBe("applied");
    expect((await streamed(u.easy_viewer.user.id, to)).filter((r) => r.user_id)).toEqual([
      { role: "driver", user_id: judy, from_series_id: old.id },
    ]);

    // A split over the write limit goes op by op, without `write`: the copy follows its series in the upload.
    const big = randomUUID();
    expect(
      await outcomes(api.caretaker, [splitSeries(big), row(big), row(big, judy, { from: old.id })]),
    ).toEqual(["applied", "applied", "applied"]);

    // Outside the write or upload that made the series, nobody's copy lands; a non-writer marks no need.
    const made = await w.series();
    expect(await outcomes(api.caretaker, [row(made.id), row(made.id, judy, { from: old.id })])).toEqual([
      "applied",
      NOT_COPIED,
    ]);
    expect(await outcomes(api.easy_viewer, [row(made.id, judy, { from: old.id })])).toEqual([NOT_COPIED]);
    expect(await outcomes(api.viewer, [row(made.id, null, { role: "with" })])).toEqual([UNAUTHORIZED]);
    expect((await streamed(judy, made.id)).filter((r) => r.user_id)).toEqual([]);
  });

  it("lands a split's copy whose series went in an earlier request of the same drain, flagged by the device", async () => {
    const { u, row, splitSeries, api } = w;
    const judy = u.viewer.user.id;
    const old = await w.series();
    expect(await outcomes(api.caretaker, [row(old.id)])).toEqual(["applied"]);
    expect(await outcomes(api.viewer, [row(old.id, judy)])).toEqual(["applied"]);
    const sent = (op: ReturnType<typeof row>) => ({ ...op, metadata: SERIES_SENT_METADATA });

    // The series and its need in one request; the copy, op by op, in the next.
    const to = randomUUID();
    expect(await outcomes(api.caretaker, [splitSeries(to), row(to)])).toEqual(["applied", "applied"]);
    expect(await outcomes(api.caretaker, [row(to, judy, { from: old.id })])).toEqual([NOT_COPIED]);
    expect(await outcomes(api.caretaker, [sent(row(to, judy, { from: old.id }))])).toEqual(["applied"]);
    expect((await streamed(judy, to)).filter((r) => r.user_id)).toEqual([
      { role: "driver", user_id: judy, from_series_id: old.id },
    ]);

    // The flag names no series of the uploader's own making: another writer's split stays refused.
    const theirs = randomUUID();
    expect(await outcomes(api.admin, [splitSeries(theirs), row(theirs)])).toEqual(["applied", "applied"]);
    expect(await outcomes(api.caretaker, [sent(row(theirs, judy, { from: old.id }))])).toEqual([NOT_COPIED]);
  });

  describe("a saved person without an account", () => {
    const DAYS = ["2099-11-17", "2099-11-24", "2099-12-01"];
    const world = async () => {
      const { u, groupId, recipient, row, api } = w;
      const { id } = await w.series();
      const dee = ok(
        await providerService.create(u.caretaker.ctx, { groupId, name: "Dee Marsh", type: "neighbor" }),
      )!.id;
      /** Dee's row on every visit of `seriesId`. */
      const every = (seriesId: string, more: Record<string, unknown> = {}, contactId = dee) => {
        const need = row(seriesId);
        return putOp(TABLE, seriesContactRoleId(seriesId, "driver", contactId), {
          ...need.data,
          contact_id: contactId,
          ...more,
        });
      };
      /** A visit topped up on `day`: who has Driver on it. */
      const visit = async (seriesId: string, day: string) => {
        const entry = seriesVisitId(seriesId, day);
        ok(
          await timelineEntryService.upsert(u.caretaker.ctx, {
            id: entry,
            groupId,
            recipientId: recipient.id,
            kind: "event",
            title: "Dialysis",
            occurredAt: `${day}T17:00:00.000Z`,
            timeZone: "America/Los_Angeles",
            seriesId,
            seriesDay: day,
          }),
        );
        const { rows } = await getDb().$client.query<Record<string, unknown>>(
          "SELECT id, user_id, contact_id, claimed FROM timeline_entry_member WHERE entry_id = $1",
          [entry],
        );
        return { entry, rows };
      };
      return { id, dee, every, visit, api, row, u };
    };

    it("is on each visit topped up from then on, beside the need, until deleted; only a writer puts or stops them", async () => {
      const { id, dee, every, visit, api, row, u } = await world();
      expect(await outcomes(api.caretaker, [row(id)])).toEqual(["applied"]);
      expect(await outcomes(api.viewer, [every(id)])).toEqual([UNAUTHORIZED]);
      expect(await outcomes(api.caretaker, [every(id), every(id)])).toEqual(["applied", "applied"]);
      expect((await streamed(u.viewer.user.id, id)).map((r) => r.contact_id ?? null).sort()).toEqual([
        dee,
        null,
      ]);

      const first = await visit(id, DAYS[0]!);
      expect(first.rows).toEqual([
        { id: entryContactId(first.entry, "driver", dee), user_id: null, contact_id: dee, claimed: false },
      ]);
      // Someone else asks for the role: told who has it.
      const [second] = await upload(api.viewer, [row(id, u.viewer.user.id)]);
      expect(second).toMatchObject({
        code: "seriesRoleService:taken",
        issues: [{ path: "holder", message: "Dee Marsh" }],
      });
      expect(await outcomes(api.viewer, [deleteOp(TABLE, every(id).id)])).toEqual([UNAUTHORIZED]);

      ok(await providerService.remove(u.caretaker.ctx, dee));
      expect((await visit(id, DAYS[1]!)).rows).toEqual([]);
      // Deleted, they hold nothing: the role is free again.
      expect(await outcomes(api.viewer, [row(id, u.viewer.user.id)])).toEqual(["applied"]);
      expect((await visit(id, DAYS[2]!)).rows).toMatchObject([{ user_id: u.viewer.user.id }]);
    });

    it("refuses a place, someone deleted, another group's and a row naming two; a writer's stop ends it", async () => {
      const { id, every, api, row, u } = await world();
      const { groupId } = w;
      const make = async (name: string, type: "neighbor" | "practice") =>
        ok(await providerService.create(u.caretaker.ctx, { groupId, name, type }))!.id;
      const gone = await make("Lou Marsh", "neighbor");
      ok(await providerService.remove(u.caretaker.ctx, gone));
      const elsewhere = await createWorld();
      const theirs = ok(
        await providerService.create(elsewhere.u.owner.ctx, {
          groupId: elsewhere.groupId,
          name: "Kit Lowe",
          type: "neighbor",
        }),
      )!.id;
      const clinic = await make("Marsh Street Clinic", "practice");
      expect(await outcomes(api.caretaker, [row(id)])).toEqual(["applied"]);
      expect(
        await outcomes(api.caretaker, [
          ...[clinic, gone, theirs].map((contactId) => every(id, {}, contactId)),
          every(id, { user_id: u.viewer.user.id }),
        ]),
      ).toEqual([...Array<string>(3).fill("seriesRoleService:notMember"), "seriesRoleService:invalid"]);
      expect(await outcomes(api.caretaker, [every(id), deleteOp(TABLE, every(id).id)])).toEqual([
        "applied",
        "applied",
      ]);
      expect((await streamed(u.viewer.user.id, id)).map((r) => r.contact_id ?? null)).toEqual([null]);
    });

    it("goes along with a split, but not once deleted", async () => {
      const { id, dee, every, visit, api, row, u } = await world();
      expect(await outcomes(api.caretaker, [row(id), every(id)])).toEqual(["applied", "applied"]);
      const split = async (write: number) => {
        const to = randomUUID();
        const copy = every(to, { from_series_id: id });
        const ops = [w.splitSeries(to, write), row(to, null, { write }), { ...copy, write }];
        expect(await outcomes(api.caretaker, ops)).toEqual(Array(3).fill("applied"));
        return to;
      };
      expect((await visit(await split(1), DAYS[0]!)).rows).toMatchObject([{ contact_id: dee }]);
      ok(await providerService.remove(u.caretaker.ctx, dee));
      const after = await split(2);
      expect((await streamed(u.viewer.user.id, after)).map((r) => r.contact_id ?? null)).toEqual([null]);
      // Nor onto a series no split made.
      const other = await w.series();
      expect(await outcomes(api.caretaker, [row(other.id), every(other.id, { from_series_id: id })])).toEqual(
        ["applied", NOT_COPIED],
      );
    });
  });
});
