import type { EntryMemberRole } from "@caretook/data/schema";
import type { CrudOp } from "./sync";

import {
  careGroupMemberService,
  entryMemberId,
  entryMemberService,
  entryNeedId,
  getDb,
  timelineEntryService,
} from "@caretook/data";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ENTRY_MEMBER_CLAIM_METADATA,
  ENTRY_MEMBER_COPY_METADATA,
  ENTRY_MEMBER_FILL_METADATA,
} from "@caretook/data/domain";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, deleteOp, outcomes, patchOp, putOp, sqliteTime, upload } from "./testing";

// sync.upload for the roles an event needs (timeline_entry_need) and taking
// one (a timeline_entry_member PUT flagged as a claim): a writer marks and
// unmarks, any member claims an open role, and only the claimer (or a writer)
// releases it. Each test makes its own users and group; every name is made up.

const MEMBER = "timeline_entry_member";
const NEED = "timeline_entry_need";
const UNAUTHORIZED = "permissions:unauthorized";
const READ_ONLY = "sync:readOnlyTable";

afterEach(() => {
  vi.restoreAllMocks();
});

const setup = async () => {
  const world = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper", "easy_viewer"],
    extras: ["outsider"],
    names: { viewer: "Judy", caretaker: "Rosa" },
  });
  const { u, group } = world;
  const entry = ok(
    await timelineEntryService.create(u.caretaker.ctx, {
      groupId: group.id,
      kind: "event",
      title: "Clinic visit",
      occurredAt: new Date(Date.now() + 86_400_000).toISOString(),
      timeZone: "America/Los_Angeles",
    }),
  )!;
  const audit = () => ({ created_at: sqliteTime(), updated_at: sqliteTime() });
  const need = (role: EntryMemberRole = "driver") =>
    putOp(NEED, entryNeedId(entry.id, role), {
      group_id: group.id,
      entry_id: entry.id,
      role,
      ...audit(),
    });
  /** Someone's row on the event, as a device writes it. */
  const put = (
    person: { user_id: string } | { name: string },
    { role = "driver", claimed = 0 }: { role?: EntryMemberRole; claimed?: number } = {},
  ) =>
    putOp(MEMBER, "user_id" in person ? entryMemberId(entry.id, role, person.user_id) : randomUUID(), {
      group_id: group.id,
      entry_id: entry.id,
      role,
      user_id: null,
      name: null,
      ...person,
      claimed,
      ...audit(),
    });
  const claim = (who: { user: { id: string } }, role: EntryMemberRole = "driver") => ({
    ...put({ user_id: who.user.id }, { role, claimed: 1 }),
    metadata: ENTRY_MEMBER_CLAIM_METADATA,
  });
  /** A writer putting someone else in a role their device saw open. */
  const fill = (who: { user: { id: string } }, role: EntryMemberRole = "driver") => ({
    ...put({ user_id: who.user.id }, { role, claimed: 1 }),
    metadata: ENTRY_MEMBER_FILL_METADATA,
  });
  const rows = async () =>
    (
      await getDb().$client.query<{
        id: string;
        role: string;
        user_id: string | null;
        name: string | null;
        claimed: boolean;
      }>(
        "SELECT id, role, user_id, name, claimed FROM timeline_entry_member WHERE entry_id = $1 ORDER BY role, id",
        [entry.id],
      )
    ).rows;
  const needs = async () =>
    (
      await getDb().$client.query<{ role: string }>(
        "SELECT role FROM timeline_entry_need WHERE entry_id = $1 ORDER BY role",
        [entry.id],
      )
    ).rows.map(({ role }) => role);
  const api = {
    owner: clientFor(u.owner.ctx.authUser),
    admin: clientFor(u.admin.ctx.authUser),
    caretaker: clientFor(u.caretaker.ctx.authUser),
    viewer: clientFor(u.viewer.ctx.authUser),
    easy_helper: clientFor(u.easy_helper.ctx.authUser),
    easy_viewer: clientFor(u.easy_viewer.ctx.authUser),
    outsider: clientFor(u.outsider.ctx.authUser),
  };
  return { ...world, entry, need, put, claim, fill, rows, needs, api };
};

