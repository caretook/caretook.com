import type { EntryMemberRole } from "@caretook/data/schema";
import type { Api } from "./testing";

import { entryMemberService, medicationService } from "@caretook/data";
import { entryMemberId } from "@caretook/data/schema";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, outcomes, patchOp, putOp, sqliteTime } from "./testing";

// sync.upload for a PUT naming someone on a dose, arriving after the dose was
// deleted and logged again for the same slot (so with the same id). A late
// one (sent again because its ack was lost, or queued before the delete) was
// about the deleted dose; one made on purpose is about the new one. Both carry
// the device's own clock. The owner names; the viewer stands for Mark; names
// are made up.

const TABLE = "timeline_entry_member";
const MINUTE = 60_000;
type Person = { name: string } | { userId: string };
type Link = { role: EntryMemberRole; person: Person; minutesAgo: number };

const setup = async () => {
  const world = await createWorld({ members: ["caretaker", "admin", "viewer"] });
  const { u, group, recipient } = world;
  const medication = ok(
    await medicationService.create(u.owner.ctx, {
      groupId: group.id,
      name: "Lisinopril",
      schedule: { type: "asNeeded" },
    } as never),
  )!;
  const id = randomUUID();
  const logs = (minutesAgo: number, write?: number) =>
    putOp(
      "timeline_entry",
      id,
      {
        group_id: group.id,
        recipient_id: recipient.id,
        kind: "dose",
        occurred_at: sqliteTime(-minutesAgo * MINUTE),
        time_zone: "America/Los_Angeles",
        details: JSON.stringify({ medicationId: medication.id, status: "given", amount: "1 tablet" }),
        deleted_at: null,
      },
      write,
    );
  /** A device's whole row, as it queues it: the time is the device's. */
  const names = (by: string, { role, person, minutesAgo }: Link, write?: number) => {
    const userId = "userId" in person ? person.userId : null;
    const at = sqliteTime(-minutesAgo * MINUTE);
    return putOp(
      TABLE,
      userId ? entryMemberId(id, role, userId) : randomUUID(),
      {
        group_id: group.id,
        entry_id: id,
        role,
        user_id: userId,
        name: "name" in person ? person.name : null,
        claimed: 0,
        created_at: at,
        updated_at: at,
        created_by: by,
        updated_by: by,
      },
      write,
    );
  };
  const applies = async (api: Api, ops: Parameters<typeof outcomes>[1]) =>
    expect(await outcomes(api, ops)).toEqual(ops.map(() => "applied"));
  const people = async () =>
    ok(await entryMemberService.listForEntry(u.owner.ctx, id)).data.map(({ role, userId, name }) => ({
      role,
      person: userId ? { userId } : { name },
    }));
  const api = {
    owner: clientFor(u.owner.ctx.authUser),
    caretaker: clientFor(u.caretaker.ctx.authUser),
    admin: clientFor(u.admin.ctx.authUser),
  };
  const deletes = () => patchOp("timeline_entry", id, { deleted_at: sqliteTime(), updated_at: sqliteTime() });
  // The caretaker's dose of an hour ago.
  await applies(api.caretaker, [logs(60)]);
  /** Deleted by one member and logged again by another, five minutes ago. */
  const relog = async (by: "admin" | "caretaker") => {
    await applies(by === "admin" ? api.caretaker : api.admin, [deletes()]);
    await applies(api[by], [logs(5)]);
    expect(await people()).toEqual([]);
  };
  return {
    api,
    logs,
    names,
    applies,
    people,
    relog,
    ids: { owner: u.owner.user.id, admin: u.admin.user.id, caretaker: u.caretaker.user.id },
    mark: { userId: u.viewer.user.id },
  };
};
type World = Awaited<ReturnType<typeof setup>>;

const JUDY = { name: "Judy Lark" };
const whos: [string, EntryMemberRole, (w: World) => Person][] = [
  ["a typed name in gave", "gave", () => JUDY],
  ["a typed name in assisted", "assisted", () => JUDY],
  ["a typed name in with", "with", () => JUDY],
  ["Mark in gave", "gave", (w) => w.mark],
];
const reloggers = ["admin", "caretaker"] as const;

// Today's behaviour, not the one wanted: a late PUT puts its person back
// (B-1323). `it.fails` because nothing the server has tells one from a person
// named on purpose: a member's row id is derived, a typed name's dropped row
// is remembered nowhere, and the PUT's times are the device's, whose clock may
// be off. Dropping someone named on purpose (the tests below) would be worse.
// The steps are in `beforeAll`, where `it.fails` hides no other failure.
describe.each(reloggers)("sync.upload: a late PUT onto a dose the %s logged again", (by) => {
  describe.each(["replayed", "queued first"] as const)("the %s PUT", (kind) => {
    describe.each(whos)("of %s", (_, role, person) => {
      let late: { role: EntryMemberRole; person: Person };
      let after: Awaited<ReturnType<World["people"]>>;

      beforeAll(async () => {
        const w = await setup();
        late = { role, person: person(w) };
        const named = w.names(w.ids.owner, { ...late, minutesAgo: 50 });
        if (kind === "replayed") {
          await w.applies(w.api.owner, [named]);
          expect(await w.people()).toEqual([late]);
        }
        await w.relog(by);
        await w.applies(w.api.owner, [named]);
        after = await w.people();
      });

      it("is applied, and leaves its own person or no one", () => {
        expect([[], [late]]).toContainEqual(after);
      });

      it.fails("puts no one on the new dose", () => {
        expect(after).toEqual([]);
      });
    });
  });
});

describe("sync.upload: someone named on purpose on the dose logged again", () => {
  describe.each([
    ["a right clock", 1],
    // Exactly the time the late PUTs above carry.
    ["a clock 49 minutes slow", 50],
    ["a clock a year slow", 365 * 24 * 60],
    ["a clock a day fast", -24 * 60],
  ])("from a device with %s", (_, minutesAgo) => {
    it.each(["admin", "caretaker", "owner"] as const)("by the %s", async (by) => {
      const w = await setup();
      // Mark was on the deleted dose too, so his row's id is the dropped one's.
      await w.applies(w.api.owner, [w.names(w.ids.owner, { role: "gave", person: w.mark, minutesAgo: 50 })]);
      await w.relog("admin");
      await w.applies(
        w.api[by],
        whos.map(([, role, person]) => w.names(w.ids[by], { role, person: person(w), minutesAgo })),
      );
      const want = whos.map(([, role, person]) => ({ role, person: person(w) }));
      const now = await w.people();
      expect(now).toHaveLength(want.length);
      expect(now).toEqual(expect.arrayContaining(want));
    });
  });

  // Right clocks: the same slot's dose, logged and given its person on a device
  // offline since before the delete, reaches the server after the re-log.
  it.each([
    ["in one save", 20, 20],
    ["in two saves", 20, 21],
  ])("the owner's own offline log of it and its person, %s", async (_, logged, named) => {
    const w = await setup();
    const queued = [
      w.logs(52, logged),
      w.names(w.ids.owner, { role: "with", person: JUDY, minutesAgo: 50 }, named),
    ];
    await w.relog("admin");
    await w.applies(w.api.owner, queued);
    expect(await w.people()).toEqual([{ role: "with", person: JUDY }]);
  });
});
