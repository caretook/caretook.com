import {
  careGroupMemberModel,
  careGroupMemberService,
  entryPersonId,
  entryProviderId,
  contactMemberService,
  emergencyListService,
  entryProviderService,
  memberContactId,
  noteDocumentService,
  providerPlaceId,
  providerPlaceService,
  providerService,
  timelineEntryService,
} from "@caretook/data";
import {
  ENTRY_MEMBER_FILL_METADATA,
  ENTRY_MEMBER_UNDO_FILL_METADATA,
  MEMBER_CONTACT_METADATA,
  PROVIDER_UNDO_ADD_METADATA,
  providerUndoAddManyMetadata,
} from "@caretook/data/domain";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, newYDoc, ok, system, typeParagraph } from "../../data/test/fixtures";
import { clientFor, deleteOp, outcomes, patchOp, putOp, upload } from "./testing";

// sync.upload for the provider directory and entry links: rows as a
// device's SQLite holds them (snake_case, JSON as text, booleans as 1/0).
// Each test makes its own users and group.

const setup = async () => {
  const owner = await createUser("owner");
  const viewer = await createUser("viewer");
  const { group, recipient } = await createGroup(owner, [{ user: viewer.user, role: "viewer" }]);
  return {
    group,
    recipient,
    owner: { ...owner, api: clientFor(owner.ctx.authUser) },
    viewer: { ...viewer, api: clientFor(viewer.ctx.authUser) },
  };
};

const providerRow = (groupId: string, overrides: Record<string, unknown> = {}) => ({
  group_id: groupId,
  type: "clinician",
  name: "Dr. Offline",
  specialty: "Cardiology",
  phones: JSON.stringify([{ label: "Office", number: "(555) 010-3300" }]),
  email: null,
  address: null,
  website: "heart.example",
  status: "current",
  is_primary: 0,
  deleted_at: null,
  created_by: "ignored",
  ...overrides,
});

/** A device's link of a provider to a place they work at. */
const placeOp = (groupId: string, providerId: string, placeId: string) =>
  putOp("provider_place", providerPlaceId(providerId, placeId), {
    group_id: groupId,
    provider_id: providerId,
    place_id: placeId,
  });

const eventRow = (groupId: string, recipientId: string) => ({
  group_id: groupId,
  recipient_id: recipientId,
  kind: "event",
  occurred_at: "2026-11-17T20:00:00.000000Z",
  time_zone: "America/Los_Angeles",
  title: "Cardiology visit",
  body: null,
  details: null,
});