/** An event that needs a driver. */
const open = async () => {
  const world = await setup();
  expect(await outcomes(world.api.caretaker, [world.need()])).toEqual(["applied"]);
  return world;
};

const withData = <T extends CrudOp>(op: T, data: Record<string, unknown>) => ({
  ...op,
  data: { ...op.data, ...data },
});

describe("sync.upload: timeline_entry_need", () => {
  it.each(["owner", "admin", "caretaker"] as const)(
    "PUT by the %s marks a need, a repeat is one row, and DELETE unmarks it",
    async (who) => {
      const { need, needs, api } = await setup();
      expect(await outcomes(api[who], [need(), need("going"), need()])).toEqual(Array(3).fill("applied"));
      expect(await needs()).toEqual(["driver", "going"]);
      const gone = deleteOp(NEED, need().id);
      expect(await outcomes(api[who], [gone, gone])).toEqual(["applied", "applied"]);
      expect(await needs()).toEqual(["going"]);
    },
  );

  it("refuses a PUT and a DELETE from a viewer, the Easy roles and an outsider", async () => {
    const { need, needs, api } = await open();
    for (const who of ["viewer", "easy_helper", "easy_viewer", "outsider"] as const)
      expect(await outcomes(api[who], [need("going"), deleteOp(NEED, need().id)]), who).toEqual([
        UNAUTHORIZED,
        UNAUTHORIZED,
      ]);
    expect(await needs()).toEqual(["driver"]);
  });

  it("refuses any PATCH, an unknown column's too", async () => {
    const { need, needs, api } = await open();
    for (const data of [{ role: "going" }, { updated_at: sqliteTime() }, { made_up: "x" }])
      expect(await outcomes(api.caretaker, [patchOp(NEED, need().id, data)])).toEqual([READ_ONLY]);
    expect(await needs()).toEqual(["driver"]);
  });

  it("refuses an underived id, an unknown role, one that isn't an event's, another group and a deleted event", async () => {
    const { u, entry, need, needs, api } = await setup();
    const other = await createWorld();
    const ops = [
      { ...need(), id: randomUUID() },
      withData(need(), { role: "chef" }),
      need("gave"),
      withData(need(), { group_id: other.group.id }),
    ];
    expect(await outcomes(api.caretaker, ops)).toEqual([
      "entryNeedService:invalid",
      "entryNeedService:invalid",
      "entryNeedService:wrongRole",
      "entryNeedService:immutable",
    ]);
    ok(await timelineEntryService.remove(u.caretaker.ctx, entry.id));
    expect(await outcomes(api.caretaker, [need()])).toEqual(["entryNeedService:entryNotFound"]);
    expect(await needs()).toEqual([]);
  });

  it("takes an event and its needs in one write", async () => {
    const { group, recipient, api } = await setup();
    const id = randomUUID();
    const event = {
      group_id: group.id,
      recipient_id: recipient.id,
      kind: "event",
      title: "Eye exam",
      occurred_at: sqliteTime(),
      time_zone: "America/Los_Angeles",
    };
    const driver = { group_id: group.id, entry_id: id, role: "driver" };
    expect(
      await outcomes(api.caretaker, [
        putOp("timeline_entry", id, event, 3),
        putOp(NEED, entryNeedId(id, "driver"), driver, 3),
      ]),
    ).toEqual(["applied", "applied"]);
  });
});

