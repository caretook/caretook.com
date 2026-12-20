import { entryEventId, getDb, timelineEntryService } from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, outcomes } from "./testing";

// sync.upload for entry ↔ event links: a device's
// timeline_entry_event PUT links and DELETE unlinks, a repeated PUT is
// accepted (one row), and a PATCH or a viewer's PUT is refused. Each test
// makes its own users and group.

const SAVED_AT = "2026-11-17T21:45:25.229000Z";
/** The ER visit, a fixed time in the past: the tests never read the clock. */
const ER_AT = "2026-11-17T18:00:00.000Z";

const setup = async () => {
  const { u, group } = await createWorld({ members: ["caretaker", "viewer"] });
  const note = ok(
    await timelineEntryService.create(u.caretaker.ctx, {
      groupId: group.id,
      kind: "note",
      title: "What the triage nurse said",
      occurredAt: new Date(Date.parse(ER_AT) + 3_600_000).toISOString(),
      timeZone: "America/Los_Angeles",
    }),
  )!;
  const event = ok(
    await timelineEntryService.create(u.caretaker.ctx, {
      groupId: group.id,
      kind: "event",
      title: "ER visit",
      occurredAt: ER_AT,
      timeZone: "America/Los_Angeles",
    }),
  )!;
  const id = entryEventId(note.id, event.id);
  const op = (kind: "PUT" | "PATCH" | "DELETE") => ({
    op: kind,
    table: "timeline_entry_event",
    id,
    data:
      kind === "DELETE"
        ? null
        : {
            group_id: group.id,
            entry_id: note.id,
            event_id: event.id,
            created_at: SAVED_AT,
            updated_at: SAVED_AT,
          },
  });
  const rows = async () =>
    (await getDb().$client.query<{ id: string }>(`SELECT id FROM timeline_entry_event WHERE id = $1`, [id]))
      .rows;
  return {
    id,
    op,
    rows,
    caretaker: clientFor(u.caretaker.ctx.authUser),
    viewer: clientFor(u.viewer.ctx.authUser),
  };
};

describe("sync.upload: timeline_entry_event", () => {
  it("PUT links and a repeated PUT is accepted as one row; DELETE unlinks", async () => {
    const { id, op, rows, caretaker } = await setup();
    const put = await caretaker.sync.upload({ ops: [op("PUT"), op("PUT")] });
    expect(put.results.map((r) => r.status)).toEqual(["applied", "applied"]);
    expect(await rows()).toEqual([{ id }]);

    const del = await caretaker.sync.upload({ ops: [op("DELETE"), op("DELETE")] });
    expect(del.results.map((r) => r.status)).toEqual(["applied", "applied"]);
    expect(await rows()).toEqual([]);
  });

  it("refuses a PATCH, and a viewer's PUT and DELETE", async () => {
    const { op, rows, caretaker, viewer } = await setup();
    expect(await outcomes(caretaker, [op("PATCH")])).toEqual(["sync:readOnlyTable"]);
    expect(await outcomes(viewer, [op("PUT")])).toEqual(["permissions:unauthorized"]);
    expect(await rows()).toEqual([]);

    expect(await outcomes(caretaker, [op("PUT")])).toEqual(["applied"]);
    expect(await outcomes(viewer, [op("DELETE")])).toEqual(["permissions:unauthorized"]);
    expect(await rows()).toHaveLength(1);
  });
});