describe("sync.upload: provider", () => {
  it("applies a device's insert, edits and soft delete, and replays safely", async () => {
    const { owner, viewer, group } = await setup();
    const id = randomUUID();
    const put = { op: "PUT" as const, table: "provider", id, data: providerRow(group.id) };
    const patch = { op: "PATCH" as const, table: "provider", id, data: { is_primary: 1, status: "past" } };

    const res = await owner.api.sync.upload({ ops: [put, patch] });
    expect(res.results).toEqual([
      { id, status: "applied" },
      { id, status: "applied" },
    ]);
    expect(ok(await providerService.getById(viewer.ctx, id))).toMatchObject({
      name: "Dr. Offline",
      phones: [{ label: "Office", number: "(555) 010-3300" }],
      isPrimary: true,
      status: "past",
      createdBy: owner.user.id,
    });
    expect((await upload(owner.api, [put, patch])).every((r) => r.status === "applied")).toBe(true);

    const remove = {
      op: "PATCH" as const,
      table: "provider",
      id,
      data: { deleted_at: "2026-11-17T21:00:00.000000Z" },
    };
    expect(await upload(owner.api, [remove])).toEqual([{ id, status: "applied" }]);
    expect(await providerService.getById(viewer.ctx, id)).toBeNull();
    // A late edit doesn't bring it back; deleting again is a replay.
    const late = { op: "PATCH" as const, table: "provider", id, data: { name: "Back" } };
    expect((await upload(owner.api, [late]))[0]).toMatchObject({
      status: "rejected",
      code: "providerService:notFound",
    });
    expect(await upload(owner.api, [{ op: "DELETE", table: "provider", id }])).toEqual([
      { id, status: "applied" },
    ]);
  });

  it("handles a provider created and deleted before it uploaded", async () => {
    const { owner, group } = await setup();
    const id = randomUUID();
    const data = providerRow(group.id, { deleted_at: "2026-11-17T21:00:00.000000Z" });
    expect(await upload(owner.api, [{ op: "PUT", table: "provider", id, data }])).toEqual([
      { id, status: "applied" },
    ]);
    expect(
      ok(await providerService.getById(owner.ctx, id, { includeDeleted: true }))?.deletedAt,
    ).toBeTruthy();
  });

  // One device saves Dee with a role, goes offline, and undoes it: what the group did with her
  // meanwhile, it hasn't synced.
  it.each(["nothing", "the same role", "a todo", "an edit", "a place"])(
    "an Undo of saving a person, after another writer gave them %s",
    async (since) => {
      const owner = await createUser("owner");
      const other = await createUser("other");
      const { group, recipient } = await createGroup(owner, [{ user: other.user, role: "caretaker" }]);
      const own = clientFor(owner.ctx.authUser);
      const api = clientFor(other.ctx.authUser);
      const entry = randomUUID();
      const dee = randomUUID();
      const clinic = randomUUID();
      const saved = providerRow(group.id, {
        type: "person",
        name: "Dee Marsh",
        specialty: null,
        phones: "[]",
        website: null,
      });
      const driver = putOp(
        "timeline_entry_member",
        entryPersonId(entry, "driver", { userId: null, contactId: dee })!,
        {
          group_id: group.id,
          entry_id: entry,
          role: "driver",
          user_id: null,
          contact_id: dee,
          name: null,
        },
      );
      const made = [
        putOp("timeline_entry", entry, eventRow(group.id, recipient.id)),
        putOp("provider", dee, saved),
        driver,
      ];
      expect(await outcomes(own, made)).toEqual(Array(3).fill("applied"));

      const todo = { group_id: group.id, title: "Drive to the clinic", contact_id: dee };
      const meanwhile = {
        nothing: [],
        "the same role": [{ ...driver, metadata: ENTRY_MEMBER_FILL_METADATA }],
        "a todo": [putOp("todo", randomUUID(), todo)],
        "an edit": [patchOp("provider", dee, { specialty: "Neighbor" })],
        "a place": [
          putOp("provider", clinic, { ...saved, type: "practice", name: "Harbor Clinic" }),
          placeOp(group.id, dee, clinic),
        ],
      }[since]!;
      expect(await outcomes(api, meanwhile)).toEqual(meanwhile.map(() => "applied"));

      const undo = [
        { ...deleteOp("timeline_entry_member", driver.id), metadata: ENTRY_MEMBER_UNDO_FILL_METADATA },
        {
          ...patchOp("provider", dee, { name: "", deleted_at: "2026-11-17T21:00:00.000000Z" }),
          metadata: PROVIDER_UNDO_ADD_METADATA,
        },
      ];
      expect(await outcomes(own, undo)).toEqual(["applied", "applied"]);
      const left = ok(await providerService.getById(owner.ctx, dee));
      expect(left?.name ?? null).toBe(since === "nothing" ? null : "Dee Marsh");
    },
  );

  // One device adds a page of contacts, a person at a new place, and undoes it: the link it made
  // itself is part of the add; another writer's edit, or a place the same member gave them from another
  // device, neither synced here, keeps what it touches.
  it.each(["nothing", "an edit", "another place"])(
    "an Undo of adding a person at a new place, after somebody made %s",
    async (since) => {
      const owner = await createUser("owner");
      const other = await createUser("other");
      const { group } = await createGroup(owner, [{ user: other.user, role: "caretaker" }]);
      const own = clientFor(owner.ctx.authUser);
      const [dee, clinic] = [randomUUID(), randomUUID()];
      const made = [
        putOp("provider", clinic, providerRow(group.id, { type: "practice", name: "Harbor Clinic" })),
        putOp("provider", dee, providerRow(group.id, { name: "Dee Marsh" })),
        placeOp(group.id, dee, clinic),
      ];
      expect(await outcomes(own, made)).toEqual(Array(3).fill("applied"));
      if (since === "an edit")
        await outcomes(clientFor(other.ctx.authUser), [patchOp("provider", dee, { specialty: "Neurology" })]);
      if (since === "another place") {
        const second = randomUUID();
        await outcomes(clientFor(owner.ctx.authUser), [
          putOp("provider", second, providerRow(group.id, { type: "practice", name: "Cedar Clinic" })),
          placeOp(group.id, dee, second),
        ]);
      }

      const gone = { name: "", deleted_at: "2026-11-17T21:00:00.000000Z" };
      const undo = [
        { id: dee, metadata: providerUndoAddManyMetadata(providerPlaceId(dee, clinic)) },
        { id: clinic, metadata: providerUndoAddManyMetadata() },
      ].map(({ id, metadata }) => ({ ...patchOp("provider", id, gone), metadata }));
      // The place a kept person is at is refused as any place in use is.
      expect((await outcomes(own, undo))[0]).toBe("applied");
      const left = async (id: string) => ok(await providerService.getById(owner.ctx, id))?.name ?? null;
      expect([await left(dee), await left(clinic)]).toEqual(
        since === "nothing" ? [null, null] : ["Dee Marsh", "Harbor Clinic"],
      );
    },
  );

  it("refuses a changed group, JSON that isn't, and viewers", async () => {
    const { owner, viewer, group } = await setup();
    const other = await setup();
    const id = randomUUID();
    await owner.api.sync.upload({ ops: [{ op: "PUT", table: "provider", id, data: providerRow(group.id) }] });

    const res = await owner.api.sync.upload({
      ops: [
        { op: "PATCH", table: "provider", id, data: { group_id: other.group.id } },
        { op: "PUT", table: "provider", id, data: providerRow(other.group.id) },
        { op: "PATCH", table: "provider", id, data: { phones: "{" } },
      ],
    });
    expect(res.results).toEqual([
      expect.objectContaining({ status: "rejected", code: "providerService:immutable" }),
      expect.objectContaining({ status: "rejected", code: "providerService:immutable" }),
      expect.objectContaining({ status: "rejected", code: "providerService:invalid" }),
    ]);

    const byViewer = await viewer.api.sync.upload({
      ops: [
        { op: "PUT", table: "provider", id: randomUUID(), data: providerRow(group.id) },
        { op: "PATCH", table: "provider", id, data: { name: "Nope" } },
        { op: "DELETE", table: "provider", id },
      ],
    });
    expect(byViewer.results.map((r) => (r.status === "rejected" ? r.code : r.status))).toEqual([
      "permissions:unauthorized",
      "permissions:unauthorized",
      "permissions:unauthorized",
    ]);
    expect(ok(await providerService.getById(owner.ctx, id))).toMatchObject({
      name: "Dr. Offline",
      groupId: group.id,
    });
  });
});