describe("sync.upload: claiming a role", () => {
  it.each(["owner", "admin", "caretaker", "viewer", "easy_helper", "easy_viewer"] as const)(
    "a claim PUT by the %s is applied and reads claimed; a repeat is one row",
    async (who) => {
      const { u, claim, rows, api } = await open();
      const mine = claim(u[who]);
      expect(await outcomes(api[who], [mine, mine])).toEqual(["applied", "applied"]);
      expect(await rows()).toEqual([
        { id: mine.id, role: "driver", user_id: u[who].user.id, name: null, claimed: true },
      ]);
    },
  );

  it("a second member's is rejected as taken, naming the holder: a member, or a typed name", async () => {
    const { u, claim, put, rows, api } = await open();
    const taken = (id: string, message: string) => [
      { id, status: "rejected", code: "entryMemberService:taken", issues: [{ path: "holder", message }] },
    ];
    const first = claim(u.viewer);
    expect(await outcomes(api.viewer, [first])).toEqual(["applied"]);
    const second = claim(u.easy_helper);
    const holder = u.viewer.user.name!;
    expect(await upload(api.easy_helper, [second])).toEqual(taken(second.id, holder));
    expect(await rows()).toMatchObject([{ id: first.id }]);

    expect(await outcomes(api.caretaker, [deleteOp(MEMBER, first.id), put({ name: "Judy Lark" })])).toEqual([
      "applied",
      "applied",
    ]);
    expect(await upload(api.easy_helper, [second])).toEqual(taken(second.id, "Judy Lark"));
  });

  it("refuses a role that isn't needed, an outsider, a removed member and a deleted event", async () => {
    const { u, entry, claim, rows, api, membershipOf } = await open();
    expect(await outcomes(api.viewer, [claim(u.viewer, "going")])).toEqual(["entryMemberService:notNeeded"]);
    expect(await outcomes(api.outsider, [claim(u.outsider)])).toEqual([UNAUTHORIZED]);
    ok(await careGroupMemberService.remove(u.owner.ctx, (await membershipOf(u.easy_viewer)).id));
    expect(await outcomes(api.easy_viewer, [claim(u.easy_viewer)])).toEqual([UNAUTHORIZED]);
    ok(await timelineEntryService.remove(u.caretaker.ctx, entry.id));
    expect(await outcomes(api.viewer, [claim(u.viewer)])).toEqual(["entryMemberService:entryNotFound"]);
    expect(await rows()).toEqual([]);
  });

  it("is the uploader's, whoever its row names", async () => {
    const { u, claim, put, rows, api } = await open();
    // Another member's row, their id and all: nobody claims for someone else.
    expect(await outcomes(api.viewer, [claim(u.owner)])).toEqual(["entryMemberService:invalid"]);
    expect(await outcomes(api.caretaker, [claim(u.owner)])).toEqual(["entryMemberService:invalid"]);
    expect(
      await outcomes(api.viewer, [
        { ...put({ name: "Judy Lark" }), metadata: ENTRY_MEMBER_CLAIM_METADATA },
        withData(claim(u.viewer), { role: "chef" }),
      ]),
    ).toEqual(["entryMemberService:invalid", "entryMemberService:invalid"]);
    expect(await rows()).toEqual([]);
    const mine = withData(claim(u.viewer), { user_id: u.owner.user.id, claimed: 0 });
    expect(await outcomes(api.viewer, [mine])).toEqual(["applied"]);
    expect(await rows()).toMatchObject([{ user_id: u.viewer.user.id, claimed: true }]);
  });

  it("without the flag, a reader's PUT is refused, even marked claimed", async () => {
    const { u, put, rows, api } = await open();
    for (const who of ["viewer", "easy_helper", "easy_viewer"] as const) {
      const mine = put({ user_id: u[who].user.id }, { claimed: 1 });
      expect(await outcomes(api[who], [mine, { ...mine, metadata: ENTRY_MEMBER_COPY_METADATA }])).toEqual([
        UNAUTHORIZED,
        UNAUTHORIZED,
      ]);
    }
    expect(await rows()).toEqual([]);
  });

  it("a writer's link keeps claimed on a member's row only", async () => {
    const { u, put, rows, api } = await open();
    const copied = put({ user_id: u.viewer.user.id }, { claimed: 1 });
    const added = put({ user_id: u.owner.user.id }, { role: "going" });
    expect(
      await outcomes(api.caretaker, [
        copied,
        added,
        put({ name: "Judy Lark" }, { role: "with", claimed: 1 }),
        withData(put({ user_id: u.owner.user.id }, { role: "with" }), { claimed: "perhaps" }),
      ]),
    ).toEqual(["applied", "applied", "entryMemberService:invalid", "entryMemberService:invalid"]);
    expect(await rows()).toMatchObject([
      { id: copied.id, claimed: true },
      { id: added.id, claimed: false },
    ]);
  });

  it("refuses a PATCH of claimed, or of an unknown column, alone or with a name", async () => {
    const { u, put, rows, api } = await open();
    const given = put({ user_id: u.viewer.user.id });
    expect(await outcomes(api.caretaker, [given])).toEqual(["applied"]);
    for (const data of [
      { claimed: 1 },
      { name: "Judy Lark", claimed: 1 },
      { made_up: 1 },
      { name: "Judy Lark", made_up: 1 },
    ])
      for (const who of ["caretaker", "viewer"] as const)
        expect(await outcomes(api[who], [patchOp(MEMBER, given.id, data)])).toEqual([READ_ONLY]);
    expect(await rows()).toMatchObject([{ id: given.id, claimed: false }]);
  });
});

