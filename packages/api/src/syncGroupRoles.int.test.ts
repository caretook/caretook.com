import type { HideableBuiltInRole } from "@caretook/data/schema";

import {
  builtInRoleRowId,
  entryMemberId,
  entryNeedId,
  getDb,
  groupRoleId,
  groupRoleService,
  timelineEntryService,
} from "@caretook/data";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { customRole } from "@caretook/data/domain";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, deleteOp, outcomes, patchOp, putOp, sqliteTime } from "./testing";

// sync.upload for a group's own roles (group_role): a writer adds one, once;
// owners and admins rename one and hide or show any role, a built-in's by a
// row of its own; nobody removes one. Who may is groupRoleService's
// (services/groupRole.int.test.ts). Every name is made up.

const TABLE = "group_role";
const READ_ONLY = "sync:readOnlyTable";
const UNAUTHORIZED = "permissions:unauthorized";
const INVALID = "groupRoleService:invalid";

const setup = async () => {
  const world = await createWorld({ members: ["admin", "caretaker", "viewer"] });
  const event = ok(
    await timelineEntryService.create(world.u.caretaker.ctx, {
      groupId: world.groupId,
      kind: "event",
      title: "Clinic visit",
      occurredAt: new Date(Date.now() + 86_400_000).toISOString(),
      timeZone: "America/Los_Angeles",
    }),
  )!;
  return { ...world, event };
};
let w: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  w = await setup();
});

const api = (who: "owner" | "admin" | "caretaker" | "viewer") => clientFor(w.u[who].ctx.authUser);
const put = (name: string, id = groupRoleId(w.groupId, name)) =>
  putOp(TABLE, id, { group_id: w.groupId, name, created_at: sqliteTime(), updated_at: sqliteTime() });
const named = async (name: string) =>
  (
    await getDb().$client.query<{ id: string; name: string; created_by: string }>(
      "SELECT id, name, created_by FROM group_role WHERE id = $1",
      [groupRoleId(w.groupId, name)],
    )
  ).rows;

describe("sync.upload: group_role", () => {
  it("a PUT adds the role as the uploader; a replay, and another member's spelling, leave it", async () => {
    expect(await outcomes(api("caretaker"), [put("Night sitter"), put("Night sitter")])).toEqual([
      "applied",
      "applied",
    ]);
    expect(await outcomes(api("owner"), [put("  NIGHT   Sitter ")])).toEqual(["applied"]);
    expect(await named("Night sitter")).toEqual([
      { id: groupRoleId(w.groupId, "Night sitter"), name: "Night sitter", created_by: w.u.caretaker.user.id },
    ]);
  });

  it("refuses a viewer, an id that isn't the name's, and a name that's blank or not text", async () => {
    expect(await outcomes(api("viewer"), [put("Greeter")])).toEqual(["permissions:unauthorized"]);
    expect(
      await outcomes(api("caretaker"), [
        put("Greeter", randomUUID()),
        put("  "),
        putOp(TABLE, groupRoleId(w.groupId, "Greeter"), { group_id: w.groupId }),
      ]),
    ).toEqual(["groupRoleService:invalid", "groupRoleService:invalid", "groupRoleService:invalid"]);
    expect(await named("Greeter")).toEqual([]);
  });

  it("refuses a DELETE, the owner's too, and a PATCH of the group or the built-in, or of a made-up column", async () => {
    const id = groupRoleId(w.groupId, "Cook");
    expect(await outcomes(api("owner"), [put("Cook")])).toEqual(["applied"]);
    const ops = [
      deleteOp(TABLE, id),
      patchOp(TABLE, id, { group_id: randomUUID() }),
      patchOp(TABLE, id, { builtin: "driver" }),
      patchOp(TABLE, id, { made_up: "x" }),
    ];
    expect(await outcomes(api("owner"), ops)).toEqual([
      READ_ONLY,
      "groupRoleService:immutable",
      "groupRoleService:immutable",
      "sync:unknownColumn",
    ]);
    expect(await row(id)).toMatchObject({ name: "Cook", hidden: false, builtin: null });
  });
});

const row = async (id: string) =>
  (
    await getDb().$client.query<{
      name: string;
      hidden: boolean;
      builtin: string | null;
      updated_by: string;
    }>("SELECT name, hidden, builtin, updated_by FROM group_role WHERE id = $1", [id])
  ).rows[0] ?? null;
const rename = (id: string, name: string) => patchOp(TABLE, id, { name, updated_at: sqliteTime() });
const hide = (id: string, hidden = 1) => patchOp(TABLE, id, { hidden, updated_at: sqliteTime() });
/** A built-in's row, as a device writes it on the first hide or show. */
const putBuiltIn = (word: HideableBuiltInRole, hidden = 1, id = builtInRoleRowId(w.groupId, word)) =>
  putOp(TABLE, id, {
    group_id: w.groupId,
    name: "Driver",
    hidden,
    builtin: word,
    created_at: sqliteTime(),
    updated_at: sqliteTime(),
  });