describe("sync.upload: a contact who is a member", () => {
  it("never takes who they are or their emergency place from a device, and refuses the delete", async () => {
    const { owner, viewer, group } = await setup();
    const id = randomUUID();
    const set = { member_user_id: viewer.user.id, emergency_rank: 1 };
    const row = providerRow(group.id, { type: "friend", emergency_rank: 1 });
    // Named on a create, any id but the member's own is refused.
    expect(
      await outcomes(owner.api, [putOp("provider", id, { ...row, member_user_id: viewer.user.id })]),
    ).toEqual(["providerService:notMembersContact"]);
    const both = [putOp("provider", id, row), patchOp("provider", id, set)];
    expect(await outcomes(owner.api, both)).toEqual(["applied", "applied"]);
    const stored = async () => ok(await providerService.getById(owner.ctx, id));
    expect(await stored()).toMatchObject({ memberUserId: null, emergencyRank: null });

    ok(
      await contactMemberService.link(owner.ctx, {
        groupId: group.id,
        contactId: id,
        userId: viewer.user.id,
      }),
    );
    expect(await outcomes(owner.api, [deleteOp("provider", id)])).toEqual(["providerService:linkedToMember"]);
    expect(await stored()).toMatchObject({ memberUserId: viewer.user.id, deletedAt: null });
  });

  it("takes the one the app makes for a member nobody saved, once from two devices, with their name alone", async () => {
    const { owner, viewer, group } = await setup();
    const id = memberContactId(group.id, viewer.user.id);
    const row = providerRow(group.id, { type: "person", name: "Vi", member_user_id: viewer.user.id });
    expect(await outcomes(viewer.api, [putOp("provider", id, row)])).toEqual(["permissions:unauthorized"]);
    expect(await outcomes(owner.api, [putOp("provider", id, row)])).toEqual(["applied"]);
    const second = putOp("provider", id, { ...row, name: "Someone else" });
    const note = putOp("note_document", id, { group_id: group.id, subject: "provider" });
    expect(await outcomes(owner.api, [second, note])).toEqual(["applied", "applied"]);
    expect(ok(await providerService.getById(owner.ctx, id))).toMatchObject({
      name: "Vi",
      type: "person",
      phones: [],
      website: null,
      memberUserId: viewer.user.id,
    });
  });

  it("refuses it for someone who isn't a member, and brings back one deleted while they were away", async () => {
    const { owner, viewer, group } = await setup();
    const outsider = await createUser("outsider");
    const contactFor = (userId: string) =>
      putOp("provider", memberContactId(group.id, userId), {
        ...providerRow(group.id, { type: "person", name: "Vi" }),
        member_user_id: userId,
      });
    expect(await outcomes(owner.api, [contactFor(outsider.user.id)])).toEqual([
      "providerService:notMembersContact",
    ]);

    const id = memberContactId(group.id, viewer.user.id);
    const restore = {
      ...patchOp("provider", id, { deleted_at: null, name: "Vi" }),
      metadata: MEMBER_CONTACT_METADATA,
    };
    const stored = async () => ok(await providerService.getById(owner.ctx, id, { includeDeleted: true }));
    expect(await outcomes(owner.api, [contactFor(viewer.user.id)])).toEqual(["applied"]);
    for (const again of [contactFor(viewer.user.id), restore]) {
      ok(await careGroupMemberService.leave(viewer.ctx, group.id));
      expect(await outcomes(owner.api, [deleteOp("provider", id)])).toEqual(["applied"]);
      expect(await outcomes(owner.api, [again])).toEqual(["providerService:notMembersContact"]);
      ok(
        await careGroupMemberModel.create({
          ...system,
          data: { groupId: group.id, userId: viewer.user.id, role: "viewer" },
        }),
      );
      expect(await outcomes(owner.api, [again])).toEqual(["applied"]);
      expect(await stored()).toMatchObject({ name: "Vi", deletedAt: null, memberUserId: viewer.user.id });
    }
  });
});