describe("sync.upload: a writer's fill of a role with another member (B-3087)", () => {
  it("puts them on an open role, as claimed; a repeat is one row", async () => {
    const { u, fill, rows, api } = await open();
    const judy = fill(u.viewer);
    expect(await outcomes(api.caretaker, [judy, judy])).toEqual(["applied", "applied"]);
    expect(await rows()).toMatchObject([{ id: judy.id, user_id: u.viewer.user.id, claimed: true }]);
  });

  it("is applied and writes nothing once someone took the role, where a plain link still joins them", async () => {
    const { u, claim, put, fill, rows, api } = await open();
    const taker = claim(u.easy_helper);
    expect(await outcomes(api.easy_helper, [taker])).toEqual(["applied"]);
    expect(await outcomes(api.caretaker, [fill(u.viewer)])).toEqual(["applied"]);
    expect(await rows()).toMatchObject([{ id: taker.id }]);
    expect(await outcomes(api.caretaker, [put({ user_id: u.viewer.user.id }, { claimed: 1 })])).toEqual([
      "applied",
    ]);
    expect(await rows()).toHaveLength(2);
  });

  it("is applied and writes nothing once nobody is needed", async () => {
    const { u, need, fill, rows, api } = await open();
    expect(await outcomes(api.admin, [deleteOp(NEED, need().id)])).toEqual(["applied"]);
    expect(await outcomes(api.caretaker, [fill(u.viewer)])).toEqual(["applied"]);
    expect(await rows()).toEqual([]);
  });

  it("is refused from a viewer, whether the role is open or taken", async () => {
    const { u, claim, fill, rows, api } = await open();
    expect(await outcomes(api.viewer, [fill(u.easy_viewer)])).toEqual([UNAUTHORIZED]);
    expect(await outcomes(api.easy_helper, [claim(u.easy_helper)])).toEqual(["applied"]);
    expect(await outcomes(api.viewer, [fill(u.easy_viewer)])).toEqual([UNAUTHORIZED]);
    expect(await rows()).toMatchObject([{ user_id: u.easy_helper.user.id }]);
  });

  it("two writers' at once leave one holder", async () => {
    const { u, fill, rows, api } = await open();
    const both = await Promise.all([
      outcomes(api.caretaker, [fill(u.viewer)]),
      outcomes(api.admin, [fill(u.easy_helper)]),
    ]);
    expect(both).toEqual([["applied"], ["applied"]]);
    expect(await rows()).toHaveLength(1);
  });
});

