import { ENTRY_PLACE_FILL_METADATA } from "@caretook/data/domain";
import { expect, test } from "vitest";
import { renderWithDevice } from "../../../test/device";
import { fx, hoursAgo } from "../../../test/fixtures";
import { fillPlace, forbidden, readRows } from "./timeline.sync";

// An event's place filled from a provider's office, on the device: one write
// flagged for the upload, only while the place is empty. What the server
// makes of it is syncPlaceFill.int.test.ts's. Every name and address is made up.

const OFFICE = "Maple Grove Family Practice, 12 Birch Lane, Springfield";
const empty = fx.event({ occurredAt: hoursAgo(-48) });
const another = fx.person({ name: "Ria Patel" });
const theirs = fx.event({ occurredAt: hoursAgo(-48), createdBy: another.id });
const typed = fx.event({ occurredAt: hoursAgo(-48), place: "Room 4B, Riverside Clinic" });

const open = async (role?: "easy_helper") => {
  const { db } = await renderWithDevice({
    element: <p>Device</p>,
    role,
    fixtures: [another, empty, theirs, typed],
  });
  const place = async (id: string) =>
    (
      await readRows<{ place: string | null }>(db, {
        sql: "SELECT place FROM timeline_entry WHERE id = ?",
        params: [id],
      })
    )[0]?.place;
  const queued = async () =>
    (await db.powersync.getAll<{ data: string }>("SELECT data FROM ps_crud ORDER BY id")).map(({ data }) => {
      const op = JSON.parse(data) as {
        op: string;
        id: string;
        data?: Record<string, unknown>;
        metadata?: string;
      };
      return [op.op, op.id, op.data?.place, op.metadata ?? null];
    });
  return { db, place, queued };
};

test("fills an empty place in one flagged PATCH", async () => {
  const { db, place, queued } = await open();
  expect(await fillPlace(db, empty.id, OFFICE)).toEqual({ ok: true });
  expect(await place(empty.id)).toBe(OFFICE);
  expect(await queued()).toEqual([["PATCH", empty.id, OFFICE, ENTRY_PLACE_FILL_METADATA]]);
});

test("leaves a place already set, with nothing queued", async () => {
  const { db, place, queued } = await open();
  expect(await fillPlace(db, typed.id, OFFICE)).toEqual({ ok: true });
  expect(await place(typed.id)).toBe("Room 4B, Riverside Clinic");
  expect(await queued()).toEqual([]);
});

test("refuses a role that may not change the event, with nothing queued", async () => {
  const { db, place, queued } = await open("easy_helper");
  expect(await fillPlace(db, theirs.id, OFFICE)).toEqual(forbidden);
  expect(await place(theirs.id)).toBeNull();
  expect(await queued()).toEqual([]);
});