describe("sync.upload: an emergency contact", () => {
  it("is a caretaker's to give a to-do, and not to edit, move to a place or delete", async () => {
    const owner = await createUser("owner");
    const caretaker = await createUser("caretaker");
    const { group, recipient } = await createGroup(owner, [{ user: caretaker.user, role: "caretaker" }]);
    const api = clientFor(caretaker.ctx.authUser);
    const [id, clinic, todoId] = [randomUUID(), randomUUID(), randomUUID()];
    const rosa = { id, name: "Rosa Example", relationship: "Neighbor", phone: "555 010 4410" };
    ok(await emergencyListService.addPerson(owner.ctx, group.id, rosa));
    const place = { groupId: group.id, id: clinic, type: "practice", name: "Maple Clinic" } as const;
    ok(await providerService.create(owner.ctx, place));

    const edits = [
      patchOp("provider", id, { name: "Rosa E." }),
      placeOp(group.id, id, clinic),
      patchOp("provider", id, { deleted_at: "2026-11-17T21:00:00.000000Z" }),
    ];
    for (const edit of edits) expect(await outcomes(api, [edit])).toEqual(["permissions:unauthorized"]);
    const todo = putOp("todo", todoId, {
      group_id: group.id,
      recipient_id: recipient.id,
      title: "Water the ferns",
      contact_id: id,
    });
    expect(await outcomes(api, [todo])).toEqual(["applied"]);
    expect(ok(await providerService.getById(owner.ctx, id))).toMatchObject({ name: "Rosa Example" });
    // Theirs to edit again once off the list.
    ok(await emergencyListService.saveList(owner.ctx, group.id, { people: [] }));
    expect(await outcomes(api, edits.slice(0, 2))).toEqual(["applied", "applied"]);
  });
});