describe("sync.upload: renaming and hiding a group_role", () => {
  it.each(["owner", "admin"] as const)("lets the %s rename a role and hide and show it", async (who) => {
    const id = groupRoleId(w.groupId, `Reader ${who}`);
    expect(await outcomes(api("caretaker"), [put(`Reader ${who}`)])).toEqual(["applied"]);
    expect(await outcomes(api(who), [rename(id, `Storyteller ${who}`), hide(id)])).toEqual([
      "applied",
      "applied",
    ]);
    expect(await row(id)).toEqual({
      name: `Storyteller ${who}`,
      hidden: true,
      builtin: null,
      updated_by: w.u[who].user.id,
    });
    expect(await outcomes(api(who), [hide(id, 0)])).toEqual(["applied"]);
    expect(await row(id)).toMatchObject({ hidden: false });
    expect(await outcomes(api(who), [patchOp(TABLE, id, { name: `Teller ${who}`, hidden: 1 })])).toEqual([
      "applied",
    ]);
    expect(await row(id)).toMatchObject({ name: `Teller ${who}`, hidden: true });
  });

  it.each(["caretaker", "viewer"] as const)(
    "refuses the %s's rename and hide, of a role and a built-in",
    async (who) => {
      const id = groupRoleId(w.groupId, `Helper ${who}`);
      expect(await outcomes(api("owner"), [put(`Helper ${who}`)])).toEqual(["applied"]);
      expect(await outcomes(api(who), [rename(id, "Changed"), hide(id), putBuiltIn("phoneSupport")])).toEqual(
        [UNAUTHORIZED, UNAUTHORIZED, UNAUTHORIZED],
      );
      expect(await row(id)).toMatchObject({ name: `Helper ${who}`, hidden: false });
      expect(await row(builtInRoleRowId(w.groupId, "phoneSupport"))).toBeNull();
    },
  );

  it("hides Driver with one row, twice or on two devices, and shows it again", async () => {
    const id = builtInRoleRowId(w.groupId, "driver");
    expect(await outcomes(api("owner"), [putBuiltIn("driver"), putBuiltIn("driver")])).toEqual([
      "applied",
      "applied",
    ]);
    expect(await outcomes(api("admin"), [putBuiltIn("driver")])).toEqual(["applied"]);
    const rows = await getDb().$client.query(
      "SELECT id FROM group_role WHERE group_id = $1 AND builtin = 'driver'",
      [w.groupId],
    );
    expect(rows.rows).toEqual([{ id }]);
    expect(await row(id)).toMatchObject({ name: "Driver", hidden: true, builtin: "driver" });
    expect(await outcomes(api("admin"), [hide(id, 0)])).toEqual(["applied"]);
    expect(await row(id)).toMatchObject({ hidden: false, builtin: "driver" });
  });

  it("refuses a built-in's row under another id, and a word that isn't a hideable built-in", async () => {
    const ops = [
      putBuiltIn("going", 1, randomUUID()),
      putBuiltIn("going", 1, builtInRoleRowId(w.groupId, "driver")),
      { ...putBuiltIn("going"), data: { ...putBuiltIn("going").data, builtin: "with" } },
    ];
    expect(await outcomes(api("owner"), ops)).toEqual([INVALID, INVALID, INVALID]);
    expect(await row(builtInRoleRowId(w.groupId, "going"))).toBeNull();
  });

  it("refuses a rename onto another role's name, in any case or spacing, and keeps the role's own", async () => {
    const id = groupRoleId(w.groupId, "Night nurse");
    expect(await outcomes(api("owner"), [put("Night nurse"), put("Day nurse")])).toEqual([
      "applied",
      "applied",
    ]);
    expect(await outcomes(api("owner"), [rename(id, "  DAY   nurse "), rename(id, "")])).toEqual([
      INVALID,
      INVALID,
    ]);
    expect(await outcomes(api("owner"), [rename(id, "NIGHT nurse")])).toEqual(["applied"]);
    expect(await row(id)).toMatchObject({ name: "NIGHT nurse" });
  });

  it("can't rename a built-in, nor change a role of another group or none", async () => {
    const id = builtInRoleRowId(w.groupId, "going");
    expect(await outcomes(api("owner"), [putBuiltIn("going", 0)])).toEqual(["applied"]);
    const other = await createWorld();
    const theirs = groupRoleId(other.groupId, "Tutor");
    ok(await groupRoleService.add(other.u.owner.ctx, { groupId: other.groupId, name: "Tutor" }));
    const ops = [rename(id, "Coming along"), rename(theirs, "Teacher"), hide(theirs), hide(randomUUID())];
    expect(await outcomes(api("owner"), ops)).toEqual(Array(4).fill("groupRoleService:notFound"));
    expect(await row(id)).toMatchObject({ name: "Going", builtin: "going" });
    expect(await row(theirs)).toMatchObject({ name: "Tutor", hidden: false });
  });

  it("refuses a person or a need in a built-in's row as a role", async () => {
    const id = builtInRoleRowId(w.groupId, "phoneSupport");
    ok(
      await groupRoleService.setHidden(w.u.owner.ctx, {
        id,
        groupId: w.groupId,
        builtin: "phoneSupport",
        hidden: true,
      }),
    );
    const role = customRole(id);
    const audit = { created_at: sqliteTime(), updated_at: sqliteTime() };
    const entry = { group_id: w.groupId, entry_id: w.event.id, role };
    const ops = [
      putOp("timeline_entry_member", entryMemberId(w.event.id, role, w.u.viewer.user.id), {
        ...entry,
        user_id: w.u.viewer.user.id,
        name: null,
        ...audit,
      }),
      putOp("timeline_entry_need", entryNeedId(w.event.id, role), { ...entry, ...audit }),
    ];
    expect(await outcomes(api("owner"), ops)).toEqual([
      "entryMemberService:wrongRole",
      "entryNeedService:wrongRole",
    ]);
  });

  it("after a rename, adding the new name by its own id returns the renamed role", async () => {
    const id = groupRoleId(w.groupId, "Interpeter");
    expect(await outcomes(api("caretaker"), [put("Interpeter")])).toEqual(["applied"]);
    expect(await outcomes(api("owner"), [rename(id, "Interpreter")])).toEqual(["applied"]);
    expect(await outcomes(api("caretaker"), [put("Interpreter"), put("interpeter")])).toEqual([
      "applied",
      "applied",
    ]);
    expect(await named("Interpreter")).toEqual([]);
    expect(await row(id)).toMatchObject({ name: "Interpreter" });
    const added = ok(
      await groupRoleService.add(w.u.caretaker.ctx, { groupId: w.groupId, name: "Interpreter" }),
    );
    expect(added).toMatchObject({ id, name: "Interpreter" });
  });

  it("keeps a person and a need put offline in a role added by the name it was renamed onto, as that role", async () => {
    const id = groupRoleId(w.groupId, "Translater");
    const offline = customRole(groupRoleId(w.groupId, "Translator"));
    const stored = customRole(id);
    expect(await outcomes(api("caretaker"), [put("Translater")])).toEqual(["applied"]);
    expect(await outcomes(api("owner"), [rename(id, "Translator")])).toEqual(["applied"]);

    const audit = { created_at: sqliteTime(), updated_at: sqliteTime() };
    const entry = (role: string) => ({ group_id: w.groupId, entry_id: w.event.id, role });
    const person = (role: typeof offline) =>
      putOp("timeline_entry_member", entryMemberId(w.event.id, role, w.u.viewer.user.id), {
        ...entry(role),
        user_id: w.u.viewer.user.id,
        name: null,
        ...audit,
      });
    const typed = randomUUID();
    const ops = [
      put("Translator"),
      person(offline),
      putOp("timeline_entry_member", typed, {
        ...entry(offline),
        user_id: null,
        name: "Pat Example",
        ...audit,
      }),
      putOp("timeline_entry_need", entryNeedId(w.event.id, offline), { ...entry(offline), ...audit }),
    ];
    expect(await outcomes(api("caretaker"), ops)).toEqual(Array(4).fill("applied"));
    // A replay lands on the same rows.
    expect(await outcomes(api("caretaker"), ops)).toEqual(Array(4).fill("applied"));

    const { rows: roles } = await getDb().$client.query<{ id: string; name: string }>(
      "SELECT id, name FROM group_role WHERE group_id = $1 AND name ILIKE 'transla%'",
      [w.groupId],
    );
    expect(roles).toEqual([{ id, name: "Translator" }]);
    const { rows: people } = await getDb().$client.query(
      "SELECT id, role, user_id, name FROM timeline_entry_member WHERE entry_id = $1 AND role IN ($2, $3) ORDER BY name",
      [w.event.id, stored, offline],
    );
    expect(people).toEqual([
      { id: typed, role: stored, user_id: null, name: "Pat Example" },
      {
        id: entryMemberId(w.event.id, stored, w.u.viewer.user.id),
        role: stored,
        user_id: w.u.viewer.user.id,
        name: null,
      },
    ]);
    const { rows: needs } = await getDb().$client.query(
      "SELECT id, role FROM timeline_entry_need WHERE entry_id = $1 AND role IN ($2, $3)",
      [w.event.id, stored, offline],
    );
    expect(needs).toEqual([{ id: entryNeedId(w.event.id, stored), role: stored }]);
  });

  it("still refuses a person or a need in a role no row has and no role's name derives", async () => {
    const role = customRole(randomUUID());
    const audit = { created_at: sqliteTime(), updated_at: sqliteTime() };
    const entry = { group_id: w.groupId, entry_id: w.event.id, role };
    const ops = [
      putOp("timeline_entry_member", entryMemberId(w.event.id, role, w.u.viewer.user.id), {
        ...entry,
        user_id: w.u.viewer.user.id,
        name: null,
        ...audit,
      }),
      putOp("timeline_entry_need", entryNeedId(w.event.id, role), { ...entry, ...audit }),
    ];
    expect(await outcomes(api("owner"), ops)).toEqual([
      "entryMemberService:wrongRole",
      "entryNeedService:wrongRole",
    ]);
  });
});
