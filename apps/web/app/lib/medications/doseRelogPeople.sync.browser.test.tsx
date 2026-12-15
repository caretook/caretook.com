import type { EntryMemberRow } from "../timeline/entryMembers.sync";

import { peopleOf } from "@caretook/data/domain";
import { doseSlotId, entryMemberId } from "@caretook/data/schema";
import { expect, test } from "vitest";
import { renderWithDevice } from "../../../test/device";
import { entryMember, fx, newId, TEST_USER } from "../../../test/fixtures";
import { GROUP, LISINOPRIL, METFORMIN, world } from "../../routes/app/groups/medications/medicationWorld";
import {
  entryMembersQuery,
  linkMember,
  replaceMember,
  replaceMembers,
  toEntryMemberLink,
} from "../timeline/entryMembers.sync";
import { readRows } from "../timeline/timeline.sync";
import { logDose, logDoses } from "./medications.sync";

// Who gave a dose logged again over one another member deleted, as the device
// shows and queues it. A device takes the slot's id only when it holds no row
// with it (nor, then, that dose's people), so naming anyone there always
// uploads; one that holds the deleted dose logs a new one.
// What the server does is syncEntryMembersRelogGave.int.test.ts's.

// 08:05 on Jan 15 2026 in Los Angeles.
const AT = "2026-01-15T16:05:00.000Z";
const slotDose = {
  medicationId: LISINOPRIL.id,
  status: "given" as const,
  scheduledFor: "08:00",
  occurredAt: AT,
};
const slotId = doseSlotId(LISINOPRIL.id, "2026-01-15", "08:00", "given");

// Mark gave the dose that was deleted; every name is made up.
const mark = { userId: newId() };
const MARK = fx.member(mark);
const marks = entryMember(slotId, "gave", mark);
const marksDose = (deletedAt: string | null) =>
  fx.dose({ id: slotId, medicationId: LISINOPRIL.id, occurredAt: AT, scheduledFor: "08:00", deletedAt });

const open = async (extra: Parameters<typeof renderWithDevice>[0]["fixtures"] = []) => {
  const { db } = await renderWithDevice({ element: <p>Device</p>, fixtures: [...world(), MARK, extra] });
  const gave = async (id: string) =>
    peopleOf(
      { kind: "dose", details: { status: "given" }, createdBy: TEST_USER.id },
      (await readRows<EntryMemberRow>(db, entryMembersQuery(id))).map(toEntryMemberLink),
    ).flatMap(({ people }) => people.map((p) => (p.type === "member" ? p.userId : p.type)));
  const queued = async () =>
    ((await db.powersync.getCrudBatch(100))?.crud ?? []).map(({ op, table, id }) => ({ op, table, id }));
  return { db, gave, queued };
};

const logged = (id: string) => ({ op: "PUT", table: "timeline_entry", id });
const named = (id: string) => ({
  op: "PUT",
  table: "timeline_entry_member",
  id: entryMemberId(id, "gave", mark.userId),
});

test("without the deleted dose, it takes the slot's id and reads as given by the logger, naming nobody", async () => {
  const { db, gave, queued } = await open();
  expect(await logDose(db, GROUP, slotDose)).toEqual({ ok: true, id: slotId });
  expect(await gave(slotId)).toEqual([TEST_USER.id]);
  expect(await queued()).toEqual([logged(slotId)]);
});

test("naming Mark on it uploads his row", async () => {
  const { db, gave, queued } = await open();
  expect(await logDose(db, GROUP, slotDose)).toEqual({ ok: true, id: slotId });
  expect((await replaceMember(db, slotId, "gave", mark)).ok).toBe(true);
  expect(await gave(slotId)).toEqual([mark.userId]);
  expect(await queued()).toEqual([logged(slotId), named(slotId)]);
});

test("naming Mark on a round uploads his row on each dose", async () => {
  const { db, gave, queued } = await open();
  const other = doseSlotId(METFORMIN.id, "2026-01-15", "08:00", "given");
  const round = [slotDose, { ...slotDose, medicationId: METFORMIN.id }];
  expect(await logDoses(db, GROUP, round)).toEqual({ ok: true, ids: [slotId, other] });
  expect((await replaceMembers(db, [slotId, other], "gave", mark)).ok).toBe(true);
  for (const id of [slotId, other]) expect(await gave(id)).toEqual([mark.userId]);
  expect(await queued()).toEqual([logged(slotId), logged(other), named(slotId), named(other)]);
});

test("a device holding the deleted dose and Mark's row logs a new dose, and naming Mark uploads that one's", async () => {
  const { db, gave, queued } = await open([marksDose(AT), marks]);
  const again = await logDose(db, GROUP, slotDose);
  expect(again.ok).toBe(true);
  const id = again.ok ? again.id : "";
  expect(id).not.toBe(slotId);
  expect(await gave(id)).toEqual([TEST_USER.id]);
  expect((await linkMember(db, id, "gave", mark)).ok).toBe(true);
  expect(await gave(id)).toEqual([mark.userId]);
  expect(await queued()).toEqual([logged(id), named(id)]);
});

test("a device not yet told of the delete still holds Mark's row, so naming him there uploads nothing", async () => {
  const { db, gave, queued } = await open([marksDose(null), marks]);
  expect((await replaceMember(db, slotId, "gave", mark)).ok).toBe(true);
  expect(await gave(slotId)).toEqual([mark.userId]);
  expect(await queued()).toEqual([]);
});