describe("sync.upload: a place's hours", () => {
  it("reach the group, a person's are refused, a new person kind drops them, and a delete clears them", async () => {
    const { owner, viewer, group } = await setup();
    const id = randomUUID();
    const place = providerRow(group.id, { type: "place", name: "Riverside Center", hours: "9 to 5" });
    expect(await upload(owner.api, [putOp("provider", id, place)])).toEqual([{ id, status: "applied" }]);
    expect(ok(await providerService.getById(viewer.ctx, id))).toMatchObject({
      type: "place",
      hours: "9 to 5",
    });

    const person = randomUUID();
    expect(
      await upload(owner.api, [putOp("provider", person, providerRow(group.id, { hours: "9 to 5" }))]),
    ).toEqual([expect.objectContaining({ status: "rejected", code: "providerService:invalid" })]);

    await upload(owner.api, [patchOp("provider", id, { type: "neighbor" })]);
    expect(ok(await providerService.getById(owner.ctx, id))?.hours).toBeNull();
    await upload(owner.api, [patchOp("provider", id, { type: "practice", hours: "10 to 4" })]);
    expect(ok(await providerService.getById(owner.ctx, id))?.hours).toBe("10 to 4");
    await upload(owner.api, [patchOp("provider", id, { deleted_at: "2026-11-17T21:00:00.000000Z" })]);
    expect(ok(await providerService.getById(owner.ctx, id, { includeDeleted: true }))?.hours).toBeNull();
  });
});

describe("sync.upload: provider_place", () => {
  const placesSetup = async () => {
    const owner = await createUser("owner");
    const caretaker = await createUser("caretaker");
    const viewer = await createUser("viewer");
    const { group } = await createGroup(owner, [
      { user: caretaker.user, role: "caretaker" },
      { user: viewer.user, role: "viewer" },
    ]);
    const [doctor, clinic, annex] = [randomUUID(), randomUUID(), randomUUID()];
    const api = clientFor(owner.ctx.authUser);
    const made = [
      putOp("provider", clinic, providerRow(group.id, { type: "practice", name: "Harbor Clinic" })),
      putOp("provider", annex, providerRow(group.id, { type: "practice", name: "Harbor Annex" })),
      putOp("provider", doctor, providerRow(group.id)),
    ];
    expect(await outcomes(api, made)).toEqual(Array(3).fill("applied"));
    const places = async () => {
      const all = ok(await providerService.list(viewer.ctx, { groupId: group.id })).data;
      const found = ok(await providerPlaceService.placesOf(viewer.ctx, group.id, all));
      return (found.get(doctor) ?? []).map((p) => p.id).sort();
    };
    return { owner, caretaker, viewer, group, api, doctor, clinic, annex, places };
  };

  it("makes one row when two devices link the same pair, and unlinks it, replayed safely", async () => {
    const { caretaker, viewer, group, api, doctor, clinic, annex, places } = await placesSetup();
    const link = placeOp(group.id, doctor, clinic);
    expect(await outcomes(api, [link, placeOp(group.id, doctor, annex)])).toEqual(["applied", "applied"]);
    expect(await outcomes(clientFor(caretaker.ctx.authUser), [link])).toEqual(["applied"]);
    expect(await places()).toEqual([clinic, annex].sort());

    const off = deleteOp("provider_place", link.id);
    expect(await outcomes(clientFor(viewer.ctx.authUser), [off])).toEqual(["permissions:unauthorized"]);
    expect(await outcomes(api, [off, off])).toEqual(["applied", "applied"]);
    expect(await places()).toEqual([annex]);
  });

  it("lands an older app's save that names an office, and changes no place", async () => {
    const { group, api, doctor, clinic, annex, places } = await placesSetup();
    expect(await outcomes(api, [placeOp(group.id, doctor, clinic)])).toEqual(["applied"]);
    const old = patchOp("provider", doctor, { specialty: "Geriatrics", practice_id: annex });
    const added = putOp("provider", randomUUID(), providerRow(group.id, { practice_id: annex }));
    expect(await outcomes(api, [old, added])).toEqual(["applied", "applied"]);
    expect(ok(await providerService.getById(system, doctor))).toMatchObject({
      specialty: "Geriatrics",
      practiceId: null,
    });
    expect(await places()).toEqual([clinic]);
  });
});

