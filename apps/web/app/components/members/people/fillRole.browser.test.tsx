import { ENTRY_MEMBER_UNDO_FILL_METADATA } from "@caretook/data/domain";
import { describe, expect, test } from "vitest";
import { renderWithDevice } from "../../../../test/device";
import { entryMember, fx, hoursAgo } from "../../../../test/fixtures";
import { linkMember, unlinkOwnMember } from "~/lib/timeline/entryMembers.sync";

// Undo of "Fill it" on the device: it takes out the row and uploads its
// delete flagged, for the server to decide. Every name is made up.

const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a61", name: "Rosa Delgado" });
const OTTO = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a62", name: "Otto Brandt" });
const VISIT = fx.event({ title: "Heart check", occurredAt: hoursAgo(-24) });

describe("unlinkOwnMember", () => {
  test("takes out this user's fill, flagged, even once another user's fill synced in over it", async () => {
    const device = await renderWithDevice({
      element: <p>Device</p>,
      fixtures: [ROSA, fx.member({ userId: ROSA.id }), OTTO, fx.member({ userId: OTTO.id }), VISIT],
    });
    const { db } = device;
    const rows = () => device.query<{ id: string }>("SELECT id FROM timeline_entry_member");

    const mine = await linkMember(db, VISIT.id, "driver", { userId: ROSA.id });
    expect(mine).toMatchObject({ ok: true, created: true });
    if (!mine.ok) return;
    expect(await unlinkOwnMember(db, mine.id)).toEqual({ ok: true });
    expect(await rows()).toEqual([]);
    // Its delete uploads flagged as an Undo: the server leaves another user's fill of the row.
    expect((await device.queued()).at(-1)).toMatchObject({
      op: "DELETE",
      id: mine.id,
      metadata: ENTRY_MEMBER_UNDO_FILL_METADATA,
    });
    // Already gone: nothing went wrong.
    expect(await unlinkOwnMember(db, mine.id)).toEqual({ ok: true });

    // Both devices filled Rosa offline: one row (her derived id), Otto's upload first.
    const again = await linkMember(db, VISIT.id, "driver", { userId: ROSA.id });
    expect(again).toMatchObject({ ok: true, id: mine.id, created: true });
    await device.sync(entryMember(VISIT.id, "driver", { userId: ROSA.id }, { createdBy: OTTO.id }));
    await device.settle();
    // Uploaded all the same: the server takes out this user's fill, and only
    // leaves the row (synced back) while Otto's still holds it.
    expect(await unlinkOwnMember(db, mine.id)).toEqual({ ok: true });
    expect(await rows()).toEqual([]);
    expect((await device.queued()).at(-1)).toMatchObject({
      op: "DELETE",
      id: mine.id,
      metadata: ENTRY_MEMBER_UNDO_FILL_METADATA,
    });
  });
});
