import type { CrudOp } from "./sync";

import { timelineEntryService } from "@caretook/data";
import { ENTRY_PLACE_FILL_METADATA } from "@caretook/data/domain";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok, system } from "../../data/test/fixtures";
import { clientFor, outcomes, patchOp, putOp, sqliteTime } from "./testing";

// sync.upload for an event's place filled from a provider's office (a PATCH
// flagged as one): the server writes it only while the stored place is still
// empty, so the first fill wins and a typed place stays. Each test makes its
// own users and group; every name and address is made up.

const ENTRY = "timeline_entry";
const HOUR = 3_600_000;
const OFFICE = "Maple Grove Family Practice, 12 Birch Lane, Springfield";
const OTHER_OFFICE = "Lakeside Pharmacy, 400 Harbor Road, Springfield";

type Who = { user: { id: string } };

const setup = async () => {
  const world = await createWorld({ members: ["caretaker", "viewer"] });
  const { u, group, recipient } = world;
  const api = {
    owner: clientFor(u.owner.ctx.authUser),
    caretaker: clientFor(u.caretaker.ctx.authUser),
    viewer: clientFor(u.viewer.ctx.authUser),
  };
  /** A new entry, uploaded by the owner. */
  const addEntry = async (kind: "event" | "note" = "event") => {
    const id = randomUUID();
    const row = {
      group_id: group.id,
      recipient_id: recipient.id,
      kind,
      occurred_at: sqliteTime(kind === "note" ? -HOUR : 48 * HOUR),
      time_zone: "America/Los_Angeles",
      title: "Annual checkup",
      body: kind === "note" ? "Bring the insurance card" : null,
      details: null,
      all_day: 0,
      place: null,
      deleted_at: null,
    };
    expect(await outcomes(api.owner, [putOp(ENTRY, id, row)])).toEqual(["applied"]);
    return id;
  };
  const row = async (id: string) => ok(await timelineEntryService.getById(system, id))!;
  return { ...world, api, addEntry, row };
};

/** A device's fill: one flagged update. */
const fill = (id: string, who: Who, place: string, extra: Record<string, unknown> = {}): CrudOp => ({
  ...patchOp(ENTRY, id, { place, updated_at: sqliteTime(), updated_by: who.user.id, ...extra }),
  metadata: ENTRY_PLACE_FILL_METADATA,
});
const typed = (id: string, place: string) => patchOp(ENTRY, id, { place });

describe("sync.upload: filling an event's place", () => {
  it("fills an event with no place, and only its place", async () => {
    const { u, api, addEntry, row } = await setup();
    const id = await addEntry();
    const op = fill(id, u.caretaker, OFFICE, { title: "Not the title", made_up: "x" });
    expect(await outcomes(api.caretaker, [op])).toEqual(["applied"]);
    expect(await row(id)).toMatchObject({
      place: OFFICE,
      title: "Annual checkup",
      updatedBy: u.caretaker.user.id,
    });
  });

  it("the first of two devices' fills wins; the second changes nothing", async () => {
    const { u, api, addEntry, row } = await setup();
    const id = await addEntry();
    expect(await outcomes(api.caretaker, [fill(id, u.caretaker, OFFICE)])).toEqual(["applied"]);
    expect(await outcomes(api.owner, [fill(id, u.owner, OTHER_OFFICE)])).toEqual(["applied"]);
    expect(await row(id)).toMatchObject({ place: OFFICE, updatedBy: u.caretaker.user.id });
  });

  it("leaves a place typed first, while a typed place still replaces a fill", async () => {
    const { u, api, addEntry, row } = await setup();
    const id = await addEntry();
    expect(await outcomes(api.owner, [typed(id, "Room 4B, Riverside Clinic")])).toEqual(["applied"]);
    expect(await outcomes(api.caretaker, [fill(id, u.caretaker, OFFICE)])).toEqual(["applied"]);
    expect((await row(id)).place).toBe("Room 4B, Riverside Clinic");

    const other = await addEntry();
    expect(await outcomes(api.caretaker, [fill(other, u.caretaker, OFFICE)])).toEqual(["applied"]);
    expect(await outcomes(api.owner, [typed(other, "Room 9, Riverside Clinic")])).toEqual(["applied"]);
    expect((await row(other)).place).toBe("Room 9, Riverside Clinic");
  });

  it("refuses a viewer's fill as their plain edit is refused, and fills no note", async () => {
    const { u, api, addEntry, row } = await setup();
    const id = await addEntry();
    expect(await outcomes(api.viewer, [fill(id, u.viewer, OFFICE), typed(id, OFFICE)])).toEqual([
      "permissions:unauthorized",
      "permissions:unauthorized",
    ]);
    expect((await row(id)).place).toBeNull();

    const note = await addEntry("note");
    expect(await outcomes(api.caretaker, [fill(note, u.caretaker, OFFICE)])).toEqual(["applied"]);
    expect(await row(note)).toMatchObject({ place: null, updatedBy: u.owner.user.id });
  });
});
