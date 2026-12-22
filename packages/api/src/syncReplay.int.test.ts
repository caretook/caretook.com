import {
  careGroupMemberService,
  entryProviderService,
  providerService,
  timelineEntryService,
  todoModel,
  todoService,
} from "@caretook/data";
import { entryProviderId } from "@caretook/data/schema";
import { nextTodoId } from "@caretook/data/series";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok, system } from "../../data/test/fixtures";
import { countStatements } from "../../data/test/statements";
import { clientFor, deleteOp, keyed, outcomes, patchOp, putOp, sqliteTime } from "./testing";

// sync.upload: a PUT is a create, replayed at most (B-288). A replay changes
// nothing, whatever the uploader's role now, and the follow-ups a PUT carries
// (a delete, a todo's tick) run only with the create.

const world = async () => {
  const w = await createWorld();
  const api = (who: keyof typeof w.u) => clientFor(w.u[who].ctx.authUser);
  return { ...w, api };
};

const AT = "2026-11-16T20:00:00.000000Z";
const WEEKLY_MO = "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO";

const todoRow = (w: Awaited<ReturnType<typeof world>>, overrides: Record<string, unknown> = {}) => ({
  group_id: w.group.id,
  recipient_id: w.recipient.id,
  title: "Call the pharmacy",
  due_on: "2026-11-16",
  done_at: null,
  deleted_at: null,
  created_at: AT,
  updated_at: AT,
  ...overrides,
});

const stored = async (id: string) => ok(await todoService.getById(system, id, { includeDeleted: true }));

describe("sync.upload: a replayed PUT (B-288)", () => {
  it("timeline_entry: replayed after its uploader became a viewer, it applies and changes nothing", async () => {
    const w = await world();
    const id = randomUUID();
    const note = (title: string) =>
      putOp("timeline_entry", id, {
        group_id: w.group.id,
        recipient_id: w.recipient.id,
        kind: "note",
        title,
        occurred_at: sqliteTime(-60_000),
        time_zone: "America/Los_Angeles",
        deleted_at: null,
      });
    expect(await outcomes(w.api("caretaker"), [note("Slept well")])).toEqual(["applied"]);
    ok(await timelineEntryService.update(w.u.admin.ctx, id, { title: "Slept well, woke at 6" }));

    const membership = await w.membershipOf(w.u.caretaker);
    ok(await careGroupMemberService.updateRole(w.u.owner.ctx, { id: membership.id, role: "viewer" }));
    expect(await outcomes(w.api("caretaker"), [note("Slept well")])).toEqual(["applied"]);
    expect(ok(await timelineEntryService.getById(w.u.owner.ctx, id))).toMatchObject({
      title: "Slept well, woke at 6",
      updatedBy: w.u.admin.user.id,
    });
  });

  it("todo: a first PUT carrying done_at creates it done", async () => {
    const w = await world();
    const id = randomUUID();
    const put = putOp("todo", id, todoRow(w, { done_at: AT, done_by: w.u.caretaker.user.id }));
    expect(await outcomes(w.api("caretaker"), [put])).toEqual(["applied"]);
    expect(await stored(id)).toMatchObject({ doneBy: w.u.caretaker.user.id, deletedAt: null });
    expect((await stored(id))?.doneAt).not.toBeNull();
  });

  it("todo: a PUT carrying done_at, replayed after a co-member reopened it, leaves it open and makes no next", async () => {
    const w = await world();
    const id = randomUUID();
    const put = putOp(
      "todo",
      id,
      todoRow(w, { done_at: AT, repeat_rule: WEEKLY_MO, repeat_starts_on: "2026-11-16", repeat_id: id }),
    );
    expect(await outcomes(w.api("caretaker"), [put])).toEqual(["applied"]);
    const next = nextTodoId(id, "2026-11-23");
    expect(await stored(next)).toMatchObject({ repeatId: id, doneAt: null });

    ok(await todoService.reopen(w.u.admin.ctx, id));
    const chain = async () =>
      ok(await todoService.list(system, { groupId: w.group.id, includeDeleted: true }))
        .data.filter((t) => t.repeatId === id)
        .map((t) => [t.id, t.doneAt, t.deletedAt]);
    const before = await chain();

    expect(await outcomes(w.api("caretaker"), [put])).toEqual(["applied"]);
    expect((await stored(id))?.doneAt).toBeNull();
    expect(await chain()).toEqual(before);
  });

  it("todo: a first PUT carrying deleted_at creates it deleted; a replay leaves a row edited or restored since", async () => {
    const w = await world();
    const gone = randomUUID();
    expect(await outcomes(w.api("caretaker"), [putOp("todo", gone, todoRow(w, { deleted_at: AT }))])).toEqual(
      ["applied"],
    );
    expect((await stored(gone))?.deletedAt).not.toBeNull();
    // Restored since (an Undo elsewhere), then the create replayed: it stays.
    ok(await todoModel.restore(gone, {}));
    const replay = putOp("todo", gone, todoRow(w, { deleted_at: AT }));
    expect(await outcomes(w.api("caretaker"), [replay])).toEqual(["applied"]);
    expect((await stored(gone))?.deletedAt).toBeNull();

    // Created live, edited by a co-member; a replay that carries a delete leaves it.
    const id = randomUUID();
    expect(await outcomes(w.api("caretaker"), [putOp("todo", id, todoRow(w))])).toEqual(["applied"]);
    ok(await todoService.update(w.u.admin.ctx, id, { title: "Call Corner Pharmacy" }));
    const late = putOp("todo", id, todoRow(w, { deleted_at: AT }));
    expect(await outcomes(w.api("caretaker"), [late])).toEqual(["applied"]);
    expect(await stored(id)).toMatchObject({ title: "Call Corner Pharmacy", deletedAt: null });
  });
});