describe("sync.upload: releasing a role", () => {
  it.each(["viewer", "easy_helper", "easy_viewer"] as const)(
    "a DELETE by the %s who claimed it is applied, and the role is open again",
    async (who) => {
      const { u, claim, rows, api } = await open();
      const mine = claim(u[who]);
      const release = deleteOp(MEMBER, mine.id);
      expect(await outcomes(api[who], [mine, release, release])).toEqual(Array(3).fill("applied"));
      expect(await rows()).toEqual([]);
      expect(await outcomes(api.owner, [claim(u.owner)])).toEqual(["applied"]);
    },
  );

  it("refuses another reader's DELETE, and the holder's of a row a writer gave them; a writer's is applied", async () => {
    const { u, claim, put, rows, api } = await open();
    const mine = claim(u.viewer);
    const given = put({ user_id: u.easy_helper.user.id }, { role: "going" });
    expect(await outcomes(api.viewer, [mine])).toEqual(["applied"]);
    expect(await outcomes(api.caretaker, [given])).toEqual(["applied"]);
    for (const who of ["easy_helper", "easy_viewer", "outsider"] as const)
      expect(await outcomes(api[who], [deleteOp(MEMBER, mine.id), deleteOp(MEMBER, given.id)]), who).toEqual([
        UNAUTHORIZED,
        UNAUTHORIZED,
      ]);
    expect(await rows()).toHaveLength(2);
    expect(await outcomes(api.caretaker, [deleteOp(MEMBER, mine.id)])).toEqual(["applied"]);
    expect(await rows()).toMatchObject([{ id: given.id }]);
  });
});

describe("sync.upload: a link, then a claim, on one event in one write", () => {
  it("is applied, the link's share lock upgraded", async () => {
    const { u, claim, put, rows, api } = await open();
    const ops = [put({ name: "Judy Lark" }, { role: "with" }), claim(u.caretaker)];
    expect(
      await outcomes(
        api.caretaker,
        ops.map((op) => ({ ...op, write: 5 })),
      ),
    ).toEqual(["applied", "applied"]);
    expect(await rows()).toMatchObject([{ role: "driver", claimed: true }, { role: "with" }]);
  });

  it("is retried once when another share lock's upgrade deadlocks with it", async () => {
    const { u, entry, claim, put, rows, api } = await open();
    // A second connection holds the event's share lock too, as another link would.
    const other = await getDb().$client.connect();
    let upgrade: Promise<unknown> | undefined;
    try {
      await other.query("BEGIN");
      // Only the write looks for a deadlock, so it's the one Postgres aborts.
      await other.query("SET LOCAL deadlock_timeout = '60s'");
      await other.query("SELECT 1 FROM timeline_entry WHERE id = $1 FOR SHARE", [entry.id]);
      const { rows: pids } = await other.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
      const holder = pids[0]!.pid;

      // The write's link holds the share lock; before its claim asks for the upgrade,
      // this connection's upgrade waits for the write's. Postgres looks for a deadlock
      // once, a second into a wait: the cycle has to be whole before the write starts
      // waiting, or that look finds nothing.
      const real = entryMemberService.claim.bind(entryMemberService);
      const claims = vi.spyOn(entryMemberService, "claim").mockImplementation(async (...args) => {
        if (!upgrade) {
          upgrade = other.query("SELECT 1 FROM timeline_entry WHERE id = $1 FOR NO KEY UPDATE", [entry.id]);
          await vi.waitFor(
            async () => {
              const waiting = await getDb().$client.query(
                "SELECT 1 FROM pg_stat_activity WHERE pid = $1 AND cardinality(pg_blocking_pids(pid)) > 0",
                [holder],
              );
              expect(waiting.rowCount).toBe(1);
            },
            { timeout: 10_000, interval: 20 },
          );
        }
        return real(...args);
      });

      const ops = [put({ name: "Judy Lark" }, { role: "with" }), claim(u.caretaker)];
      const pending = upload(
        api.caretaker,
        ops.map((op) => ({ ...op, write: 5 })),
      );
      // The write is aborted, so this connection gets its upgrade and lets both go.
      await vi.waitFor(() => expect(upgrade).toBeDefined(), { timeout: 10_000, interval: 20 });
      await upgrade;
      await other.query("COMMIT");
      expect(await pending).toEqual(ops.map(({ id }) => ({ id, status: "applied" })));
      expect(claims).toHaveBeenCalledTimes(2);
    } finally {
      await upgrade?.catch(() => undefined);
      await other.query("ROLLBACK").catch(() => undefined);
      other.release();
    }
    expect(await rows()).toMatchObject([{ role: "driver", claimed: true }, { role: "with" }]);
  });
});