describe("sync.upload: timeline_entry_provider", () => {
  it("links offline: an event, a new provider and the link in one batch, replayed safely", async () => {
    const { owner, viewer, group, recipient } = await setup();
    const entryId = randomUUID();
    const providerId = randomUUID();
    const linkId = entryProviderId(entryId, providerId);
    const ops = [
      { op: "PUT" as const, table: "timeline_entry", id: entryId, data: eventRow(group.id, recipient.id) },
      { op: "PUT" as const, table: "provider", id: providerId, data: providerRow(group.id) },
      {
        op: "PUT" as const,
        table: "timeline_entry_provider",
        id: linkId,
        data: { group_id: group.id, entry_id: entryId, provider_id: providerId },
      },
    ];
    expect((await upload(owner.api, ops)).map((r) => r.status)).toEqual(["applied", "applied", "applied"]);
    expect((await upload(owner.api, ops)).map((r) => r.status)).toEqual(["applied", "applied", "applied"]);
    const links = ok(await entryProviderService.listForEntry(viewer.ctx, entryId));
    expect(links.data).toEqual([
      expect.objectContaining({ id: linkId, providerId, createdBy: owner.user.id }),
    ]);
  });

  it("unlinks with a DELETE, replayable, and refuses a PATCH", async () => {
    const { owner, group } = await setup();
    const entry = ok(
      await timelineEntryService.create(owner.ctx, {
        groupId: group.id,
        kind: "note",
        occurredAt: "2026-11-17T12:00:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    );
    const provider = ok(
      await providerService.create(owner.ctx, { groupId: group.id, type: "pharmacy", name: "Rx" }),
    );
    const linkId = entryProviderId(entry!.id, provider!.id);
    const data = { group_id: group.id, entry_id: entry!.id, provider_id: provider!.id };

    const res = await owner.api.sync.upload({
      ops: [
        { op: "PUT", table: "timeline_entry_provider", id: linkId, data },
        { op: "PATCH", table: "timeline_entry_provider", id: linkId, data: { provider_id: randomUUID() } },
        { op: "DELETE", table: "timeline_entry_provider", id: linkId },
        { op: "DELETE", table: "timeline_entry_provider", id: linkId },
      ],
    });
    expect(res.results).toEqual([
      { id: linkId, status: "applied" },
      expect.objectContaining({ status: "rejected", code: "sync:readOnlyTable" }),
      { id: linkId, status: "applied" },
      { id: linkId, status: "applied" },
    ]);
    expect(ok(await entryProviderService.listForEntry(owner.ctx, entry!.id)).count).toBe(0);
  });

  it("refuses viewers' links", async () => {
    const { owner, viewer, group, recipient } = await setup();
    const entryId = randomUUID();
    await upload(owner.api, [putOp("timeline_entry", entryId, eventRow(group.id, recipient.id))]);
    const provider = ok(
      await providerService.create(owner.ctx, { groupId: group.id, type: "pharmacy", name: "Rx" }),
    )!;
    const link = putOp("timeline_entry_provider", entryProviderId(entryId, provider.id), {
      group_id: group.id,
      entry_id: entryId,
      provider_id: provider.id,
    });
    expect(await outcomes(viewer.api, [link])).toEqual(["permissions:unauthorized"]);
  });

  it("makes one link when two members' devices link the same pair (one offline): the first upload's", async () => {
    const owner = await createUser("owner");
    const caretaker = await createUser("caretaker");
    const { group } = await createGroup(owner, [{ user: caretaker.user, role: "caretaker" }]);
    const ownerApi = clientFor(owner.ctx.authUser);
    const caretakerApi = clientFor(caretaker.ctx.authUser);
    const entry = ok(
      await timelineEntryService.create(owner.ctx, {
        groupId: group.id,
        kind: "event",
        title: "Clinic visit",
        occurredAt: "2026-11-17T12:00:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    );
    const provider = ok(
      await providerService.create(owner.ctx, { groupId: group.id, type: "practice", name: "Clinic" }),
    );
    // Each device derives the same id from the pair; the offline one uploads second.
    const linkOp = {
      op: "PUT" as const,
      table: "timeline_entry_provider",
      id: entryProviderId(entry!.id, provider!.id),
      data: { group_id: group.id, entry_id: entry!.id, provider_id: provider!.id },
    };
    expect((await upload(ownerApi, [linkOp]))[0]?.status).toBe("applied");
    expect((await upload(caretakerApi, [linkOp]))[0]?.status).toBe("applied");
    const links = ok(await entryProviderService.listForEntry(owner.ctx, entry!.id));
    expect(links.data).toEqual([
      expect.objectContaining({ id: linkOp.id, providerId: provider!.id, createdBy: owner.user.id }),
    ]);
  });
});

describe("sync.upload: provider notes", () => {
  it("creates a provider's live document from a device, with its edits", async () => {
    const { owner, viewer, group } = await setup();
    const providerId = randomUUID();
    const ydoc = newYDoc();
    const res = await owner.api.sync.upload({
      ops: [
        { op: "PUT", table: "provider", id: providerId, data: providerRow(group.id) },
        {
          op: "PUT",
          table: "note_document",
          id: providerId,
          data: { group_id: group.id, subject: "provider", provider_id: providerId, entry_id: null },
        },
        {
          op: "PUT",
          table: "note_update",
          id: randomUUID(),
          data: { group_id: group.id, document_id: providerId, data: typeParagraph(ydoc, "Ask for Rosa") },
        },
      ],
    });
    expect(res.results.map((r) => r.status)).toEqual(["applied", "applied", "applied"]);
    expect(ok(await noteDocumentService.getById(viewer.ctx, providerId))).toMatchObject({
      subject: "provider",
      providerId,
    });
    expect(ok(await noteDocumentService.currentText(viewer.ctx, providerId))).toBe("Ask for Rosa");
  });

  it("refuses a subject that isn't one", async () => {
    const { owner, group } = await setup();
    const res = await owner.api.sync.upload({
      ops: [
        {
          op: "PUT",
          table: "note_document",
          id: randomUUID(),
          data: { group_id: group.id, subject: "user" },
        },
      ],
    });
    expect(res.results[0]).toMatchObject({ status: "rejected", code: "noteDocumentService:invalid" });
  });
});

describe("sync.upload: an import from another group (B-48)", () => {
  // A device's import writes ordinary provider creates in the target group,
  // a copied practice before its clinician, and nothing in the source. The
  // importer is a caretaker in the target and only a viewer in the source.
  const importSetup = async () => {
    const importer = await createUser("importer");
    const sourceOwner = await createUser("source-owner");
    const targetOwner = await createUser("target-owner");
    const source = await createGroup(sourceOwner, [{ user: importer.user, role: "viewer" }]);
    const target = await createGroup(targetOwner, [{ user: importer.user, role: "caretaker" }]);
    return { importer: { ...importer, api: clientFor(importer.ctx.authUser) }, source, target };
  };

  /** A copied practice and its clinician, as `importProviders` queues them. */
  const importOps = (groupId: string) => {
    const practiceId = randomUUID();
    const clinicianId = randomUUID();
    return {
      practiceId,
      clinicianId,
      ops: [
        {
          op: "PUT" as const,
          table: "provider",
          id: practiceId,
          data: providerRow(groupId, { type: "practice", name: "Harbor Clinic", specialty: "Geriatrics" }),
        },
        {
          op: "PUT" as const,
          table: "provider",
          id: clinicianId,
          data: providerRow(groupId, { name: "Dr. Nia Okafor" }),
        },
        placeOp(groupId, clinicianId, practiceId),
      ],
    };
  };

  it("uploads an offline import of a clinician and its copied practice in one batch, and replays safely", async () => {
    const { importer, source, target } = await importSetup();
    const { practiceId, clinicianId, ops } = importOps(target.group.id);

    const res = await importer.api.sync.upload({ ops });
    expect(res.results).toEqual([
      { id: practiceId, status: "applied" },
      { id: clinicianId, status: "applied" },
      { id: providerPlaceId(clinicianId, practiceId), status: "applied" },
    ]);
    expect(ok(await providerService.getById(importer.ctx, clinicianId))).toMatchObject({
      groupId: target.group.id,
      name: "Dr. Nia Okafor",
      isPrimary: false,
      createdBy: importer.user.id,
    });
    expect(ok(await providerService.getById(importer.ctx, practiceId))).toMatchObject({
      type: "practice",
      name: "Harbor Clinic",
    });
    expect((await upload(importer.api, ops)).every((r) => r.status === "applied")).toBe(true);
    // Nothing in the source group changed.
    expect(ok(await providerService.list(importer.ctx, { groupId: source.group.id }))).toMatchObject({
      count: 0,
    });
  });

  it("refuses an import into a group where the uploader is a viewer", async () => {
    const { importer, source } = await importSetup();
    const { practiceId, clinicianId, ops } = importOps(source.group.id);

    const res = await importer.api.sync.upload({ ops });
    // Both are refused; the link then names a provider that isn't there.
    expect(res.results.map((r) => (r.status === "rejected" ? r.code : r.status))).toEqual([
      "permissions:unauthorized",
      "permissions:unauthorized",
      "providerPlaceService:providerNotFound",
    ]);
    expect(await providerService.getById(importer.ctx, practiceId)).toBeNull();
    expect(await providerService.getById(importer.ctx, clinicianId)).toBeNull();
  });
});
