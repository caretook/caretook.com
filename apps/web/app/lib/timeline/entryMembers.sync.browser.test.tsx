import type { EntryMemberRow } from "./entryMembers.sync";

import { customRole } from "@caretook/data/domain";
import { entryMemberId } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { openDevice, renderWithDevice } from "../../../test/device";
import { entryMember, fx, hoursAgo, newId, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import {
  entryMembersQuery,
  groupTypedNamesQuery,
  linkMember,
  restoreMember,
  timelineMembersQuery,
  toEntryMemberLink,
  unlinkMember,
  useGroupTypedNames,
} from "./entryMembers.sync";
import { readRows } from "./timeline.sync";
import { entryMemberRestoreMetadata, peopleOf } from "@caretook/data/domain";

// The people on an entry, on the device: what linking and unlinking write and
// refuse, and what the reads leave out. Every name is made up.

const open = async (fixtures: Parameters<typeof renderWithDevice>[0]["fixtures"]) => {
  const { db } = await openDevice({ fixtures });
  const people = (id: string) => readRows<EntryMemberRow>(db, entryMembersQuery(id));
  const queued = async () =>
    ((await db.powersync.getCrudBatch(100))?.crud ?? [])
      .filter((c) => c.table === "timeline_entry_member")
      .map((c) => ({ op: c.op, id: c.id }));
  return { db, people, queued };
};

const matching = (text: RegExp): unknown => expect.stringMatching(text);

const event = fx.event({ occurredAt: hoursAgo(2) });

describe("linkMember", () => {
  test("a member gets the derived id, once; a typed name is kept trimmed, once in any case", async () => {
    const { db, people, queued } = await open([event]);
    const id = entryMemberId(event.id, "going", TEST_USER.id);
    const member = { userId: TEST_USER.id.toUpperCase() };
    // Only the first made the row: an Undo of the second must take nothing away.
    expect(await linkMember(db, event.id, "going", member)).toEqual({ ok: true, id, created: true });
    expect(await linkMember(db, event.id, "going", member)).toEqual({ ok: true, id, created: false });
    const named = await linkMember(db, event.id, "driver", { name: "  Judy Lark " });
    expect(named).toMatchObject({ ok: true, created: true });
    expect(await linkMember(db, event.id, "driver", { name: "judy lark" })).toEqual({
      ...named,
      created: false,
    });
    expect(await people(event.id)).toMatchObject([
      { id, role: "going", user_id: TEST_USER.id, name: null },
      { role: "driver", user_id: null, name: "Judy Lark" },
    ]);
    expect((await queued()).map((c) => c.op)).toEqual(["PUT", "PUT"]);
  });

  test("refuses a role that doesn't fit, a non-member, a blank or long name and a deleted entry", async () => {
    const note = fx.note({ occurredAt: hoursAgo(1) });
    const refused = fx.dose({ medicationId: newId(), status: "refused" });
    const gone = fx.event({ deletedAt: hoursAgo(1) });
    const { db, queued } = await open([event, note, refused, gone]);
    const judy = { name: "Judy Lark" };
    expect(await linkMember(db, note.id, "driver", judy)).toMatchObject({
      ok: false,
      error: matching(/role/),
    });
    expect(await linkMember(db, refused.id, "gave", judy)).toMatchObject({
      ok: false,
      error: matching(/role/),
    });
    expect(await linkMember(db, refused.id, "with", judy)).toMatchObject({ ok: true });
    expect(await linkMember(db, event.id, "going", { userId: newId() })).toMatchObject({
      ok: false,
      error: matching(/care group/),
    });
    expect(await linkMember(db, event.id, "going", { name: "  " })).toMatchObject({
      ok: false,
      error: matching(/invalid/),
    });
    expect(await linkMember(db, event.id, "going", { name: "J".repeat(121) })).toMatchObject({ ok: false });
    expect(await linkMember(db, gone.id, "going", judy)).toMatchObject({
      ok: false,
      error: matching(/gone/),
    });
    expect(await queued()).toHaveLength(1);
  });

  test("viewers and the easy roles can't link or unlink", async () => {
    for (const role of ["viewer", "easy_helper", "easy_viewer"] as const) {
      const judy = entryMember(event.id, "driver", { name: "Judy Lark" });
      const { db } = await openDevice({ role, fixtures: [event, judy] });
      expect(await linkMember(db, event.id, "going", { userId: TEST_USER.id })).toMatchObject({ ok: false });
      expect(await unlinkMember(db, [judy.id])).toMatchObject({ ok: false });
      expect(await readRows(db, entryMembersQuery(event.id))).toHaveLength(1);
    }
  });
});

describe("unlinkMember", () => {
  test("takes off every row of a repeated name, in one transaction; rows already gone are fine", async () => {
    const twice = ["Judy Lark", "judy lark"].map((name) => entryMember(event.id, "driver", { name }));
    const { db, people, queued } = await open([event, twice]);
    const entry = { kind: "event", createdBy: TEST_USER.id };
    const [driver] = peopleOf(entry, (await people(event.id)).map(toEntryMemberLink));
    expect(driver?.people).toHaveLength(1);
    const { linkIds } = driver!.people[0]!;
    expect([...linkIds].sort()).toEqual(twice.map((f) => f.id).sort());

    expect(await unlinkMember(db, linkIds)).toEqual({ ok: true });
    expect(await unlinkMember(db, linkIds)).toEqual({ ok: true });
    expect(await unlinkMember(db, [])).toEqual({ ok: true });
    expect(await people(event.id)).toEqual([]);
    expect((await queued()).map((c) => c.op)).toEqual(["DELETE", "DELETE"]);
    const crud = (await db.powersync.getCrudBatch(100))!.crud;
    expect(new Set(crud.map((c) => c.transactionId)).size).toBe(1);
  });
});

describe("restoreMember", () => {
  test("puts a note's older Phone support or group's own role back as With; a new one stays refused", async () => {
    const note = fx.note({ occurredAt: hoursAgo(1) });
    const before = [
      entryMember(note.id, "with", { userId: TEST_USER.id }),
      entryMember(note.id, "phoneSupport", { userId: TEST_USER.id }),
      entryMember(note.id, "phoneSupport", { name: "Mark Lark" }),
      entryMember(note.id, customRole(newId()), { name: "Rosa Lind" }),
    ];
    const { db, people, queued } = await open([note, before]);
    const rows = await people(note.id);
    expect(rows).toHaveLength(4);
    expect(
      await unlinkMember(
        db,
        rows.map((r) => r.id),
      ),
    ).toEqual({ ok: true });

    expect(await restoreMember(db, note.id, rows)).toEqual({ ok: true });
    const mark = before[2]!.id;
    const rosa = before[3]!.id;
    expect((await people(note.id)).map((r) => [r.id, r.role, r.user_id ?? r.name]).sort()).toEqual(
      [
        [entryMemberId(note.id, "with", TEST_USER.id), "with", TEST_USER.id],
        [mark, "with", "Mark Lark"],
        [rosa, "with", "Rosa Lind"],
      ].sort(),
    );
    expect((await queued()).map((c) => c.op)).toEqual([...rows.map(() => "DELETE"), "PUT", "PUT", "PUT"]);
    expect(await linkMember(db, note.id, "phoneSupport", { name: "Ines Faro" })).toMatchObject({
      ok: false,
      error: matching(/role/),
    });
  });
});

describe("restoreMember of who Gave", () => {
  test("uploads the rows flagged together, so the server can leave the role to someone given it since", async () => {
    const dose = fx.dose({ medicationId: newId(), occurredAt: hoursAgo(1) });
    const twice = [1, 2].map(() => entryMember(dose.id, "gave", { name: "Judy Lark" }));
    const { db, people } = await open([dose, twice]);
    const rows = await people(dose.id);
    const ids = rows.map((r) => r.id);
    expect(await unlinkMember(db, ids)).toEqual({ ok: true });
    expect(await restoreMember(db, dose.id, rows)).toEqual({ ok: true });
    const puts = ((await db.powersync.getCrudBatch(100))?.crud ?? []).filter((c) => String(c.op) === "PUT");
    expect(puts.map((c) => [c.id, c.metadata])).toEqual(
      ids.map((id) => [id, entryMemberRestoreMetadata(ids[0]!)]),
    );
  });
});

describe("the reads", () => {
  test("skip blank names and deleted entries; the timeline's covers its window only", async () => {
    const gone = fx.event({ deletedAt: hoursAgo(1), occurredAt: hoursAgo(1) });
    const older = fx.note({ occurredAt: hoursAgo(9) });
    const judy = entryMember(event.id, "driver", { name: "Judy Lark" });
    const { db, people } = await open([
      event,
      gone,
      older,
      judy,
      entryMember(event.id, "with", { name: "" }),
      entryMember(event.id, "with", { name: " " }),
      entryMember(gone.id, "going", { userId: TEST_USER.id }),
      entryMember(older.id, "with", { name: "Mark Lark" }),
    ]);
    expect((await people(event.id)).map((r) => r.id)).toEqual([judy.id]);
    expect(await people(gone.id)).toEqual([]);
    const cutoff = new Date().toISOString();
    const inWindow = async (limit: number) =>
      (
        await readRows<EntryMemberRow>(
          db,
          timelineMembersQuery(TEST_GROUP.id, { kind: null, author: null }, limit, cutoff),
        )
      ).map((r) => r.name);
    expect(await inWindow(0)).toEqual(["Judy Lark"]);
    expect((await inWindow(30)).sort()).toEqual(["Judy Lark", "Mark Lark"]);
  });

  test("keep a blank Gave and Measured, so neither reads as the logger's", async () => {
    const dose = fx.dose({ medicationId: newId() });
    const vital = fx.vital();
    const { people } = await open([
      dose,
      vital,
      entryMember(dose.id, "gave", { name: "" }),
      entryMember(dose.id, "assisted", { name: "" }),
      entryMember(vital.id, "measured", { name: "" }),
    ]);
    expect(await people(dose.id)).toMatchObject([{ role: "gave", name: "" }]);
    expect(await people(vital.id)).toMatchObject([{ role: "measured", name: "" }]);
    const entry = { kind: "dose", details: { status: "given" }, createdBy: TEST_USER.id };
    expect(peopleOf(entry, (await people(dose.id)).map(toEntryMemberLink))).toMatchObject([
      { role: "gave", people: [{ type: "someone" }] },
    ]);
  });
});

describe("the group's typed names", () => {
  const names = (rows: { name: string }[]) => rows.map((r) => r.name);

  test("a trailing tab or line end is trimmed, so the name is one", async () => {
    const { db } = await open([
      event,
      entryMember(event.id, "driver", { name: "Judy Lark\t" }),
      entryMember(event.id, "with", { name: "\n judy lark" }),
      entryMember(event.id, "with", { name: "\t" }),
    ]);
    const rows = await readRows<{ name: string }>(db, groupTypedNamesQuery(TEST_GROUP.id));
    expect(names(rows).map((n) => n.toLowerCase())).toEqual(["judy lark"]);
    expect(names(rows)[0]).toMatch(/^\S.*\S$/);
  });

  test("names that fold alike beyond ASCII are one label, as first typed", async () => {
    const Names = () => <p>{`Names: ${useGroupTypedNames(TEST_GROUP.id).join("|")}`}</p>;
    const { screen } = await renderWithDevice({
      element: <Names />,
      fixtures: [
        event,
        entryMember(event.id, "driver", { name: "Élan Ray" }, { createdAt: hoursAgo(5) }),
        entryMember(event.id, "with", { name: "élan ray\t" }, { createdAt: hoursAgo(2) }),
        entryMember(event.id, "with", { name: "Zed Moss" }),
      ],
    });
    await expect.element(screen.getByText("Names: Zed Moss|Élan Ray")).toBeVisible();
  });
});