describe("sync.upload: a change sent again with its key (B-3060)", () => {
  const noteTitled = async (title: string) => {
    const w = await world();
    const { id } = ok(
      await timelineEntryService.create(w.u.caretaker.ctx, {
        groupId: w.group.id,
        recipientId: w.recipient.id,
        kind: "note",
        title,
        occurredAt: AT,
        timeZone: "America/Los_Angeles",
      }),
    )!;
    const titleNow = async (entry = id) =>
      ok(await timelineEntryService.getById(system, entry, { includeDeleted: true }))?.title;
    const retitle = (to: string, write?: number) =>
      patchOp("timeline_entry", id, { title: to, updated_at: AT }, write);
    /** A co-member's edit, in between. */
    const editedSince = async () =>
      ok(await timelineEntryService.update(w.u.admin.ctx, id, { title: "Slept well, woke at 6" }));
    return { w, id, titleNow, retitle, editedSince, api: w.api("caretaker") };
  };

  it("leaves a co-member's newer edit, and answers applied", async () => {
    const { api, titleNow, retitle, editedSince } = await noteTitled("Slept");
    const edit = keyed(retitle("Slept well", 5), "device-a:5");
    expect(await outcomes(api, [edit])).toEqual(["applied"]);
    expect(await titleNow()).toBe("Slept well");
    await editedSince();
    // Grouped and flagged otherwise on this try: still the same change.
    expect(await outcomes(api, [{ ...edit, write: 9, metadata: "x" }])).toEqual(["applied"]);
    expect(await titleNow()).toBe("Slept well, woke at 6");
  });

  it("runs again with no key, with other content, and from another user", async () => {
    const { w, api, titleNow, retitle, editedSince } = await noteTitled("Slept");
    const edit = retitle("Slept well");
    expect(await outcomes(api, [edit])).toEqual(["applied"]);
    await editedSince();
    expect(await outcomes(api, [edit])).toEqual(["applied"]);
    expect(await titleNow()).toBe("Slept well");

    expect(await outcomes(api, [keyed(edit, "k:1")])).toEqual(["applied"]);
    const other = keyed(retitle("Slept badly"), "k:1");
    expect(await outcomes(api, [other])).toEqual(["applied"]);
    expect(await titleNow()).toBe("Slept badly");
    // Now that one is the change the key names.
    await editedSince();
    expect(await outcomes(api, [other])).toEqual(["applied"]);
    expect(await titleNow()).toBe("Slept well, woke at 6");

    expect(await outcomes(w.api("owner"), [other])).toEqual(["applied"]);
    expect(await titleNow()).toBe("Slept badly");
  });

  it("runs a refused write again whole", async () => {
    const { w, api, titleNow, retitle } = await noteTitled("Slept");
    const todo = randomUUID();
    const write = [
      keyed(retitle("Slept well", 3), "k:1"),
      keyed(patchOp("todo", todo, { title: "Call Corner Pharmacy", updated_at: AT }, 3), "k:2"),
    ];
    expect(await outcomes(api, write)).not.toContain("applied");
    expect(await titleNow()).toBe("Slept");
    // The todo it needed is there now.
    expect(await outcomes(w.api("admin"), [putOp("todo", todo, todoRow(w))])).toEqual(["applied"]);
    expect(await outcomes(api, write)).toEqual(["applied", "applied"]);
    expect(await titleNow()).toBe("Slept well");
    expect((await stored(todo))?.title).toBe("Call Corner Pharmacy");
  });

  it("skips only the repeat inside a write", async () => {
    const { w, api, titleNow, retitle, editedSince } = await noteTitled("Slept");
    const edit = keyed(retitle("Slept well", 3), "k:1");
    expect(await outcomes(api, [edit])).toEqual(["applied"]);
    await editedSince();
    const todo = randomUUID();
    const write = [edit, keyed(putOp("todo", todo, todoRow(w), 3), "k:2")];
    expect(await outcomes(api, write)).toEqual(["applied", "applied"]);
    expect(await titleNow()).toBe("Slept well, woke at 6");
    expect((await stored(todo))?.title).toBe("Call the pharmacy");
  });

  it("applies one change uploaded twice at once a single time", async () => {
    const { w, api, titleNow, retitle } = await noteTitled("Slept");
    const edit = keyed(retitle("Slept well"), "k:1");
    const { result, sql } = await countStatements(() =>
      Promise.all([outcomes(api, [edit]), outcomes(w.api("caretaker"), [edit])]),
    );
    expect(result).toEqual([["applied"], ["applied"]]);
    expect(sql.filter((text) => /^update "timeline_entry"/i.test(text.trim()))).toHaveLength(1);
    expect(await titleNow()).toBe("Slept well");
  });

  it("leaves a link someone made again after its removal", async () => {
    const { w, id, api } = await noteTitled("Slept");
    const provider = ok(
      await providerService.create(w.u.admin.ctx, {
        groupId: w.group.id,
        type: "clinician",
        name: "Dr. Example",
      }),
    )!;
    const link = async () =>
      ok(
        await entryProviderService.link(w.u.admin.ctx, {
          groupId: w.group.id,
          entryId: id,
          providerId: provider.id,
        }),
      );
    const linked = async () =>
      ok(await entryProviderService.listForEntry(system, id)).data.map((l) => l.providerId);
    await link();
    const off = keyed(deleteOp("timeline_entry_provider", entryProviderId(id, provider.id)), "k:1");
    expect(await outcomes(api, [off])).toEqual(["applied"]);
    expect(await linked()).toEqual([]);
    await link();
    expect(await outcomes(api, [off])).toEqual(["applied"]);
    expect(await linked()).toEqual([provider.id]);
  });
});
