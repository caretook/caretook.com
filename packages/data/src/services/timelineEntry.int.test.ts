import type { TimelineEntryCreateInput, Tx } from "../db";

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createGroup, createWorld, newYDoc, ok, system, typeParagraph } from "../../test/fixtures";
import { racing } from "../../test/racing";
import { SYSTEM_USER } from "../constants";
import { getDb, withTransaction } from "../db";
import { careGroupSchema, doseDuplicateUploadSchema, symptomTypeId, userSchema } from "../db/schema";
import { isError, newError } from "../errors";
import { noteUpdateModel, timelineEntryMemberModel, timelineEntryModel } from "../models";
import {
  careGroupService,
  careRecipientService,
  medicationService,
  noteDocumentService,
  symptomTypeService,
  timelineEntryService,
} from ".";

// Every test builds its own group and users, so tests never depend on each other.

const ROLES = ["owner", "admin", "caretaker", "viewer"] as const;
const WRITERS = ["owner", "admin", "caretaker"] as const;

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

const setup = async () => {
  const { u, group, recipient } = await createWorld({ extras: ["outsider", "staff"] });
  const note = (overrides: Partial<TimelineEntryCreateInput> = {}) =>
    ({
      groupId: group.id,
      kind: "note",
      title: "Ate lunch",
      occurredAt: "2026-11-17T12:00:00.000Z",
      timeZone: "America/Los_Angeles",
      ...overrides,
    }) as TimelineEntryCreateInput;
  const addNote = async (overrides: Partial<TimelineEntryCreateInput> = {}) => {
    const entry = ok(await timelineEntryService.create(u.caretaker.ctx, note(overrides)));
    if (!entry) throw new Error("entry not readable");
    return entry;
  };
  return { u, group, recipient, note, addNote };
};

describe("reading", () => {
  it("shows entries to every member, and nobody else", async () => {
    const { u, group, addNote } = await setup();
    const entry = await addNote();

    for (const role of ROLES) {
      expect(await timelineEntryService.getById(u[role].ctx, entry.id)).toMatchObject({ id: entry.id });
      const page = ok(await timelineEntryService.list(u[role].ctx, { groupId: group.id }));
      expect(page.data.map((e) => e.id)).toEqual([entry.id]);
    }
    for (const role of ["outsider", "staff"] as const) {
      expect(await timelineEntryService.getById(u[role].ctx, entry.id)).toBeNull();
      expect(ok(await timelineEntryService.list(u[role].ctx, { groupId: group.id })).data).toEqual([]);
    }
  });

  it("reads a note's whole text while its last updates wait for compaction (B-312)", async () => {
    const { u, group, addNote } = await setup();
    const entry = await addNote({ title: null });
    ok(await noteDocumentService.create(u.caretaker.ctx, { id: entry.id, groupId: group.id }));
    const ydoc = newYDoc();
    const append = async (line: string) =>
      ok(
        await noteDocumentService.appendUpdate(u.caretaker.ctx, {
          id: randomUUID(),
          groupId: group.id,
          documentId: entry.id,
          data: typeParagraph(ydoc, line),
        }),
      );
    // One line compacted, then a few typed in a short session that never reached a compaction.
    await append("Ate lunch");
    ok(await noteDocumentService.compact(entry.id));
    for (const line of ["Napped after", "Walked to the park"]) await append(line);
    const pending = ok(
      await noteUpdateModel.list({ ...system, filter: { documentId: { type: "eq", value: entry.id } } }),
    );
    expect(pending.data).toHaveLength(2);

    const text = "Ate lunch\nNapped after\nWalked to the park";
    for (const role of ROLES) {
      const page = ok(await timelineEntryService.list(u[role].ctx, { groupId: group.id }));
      expect(page.data.map((e) => e.body)).toEqual([text]);
      expect(await timelineEntryService.getById(u[role].ctx, entry.id)).toMatchObject({ body: text });
    }
    // A caller that reads no text leaves it out.
    const bare = { groupId: group.id, skipDocumentText: true };
    expect(ok(await timelineEntryService.list(u.viewer.ctx, bare)).data.map((e) => e.body)).toEqual([null]);
    // Reading changes nothing: the updates still wait for the upload path's compaction.
    const after = ok(
      await noteUpdateModel.list({ ...system, filter: { documentId: { type: "eq", value: entry.id } } }),
    );
    expect(after.data).toHaveLength(2);
  });

  it("rejects unauthenticated callers", async () => {
    const { group } = await setup();
    expect(codeOf(await timelineEntryService.list({ authUser: null }, { groupId: group.id }))).toBe(
      "permissions:unauthenticated",
    );
  });
});

describe("creating", () => {
  it("lets writers add entries, but not viewers or outsiders", async () => {
    const { u, recipient, note } = await setup();
    for (const role of WRITERS) {
      const entry = ok(await timelineEntryService.create(u[role].ctx, note()));
      expect(entry).toMatchObject({ recipientId: recipient.id, createdBy: u[role].user.id, deletedAt: null });
    }
    for (const role of ["viewer", "outsider", "staff"] as const) {
      expect(codeOf(await timelineEntryService.create(u[role].ctx, note()))).toBe("permissions:unauthorized");
    }
    expect(codeOf(await timelineEntryService.create({ authUser: null }, note()))).toBe(
      "permissions:unauthenticated",
    );
  });

  it("keeps a client-supplied id (offline clients generate their own)", async () => {
    const { addNote } = await setup();
    const id = crypto.randomUUID();
    expect((await addNote({ id })).id).toBe(id);
  });

  it("only accepts a recipient from the entry's group", async () => {
    const { u, recipient, note } = await setup();
    const other = await createGroup(u.caretaker);

    expect(
      codeOf(await timelineEntryService.create(u.caretaker.ctx, note({ recipientId: other.recipient.id }))),
    ).toBe("timelineEntryService:recipientNotInGroup");
    expect(
      ok(await timelineEntryService.create(u.caretaker.ctx, note({ recipientId: recipient.id }))),
    ).toMatchObject({ recipientId: recipient.id });
  });

  it("explains when the group has no recipient yet", async () => {
    const { u, note } = await setup();
    const { group } = ok(await careGroupService.create(u.caretaker.ctx, { name: "No recipient" }));
    expect(codeOf(await timelineEntryService.create(u.caretaker.ctx, note({ groupId: group!.id })))).toBe(
      "timelineEntryService:noRecipient",
    );
  });

  it("validates content per kind", async () => {
    const { u, note } = await setup();
    const invalid = [
      note({ body: "Ate lunch" }), // a note's text is its document, not a body
      note({ kind: "event", title: " " }), // an event needs a title
      note({ kind: "symptom", body: "x" }), // a symptom needs details.name
      note({ kind: "symptom", details: { name: "Pain", severity: 11 } }),
      note({ kind: "symptom", details: { name: "Pain", extra: true } as never }),
      note({ details: { name: "Pain" } }), // notes have no details
      note({ timeZone: "Mars/Olympus_Mons" }),
      note({ occurredAt: "yesterday" }),
      note({ kind: "appointment" as never }),
    ];
    for (const input of invalid) {
      expect(codeOf(await timelineEntryService.create(u.caretaker.ctx, input))).toBe(
        "timelineEntryService:invalid",
      );
    }

    expect(
      ok(
        await timelineEntryService.create(
          u.caretaker.ctx,
          note({ kind: "symptom", body: undefined, details: { name: " Knee pain ", severity: 0 } }),
        ),
      ),
    ).toMatchObject({ kind: "symptom", details: { name: "Knee pain", severity: 0 } });
  });

  it("can't create an entry that's already deleted", async () => {
    const { u, recipient, group } = await setup();
    const res = await timelineEntryModel.create({
      ...u.caretaker.ctx,
      data: {
        groupId: group.id,
        recipientId: recipient.id,
        kind: "note",
        body: "x",
        occurredAt: "2026-11-17T12:00:00.000Z",
        timeZone: "UTC",
        deletedAt: "2026-11-17T12:00:00.000Z",
      },
    });
    expect(codeOf(res)).toBe("permissions:fieldUnauthorized");
  });
});

describe("updating", () => {
  it("lets any writer edit any entry, but not viewers or outsiders", async () => {
    const { u, addNote } = await setup();
    const entry = await addNote(); // written by the caretaker

    for (const role of ["owner", "admin"] as const) {
      const updated = ok(
        await timelineEntryService.update(u[role].ctx, entry.id, { title: `Edited by ${role}` }),
      );
      expect(updated).toMatchObject({ title: `Edited by ${role}`, updatedBy: u[role].user.id });
    }
    expect(codeOf(await timelineEntryService.update(u.viewer.ctx, entry.id, { title: "x" }))).toBe(
      "permissions:unauthorized",
    );
    expect(codeOf(await timelineEntryService.update(u.outsider.ctx, entry.id, { title: "x" }))).toBe(
      "timelineEntryService:notFound",
    );
  });

  it("never changes the group, recipient or kind", async () => {
    const { u, addNote } = await setup();
    const entry = await addNote();
    const other = await createGroup(u.caretaker);

    for (const patch of [
      { kind: "event" },
      { groupId: other.group.id },
      { recipientId: other.recipient.id },
    ]) {
      expect(codeOf(await timelineEntryService.update(u.caretaker.ctx, entry.id, patch as never))).toBe(
        "timelineEntryService:invalid",
      );
    }
    // The model layer refuses too, for callers that skip the service.
    expect(
      codeOf(
        await timelineEntryModel.update({
          ...u.caretaker.ctx,
          filter: { id: { type: "eq", value: entry.id } },
          data: { groupId: other.group.id },
        }),
      ),
    ).toBe("permissions:fieldUnauthorized");
  });

  it("keeps the merged entry valid for its kind", async () => {
    const { u, addNote } = await setup();
    const note = await addNote();
    expect(codeOf(await timelineEntryService.update(u.caretaker.ctx, note.id, { body: "Ate lunch" }))).toBe(
      "timelineEntryService:invalid",
    );
    expect(
      codeOf(await timelineEntryService.update(u.caretaker.ctx, note.id, { details: { name: "Pain" } })),
    ).toBe("timelineEntryService:invalid");

    const symptom = await addNote({
      kind: "symptom",
      body: undefined,
      details: { name: "Pain", severity: 2 },
    });
    expect(
      codeOf(
        await timelineEntryService.update(u.caretaker.ctx, symptom.id, {
          details: { name: "Pain", severity: 11 },
        }),
      ),
    ).toBe("timelineEntryService:invalid");
    expect(
      ok(
        await timelineEntryService.update(u.caretaker.ctx, symptom.id, {
          details: { name: "Pain", severity: 5 },
          occurredAt: "2026-11-16T08:30:00-08:00",
        }),
      ),
    ).toMatchObject({ details: { name: "Pain", severity: 5 } });
  });
});

describe("two changes to one entry at once", () => {
  const event = { kind: "event", title: "Checkup" } as const;

  it("keeps a place filled while another field is edited (B-2518)", async () => {
    const { u, addNote } = await setup();
    const { id } = await addNote(event);
    const { first, second } = await racing(
      (tx) => timelineEntryService.fillPlace({ ...u.admin.ctx, tx }, id, "12 Elm St"),
      () => timelineEntryService.update(u.caretaker.ctx, id, { title: "Yearly checkup" }),
    );
    ok(first);
    expect(ok(second)).toMatchObject({ title: "Yearly checkup", place: "12 Elm St" });
  });

  it("keeps both of two edits of different fields", async () => {
    const { u, addNote } = await setup();
    const { id } = await addNote(event);
    const { first, second } = await racing(
      (tx) => timelineEntryService.update({ ...u.admin.ctx, tx }, id, { place: "12 Elm St" }),
      () => timelineEntryService.update(u.caretaker.ctx, id, { title: "Yearly checkup" }),
    );
    ok(first);
    expect(ok(second)).toMatchObject({ title: "Yearly checkup", place: "12 Elm St" });
  });

  it("finds nothing to edit when the entry was deleted while it waited", async () => {
    const { u, addNote } = await setup();
    const { id } = await addNote(event);
    const { first, second } = await racing(
      (tx) => timelineEntryService.remove({ ...u.admin.ctx, tx }, id),
      () => timelineEntryService.update(u.caretaker.ctx, id, { title: "Yearly checkup" }),
    );
    ok(first);
    expect(codeOf(second)).toBe("timelineEntryService:notFound");
  });

  it("never waits on an entry the actor can't see (B-2519)", async () => {
    const { u, addNote } = await setup();
    const { id } = await addNote(event);
    /** `write` as an outsider, failing rather than waiting for a lock. */
    const asOutsider = (write: (ctx: typeof u.outsider.ctx & { tx: Tx }) => Promise<unknown>) =>
      withTransaction(async (tx) => {
        await tx.execute(sql`SET LOCAL lock_timeout = '500ms'`);
        return write({ ...u.outsider.ctx, tx });
      });
    const codes = await withTransaction(async (tx) => {
      ok(await timelineEntryMemberModel.lockEntryForClaim(id, tx));
      return [
        codeOf(await asOutsider((ctx) => timelineEntryService.fillPlace(ctx, id, "12 Elm St"))),
        codeOf(await asOutsider((ctx) => timelineEntryService.update(ctx, id, { title: "Mine" }))),
      ];
    });
    expect(codes).toEqual(["timelineEntryService:notFound", "timelineEntryService:notFound"]);
  });

  it("holds no symptom entry while it waits for the catalog, which a replace locks first", async () => {
    const { u, group, addNote } = await setup();
    const { id } = await addNote({
      kind: "symptom",
      title: null,
      details: { name: "Nauseous", severity: 3 },
    });
    const [from, to] = [symptomTypeId(group.id, "Nauseous"), symptomTypeId(group.id, "Nausea")];
    const { first, second } = await racing(
      (tx) => symptomTypeService.lockCatalog(tx, group.id, "exclusive"),
      () => timelineEntryService.update(u.caretaker.ctx, id, { details: { name: "Nauseous", severity: 5 } }),
      async (tx) =>
        ok(
          await symptomTypeService.replace(
            { ...u.owner.ctx, tx },
            { groupId: group.id, id: from, replacementId: to },
          ),
        ),
    );
    ok(first);
    expect(ok(second)).toMatchObject({ symptomTypeId: to, details: { name: "Nausea", severity: 5 } });
  });
});

describe("future dates", () => {
  const ahead = (ms: number) => new Date(Date.now() + ms).toISOString();
  const DAY = 86_400_000;

  it("refuses a note ahead on create, with the message on occurredAt", async () => {
    const { u, note } = await setup();
    const res = await timelineEntryService.create(u.caretaker.ctx, note({ occurredAt: ahead(DAY) }));
    expect(codeOf(res)).toBe("timelineEntryService:invalid");
    expect(JSON.stringify((res as { meta?: unknown }).meta)).toContain("Can't be in the future");
    // Within the server's hour of skew, a note is fine.
    ok(await timelineEntryService.create(u.caretaker.ctx, note({ occurredAt: ahead(30 * 60_000) })));
  });

  it("refuses moving a note's time ahead, and lets an event go ahead", async () => {
    const { u, addNote } = await setup();
    const entry = await addNote();
    expect(
      codeOf(await timelineEntryService.update(u.caretaker.ctx, entry.id, { occurredAt: ahead(DAY) })),
    ).toBe("timelineEntryService:invalid");
    const event = await addNote({ kind: "event", title: "Eye exam", occurredAt: ahead(7 * DAY) });
    ok(await timelineEntryService.update(u.caretaker.ctx, event.id, { occurredAt: ahead(8 * DAY) }));
  });

  it("keeps a stored future note editable while its time doesn't move", async () => {
    const { u, group, recipient } = await setup();
    const occurredAt = ahead(3 * DAY);
    const stored = ok(
      await timelineEntryModel.create({
        ...system,
        data: {
          groupId: group.id,
          recipientId: recipient.id,
          kind: "note",
          title: "Call the pharmacy",
          occurredAt,
          timeZone: "America/Los_Angeles",
        },
      }),
    )!;
    expect(
      ok(await timelineEntryService.update(u.caretaker.ctx, stored.id, { title: "Call the pharmacy today" })),
    ).toMatchObject({ title: "Call the pharmacy today" });
    expect(
      codeOf(await timelineEntryService.update(u.caretaker.ctx, stored.id, { occurredAt: ahead(4 * DAY) })),
    ).toBe("timelineEntryService:invalid");
  });
});

describe("vitals", () => {
  const readings = [
    { type: "bloodPressure", systolic: 128, diastolic: 82 },
    { type: "heartRate", value: 71 },
  ] as const;

  it("stores a sitting's readings, and lets a writer change them", async () => {
    const { u, addNote } = await setup();
    const vital = await addNote({ kind: "vital", body: undefined, details: { readings: [...readings] } });
    expect(vital).toMatchObject({ kind: "vital", details: { readings } });

    const updated = ok(
      await timelineEntryService.update(u.admin.ctx, vital.id, {
        details: { readings: [{ type: "temperature", value: 38.1 }] },
      }),
    );
    expect(updated).toMatchObject({ details: { readings: [{ type: "temperature", value: 38.1 }] } });
  });

  it("rejects impossible values, no readings, or symptom details", async () => {
    const { u, note, addNote } = await setup();
    const bad = (details: unknown) =>
      timelineEntryService.create(
        u.caretaker.ctx,
        note({ kind: "vital", body: undefined, details } as never),
      );
    expect(codeOf(await bad({ readings: [{ type: "heartRate", value: 999 }] }))).toBe(
      "timelineEntryService:invalid",
    );
    expect(codeOf(await bad({ readings: [] }))).toBe("timelineEntryService:invalid");
    expect(codeOf(await bad({ name: "Pain" }))).toBe("timelineEntryService:invalid");

    const vital = await addNote({ kind: "vital", body: undefined, details: { readings: [...readings] } });
    expect(
      codeOf(await timelineEntryService.update(u.caretaker.ctx, vital.id, { details: { name: "Pain" } })),
    ).toBe("timelineEntryService:invalid");
    expect(codeOf(await timelineEntryService.update(u.caretaker.ctx, vital.id, { details: null }))).toBe(
      "timelineEntryService:invalid",
    );
  });

  it("is read-only for viewers", async () => {
    const { u, note } = await setup();
    const input = note({ kind: "vital", body: undefined, details: { readings: [...readings] } } as never);
    expect(codeOf(await timelineEntryService.create(u.viewer.ctx, input))).toBe("permissions:unauthorized");
  });
});

describe("deleting", () => {
  it("soft-deletes for writers: hidden by default, visible on request", async () => {
    const { u, group, addNote } = await setup();
    for (const role of WRITERS) {
      const entry = await addNote();
      expect(ok(await timelineEntryService.remove(u[role].ctx, entry.id))).toEqual({ ids: [entry.id] });

      expect(await timelineEntryService.getById(u.viewer.ctx, entry.id)).toBeNull();
      expect(ok(await timelineEntryService.list(u.viewer.ctx, { groupId: group.id })).data).toEqual([]);

      const deleted = ok(
        await timelineEntryService.getById(u.viewer.ctx, entry.id, { includeDeleted: true }),
      );
      expect(deleted).toMatchObject({ id: entry.id, updatedBy: u[role].user.id });
      expect(deleted?.deletedAt).toBeTruthy();
    }
  });

  it("won't delete for viewers or outsiders, or delete twice", async () => {
    const { u, addNote } = await setup();
    const entry = await addNote();
    // A viewer sees it, so is refused; outsiders learn nothing.
    expect(codeOf(await timelineEntryService.remove(u.viewer.ctx, entry.id))).toBe(
      "permissions:unauthorized",
    );
    for (const role of ["outsider", "staff"] as const) {
      expect(codeOf(await timelineEntryService.remove(u[role].ctx, entry.id))).toBe(
        "timelineEntryService:notFound",
      );
    }
    ok(await timelineEntryService.remove(u.caretaker.ctx, entry.id));
    expect(codeOf(await timelineEntryService.remove(u.caretaker.ctx, entry.id))).toBe(
      "timelineEntryService:notFound",
    );
  });

  it("can't edit a deleted entry", async () => {
    const { u, addNote } = await setup();
    const entry = await addNote();
    ok(await timelineEntryService.remove(u.caretaker.ctx, entry.id));
    expect(codeOf(await timelineEntryService.update(u.caretaker.ctx, entry.id, { title: "x" }))).toBe(
      "timelineEntryService:notFound",
    );
  });

  it("only lets the system purge", async () => {
    const { u, addNote } = await setup();
    const entry = await addNote();
    const byId = { filter: { id: { type: "eq", value: entry.id } } } as const;

    expect(codeOf(await timelineEntryModel.purge({ ...u.owner.ctx, ...byId }))).toBe(
      "permissions:unauthorized",
    );
    expect(ok(await timelineEntryModel.purge({ ...system, ...byId }))).toEqual({ ids: [entry.id] });
    expect(await timelineEntryService.getById(system, entry.id, { includeDeleted: true })).toBeNull();
  });

  it("keeps a recipient with entries from being deleted, but group deletion cascades", async () => {
    const { u, group, recipient, addNote } = await setup();
    const entry = await addNote();

    expect(
      isError(
        await careRecipientService.remove(u.owner.ctx, {
          filter: { id: { type: "eq", value: recipient.id } },
        }),
      ),
    ).toBe(true);

    ok(await careGroupService.remove(u.owner.ctx, { groupId: group.id, confirmName: group.name }));
    expect(await timelineEntryService.getById(system, entry.id, { includeDeleted: true })).toBeNull();
  });
});

describe("listing", () => {
  const hour = (h: number) => `2026-11-17T${String(h).padStart(2, "0")}:00:00.000Z`;

  it("pages newest first with a stable cursor, ties broken by id", async () => {
    const { u, group, addNote } = await setup();
    // Two entries share 10:00 to exercise the id tiebreak.
    for (const h of [8, 9, 10, 10, 11]) await addNote({ occurredAt: hour(h) });

    const seen: { id: string; occurredAt: string }[] = [];
    let cursor: string | null = null;
    do {
      const page: { data: typeof seen; nextCursor: string | null } = ok(
        await timelineEntryService.list(u.viewer.ctx, { groupId: group.id, limit: 2, cursor }),
      );
      expect(page.data.length).toBeLessThanOrEqual(2);
      seen.push(...page.data);
      cursor = page.nextCursor;
    } while (cursor);

    expect(seen).toHaveLength(5);
    expect(new Set(seen.map((e) => e.id)).size).toBe(5);
    const times = seen.map((e) => new Date(e.occurredAt).getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
    const tied = seen.filter((e) => new Date(e.occurredAt).toISOString() === hour(10)).map((e) => e.id);
    expect(tied).toEqual([...tied].sort().reverse());
  });

  it("doesn't skip older entries added between page loads", async () => {
    const { u, group, addNote } = await setup();
    for (const h of [9, 10, 11]) await addNote({ occurredAt: hour(h) });

    const first = ok(await timelineEntryService.list(u.viewer.ctx, { groupId: group.id, limit: 2 }));
    const late = await addNote({ occurredAt: hour(8) }); // an offline device catches up
    const second = ok(
      await timelineEntryService.list(u.viewer.ctx, {
        groupId: group.id,
        limit: 2,
        cursor: first.nextCursor,
      }),
    );
    expect(second.data.map((e) => e.id)).toContain(late.id);
    expect(second.data).toHaveLength(2);
  });

  it("filters by kind and time range", async () => {
    const { u, group, addNote } = await setup();
    await addNote({ occurredAt: hour(8) });
    const symptom = await addNote({
      occurredAt: hour(9),
      kind: "symptom",
      body: undefined,
      details: { name: "Pain" },
    });
    const event = await addNote({ occurredAt: hour(10), kind: "event", title: "Visit" });

    const ids = async (opts: Parameters<typeof timelineEntryService.list>[1]) =>
      ok(await timelineEntryService.list(u.viewer.ctx, opts)).data.map((e) => e.id);

    expect(await ids({ groupId: group.id, kinds: ["symptom", "event"] })).toEqual([event.id, symptom.id]);
    expect(await ids({ groupId: group.id, from: hour(9), to: hour(10) })).toEqual([symptom.id]);
  });

  it("rejects a malformed cursor", async () => {
    const { u, group } = await setup();
    for (const cursor of ["not-a-cursor", Buffer.from('["x","y"]').toString("base64url")]) {
      expect(codeOf(await timelineEntryService.list(u.viewer.ctx, { groupId: group.id, cursor }))).toBe(
        "timelineEntryModel:badCursor",
      );
    }
  });
});

describe("latest vitals", () => {
  const vital = (occurredAt: string, readings: unknown[]) =>
    ({ kind: "vital", body: undefined, occurredAt, details: { readings } }) as never;

  it("returns the newest reading of each type, skipping deleted entries", async () => {
    const { u, group, addNote } = await setup();
    await addNote(
      vital("2026-11-15T08:00:00.000Z", [
        { type: "heartRate", value: 60 },
        { type: "spo2", value: 97 },
      ]),
    );
    const newer = await addNote(vital("2026-11-16T08:00:00.000Z", [{ type: "heartRate", value: 70 }]));
    const deleted = await addNote(vital("2026-11-17T08:00:00.000Z", [{ type: "heartRate", value: 99 }]));
    await addNote({ kind: "note", title: "Not a vital", occurredAt: "2026-11-17T09:00:00.000Z" });
    ok(await timelineEntryService.remove(u.caretaker.ctx, deleted.id));

    const rows = ok(await timelineEntryService.latestVitals(u.viewer.ctx, { groupId: group.id }));
    const byType = Object.fromEntries(rows.map((r) => [r.reading.type, r]));
    expect(Object.keys(byType).sort()).toEqual(["heartRate", "spo2"]);
    expect(byType.heartRate).toMatchObject({ entryId: newer.id, reading: { value: 70 } });
    expect(byType.spo2).toMatchObject({ reading: { value: 97 } });
    expect(new Date(byType.heartRate!.occurredAt).toISOString()).toBe("2026-11-16T08:00:00.000Z");
  });

  it("shows outsiders and staff nothing", async () => {
    const { u, group, addNote } = await setup();
    await addNote(vital("2026-11-16T08:00:00.000Z", [{ type: "heartRate", value: 70 }]));
    for (const actor of [u.outsider, u.staff]) {
      expect(ok(await timelineEntryService.latestVitals(actor.ctx, { groupId: group.id }))).toEqual([]);
    }
  });
});

describe("upsert (the PowerSync upload path)", () => {
  const upsertInput = (s: Awaited<ReturnType<typeof setup>>, id = randomUUID()) =>
    ({ ...s.note(), id }) as Parameters<typeof timelineEntryService.upsert>[1];

  it("creates an entry with the client's id, and a replay changes nothing", async () => {
    const s = await setup();
    const input = upsertInput(s);

    const first = ok(await timelineEntryService.upsert(s.u.caretaker.ctx, input));
    expect(first).toMatchObject({
      created: true,
      row: { id: input.id, title: "Ate lunch", createdBy: s.u.caretaker.user.id },
    });

    const again = ok(await timelineEntryService.upsert(s.u.caretaker.ctx, input));
    expect(again).toMatchObject({ created: false, row: { id: input.id, title: "Ate lunch" } });
    const page = ok(await timelineEntryService.list(s.u.owner.ctx, { groupId: s.group.id }));
    expect(page.data.map((e) => e.id)).toEqual([input.id]);
  });

  it("leaves an existing entry as it is on a replay (B-288), validated as usual", async () => {
    const s = await setup();
    const input = upsertInput(s);
    ok(await timelineEntryService.upsert(s.u.caretaker.ctx, input));

    const other = ok(await timelineEntryService.upsert(s.u.admin.ctx, { ...input, title: "Ate half" }));
    expect(other).toMatchObject({ created: false, row: { title: "Ate lunch" } });
    // A co-member's edit since, then the create replayed: the edit stays.
    ok(await timelineEntryService.update(s.u.admin.ctx, input.id, { title: "Ate a little" }));
    ok(await timelineEntryService.upsert(s.u.caretaker.ctx, input));
    expect(ok(await timelineEntryService.getById(s.u.owner.ctx, input.id))).toMatchObject({
      title: "Ate a little",
      updatedBy: s.u.admin.user.id,
    });

    expect(codeOf(await timelineEntryService.upsert(s.u.admin.ctx, { ...input, body: "" } as never))).toBe(
      "timelineEntryService:invalid",
    );
  });

  it("refuses to change group, kind or recipient", async () => {
    const s = await setup();
    const input = upsertInput(s);
    ok(await timelineEntryService.upsert(s.u.caretaker.ctx, input));
    const other = await createGroup(s.u.caretaker);

    const moved = { ...input, groupId: other.group.id };
    expect(codeOf(await timelineEntryService.upsert(s.u.caretaker.ctx, moved))).toBe(
      "timelineEntryService:immutable",
    );
    const asEvent = { ...input, kind: "event", title: "Lunch" } as typeof input;
    expect(codeOf(await timelineEntryService.upsert(s.u.caretaker.ctx, asEvent))).toBe(
      "timelineEntryService:immutable",
    );
    const recipient = { ...input, recipientId: other.recipient.id };
    expect(codeOf(await timelineEntryService.upsert(s.u.caretaker.ctx, recipient))).toBe(
      "timelineEntryService:immutable",
    );
  });

  it("keeps a deleted entry deleted", async () => {
    const s = await setup();
    const input = upsertInput(s);
    ok(await timelineEntryService.upsert(s.u.caretaker.ctx, input));
    ok(await timelineEntryService.remove(s.u.caretaker.ctx, input.id));

    const late = ok(await timelineEntryService.upsert(s.u.caretaker.ctx, { ...input, title: "Late edit" }));
    // Scrubbed by the delete (`SCRUB_SPECS`), and the late edit isn't written.
    expect(late.row).toMatchObject({ title: null });
    expect(late.row?.deletedAt).not.toBeNull();
  });

  it("refuses viewers and outsiders, and doesn't reveal another group's ids", async () => {
    const s = await setup();
    expect(codeOf(await timelineEntryService.upsert(s.u.viewer.ctx, upsertInput(s)))).toBe(
      "permissions:unauthorized",
    );
    expect(codeOf(await timelineEntryService.upsert(s.u.outsider.ctx, upsertInput(s)))).toBe(
      "permissions:unauthorized",
    );

    // An outsider reusing an id that exists in a group they can't see.
    const taken = upsertInput(s);
    ok(await timelineEntryService.upsert(s.u.caretaker.ctx, taken));
    const theirs = await createGroup(s.u.outsider);
    const reused = { ...taken, groupId: theirs.group.id };
    expect(codeOf(await timelineEntryService.upsert(s.u.outsider.ctx, reused))).toBe(
      "permissions:unauthorized",
    );
  });
});

describe("upsert: a dose's shared slot id", () => {
  const AT = "2026-11-17T16:05:00.000Z";
  const LATER = "2026-11-17T16:20:00.000Z";

  const doseSetup = async () => {
    const world = await createWorld({
      members: ["admin", "caretaker", "viewer", "easy_helper"],
      extras: ["outsider"],
    });
    const { u, group } = world;
    const medication = ok(
      await medicationService.create(u.owner.ctx, {
        groupId: group.id,
        name: "Metformin",
        strength: "500 mg",
        schedule: { type: "scheduled", slots: [{ time: "08:00" }] },
      }),
    )!;
    const dose = (note: string, id: string, occurredAt = AT) =>
      ({
        id,
        groupId: group.id,
        kind: "dose",
        occurredAt,
        timeZone: "America/Los_Angeles",
        details: { medicationId: medication.id, status: "given", scheduledFor: "08:00", note },
      }) as Parameters<typeof timelineEntryService.upsert>[1];
    const stored = async (id: string) =>
      ok(await timelineEntryModel.getById(id, { authUser: u.owner.ctx.authUser, includeDeleted: true }))!;
    return { ...world, dose, stored };
  };

  it("keeps the first upload when another member uploads the same id", async () => {
    const { u, dose, stored } = await doseSetup();
    const id = randomUUID();
    ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("first", id)));

    const second = ok(await timelineEntryService.upsert(u.admin.ctx, dose("second", id, LATER)));

    expect(second).toMatchObject({
      created: false,
      row: { id, createdBy: u.caretaker.user.id, updatedBy: u.caretaker.user.id },
    });
    const row = await stored(id);
    expect(row).toMatchObject({ createdBy: u.caretaker.user.id, details: { note: "first" } });
    expect(new Date(row.occurredAt).toISOString()).toBe(AT);
  });

  it("leaves a member's own live dose as it is on a replay (B-288)", async () => {
    const { u, dose, stored } = await doseSetup();
    const id = randomUUID();
    ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("first", id)));
    ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("their other device", id)));
    expect((await stored(id)).details).toMatchObject({ note: "first" });
  });

  it("restores a dose another member deleted, as the uploader's", async () => {
    const { u, dose, stored } = await doseSetup();
    const id = randomUUID();
    ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("first", id)));
    ok(await timelineEntryService.remove(u.caretaker.ctx, id));

    ok(await timelineEntryService.upsert(u.admin.ctx, dose("second", id, LATER)));

    const row = await stored(id);
    expect(row).toMatchObject({
      deletedAt: null,
      createdBy: u.admin.user.id,
      updatedBy: u.admin.user.id,
      via: null,
      details: { note: "second" },
    });
    expect(new Date(row.occurredAt).toISOString()).toBe(LATER);
  });

  it("keeps a dose deleted when the one who deleted it uploads it again", async () => {
    const { u, dose, stored } = await doseSetup();
    const id = randomUUID();
    ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("first", id)));
    ok(await timelineEntryService.remove(u.admin.ctx, id));

    ok(await timelineEntryService.upsert(u.admin.ctx, dose("again", id, LATER)));

    const row = await stored(id);
    expect(row.deletedAt).not.toBeNull();
    // Scrubbed to its slot (the carve-out), and the upload's note isn't written.
    expect(row.details).toMatchObject({ status: "given", scheduledFor: "08:00" });
    expect(row.details).not.toHaveProperty("note");
  });

  it("tells the author's replay from their other device's tap after another's delete", async () => {
    const { u, dose, stored } = await doseSetup();
    const id = randomUUID();
    ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("first", id)));
    ok(await timelineEntryService.remove(u.admin.ctx, id));

    ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("first", id)));
    expect((await stored(id)).deletedAt).not.toBeNull();

    ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("other device", id, LATER)));
    expect(await stored(id)).toMatchObject({ deletedAt: null, details: { note: "other device" } });
  });

  describe("a retried duplicate (B-627)", () => {
    const records = (entryId: string) =>
      getDb().select().from(doseDuplicateUploadSchema).where(eq(doseDuplicateUploadSchema.entryId, entryId));
    /** Who has an accepted upload recorded for the entry, sorted. */
    const uploaders = async (entryId: string) => (await records(entryId)).map((r) => r.userId).sort();

    /** A's dose, B's accepted duplicate at `LATER`, then A's Undo. */
    const undoneAfterDuplicate = async () => {
      const world = await doseSetup();
      const { u, dose } = world;
      const id = randomUUID();
      ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("A", id)));
      ok(await timelineEntryService.upsert(u.admin.ctx, dose("B", id, LATER)));
      ok(await timelineEntryService.remove(u.caretaker.ctx, id));
      return { ...world, id };
    };

    it("leaves the dose deleted when B's accepted duplicate is replayed after A's Undo", async () => {
      const { u, dose, stored, id } = await undoneAfterDuplicate();

      ok(await timelineEntryService.upsert(u.admin.ctx, dose("B", id, LATER)));

      const row = await stored(id);
      expect(row.deletedAt).not.toBeNull();
      expect(row).toMatchObject({
        createdBy: u.caretaker.user.id,
        details: { status: "given", scheduledFor: "08:00" },
      });
      expect(row.details).not.toHaveProperty("note");
    });

    it("restores it for a new log by B at another time", async () => {
      const { u, dose, stored, id } = await undoneAfterDuplicate();

      ok(await timelineEntryService.upsert(u.admin.ctx, dose("B again", id, "2026-11-17T16:40:00.000Z")));

      expect(await stored(id)).toMatchObject({
        deletedAt: null,
        createdBy: u.admin.user.id,
        details: { note: "B again" },
      });
    });

    it("restores it for B's first upload after A's Undo, with no earlier duplicate", async () => {
      const { u, dose, stored } = await doseSetup();
      const id = randomUUID();
      ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("A", id)));
      ok(await timelineEntryService.remove(u.caretaker.ctx, id));

      ok(await timelineEntryService.upsert(u.admin.ctx, dose("B", id, LATER)));

      expect(await stored(id)).toMatchObject({ deletedAt: null, createdBy: u.admin.user.id });
    });

    it("keeps no record of a failed upload, so its retry is still a first upload", async () => {
      const { u, dose, stored } = await doseSetup();
      const id = randomUUID();
      ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("A", id)));

      const failed = await withTransaction(async (tx) => {
        ok(await timelineEntryService.upsert({ ...u.admin.ctx, tx }, dose("B", id, LATER)));
        return newError({ code: "timelineEntryService:notFound" });
      });
      expect(codeOf(failed)).toBe("timelineEntryService:notFound");
      expect(await uploaders(id)).toEqual([u.caretaker.user.id]);

      ok(await timelineEntryService.remove(u.caretaker.ctx, id));
      ok(await timelineEntryService.upsert(u.admin.ctx, dose("B", id, LATER)));
      expect(await stored(id)).toMatchObject({ deletedAt: null, createdBy: u.admin.user.id });
    });

    it("records each accepted upload once (A's first, B's duplicate), and nothing for a viewer", async () => {
      const { u, dose, id } = await undoneAfterDuplicate();
      ok(await timelineEntryService.upsert(u.admin.ctx, dose("B", id, LATER)));
      await timelineEntryService.upsert(u.viewer.ctx, dose("viewer", id));

      expect(await uploaders(id)).toEqual([u.caretaker.user.id, u.admin.user.id].sort());
    });

    it("drops the records with the entry", async () => {
      const { id } = await undoneAfterDuplicate();
      expect(await records(id)).toHaveLength(2);

      ok(
        await timelineEntryModel.purge({ authUser: SYSTEM_USER, filter: { id: { type: "eq", value: id } } }),
      );

      expect(await records(id)).toEqual([]);
    });

    it("drops the records with the user", async () => {
      const { u, id } = await undoneAfterDuplicate();

      await getDb().delete(userSchema).where(eq(userSchema.id, u.admin.user.id));

      expect(await uploaders(id)).toEqual([u.caretaker.user.id]);
    });

    it("drops the records with the group", async () => {
      const { group, id } = await undoneAfterDuplicate();

      await getDb().delete(careGroupSchema).where(eq(careGroupSchema.id, group.id));

      expect(await records(id)).toEqual([]);
    });

    it("is not in the sync config", () => {
      const config = readFileSync(
        fileURLToPath(new URL("../../../../powersync/sync-config.yaml", import.meta.url)),
        "utf8",
      );
      expect(config).not.toContain("dose_duplicate_upload");
    });
  });

  describe("a retry after a restore (B-719)", () => {
    const EDITED = "2026-11-17T16:50:00.000Z";

    /** A's dose at `AT`, deleted, then B's restoring upload at `LATER`. */
    const restoredByB = async () => {
      const world = await doseSetup();
      const { u, dose } = world;
      const id = randomUUID();
      ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("A", id)));
      ok(await timelineEntryService.remove(u.owner.ctx, id));
      ok(await timelineEntryService.upsert(u.admin.ctx, dose("B", id, LATER)));
      return { ...world, id };
    };

    it("leaves the dose deleted when A retries the upload the restore displaced", async () => {
      const { u, dose, stored, id } = await restoredByB();
      ok(await timelineEntryService.remove(u.owner.ctx, id));

      ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("A", id)));

      const row = await stored(id);
      expect(row.deletedAt).not.toBeNull();
      expect(row).toMatchObject({
        createdBy: u.admin.user.id,
        details: { status: "given", scheduledFor: "08:00" },
      });
      expect(row.details).not.toHaveProperty("note");
    });

    it("leaves the dose deleted when B retries the restoring upload after a time edit", async () => {
      const { u, dose, stored, id } = await restoredByB();
      ok(await timelineEntryService.update(u.admin.ctx, id, { occurredAt: EDITED }));
      ok(await timelineEntryService.remove(u.owner.ctx, id));

      ok(await timelineEntryService.upsert(u.admin.ctx, dose("B", id, LATER)));

      const row = await stored(id);
      expect(row.deletedAt).not.toBeNull();
      expect(new Date(row.occurredAt).toISOString()).toBe(EDITED);
    });

    it("still restores for a new log by either of them at another time", async () => {
      const { u, dose, stored, id } = await restoredByB();
      ok(await timelineEntryService.remove(u.owner.ctx, id));

      ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("A again", id, EDITED)));
      expect(await stored(id)).toMatchObject({
        deletedAt: null,
        createdBy: u.caretaker.user.id,
        details: { note: "A again" },
      });

      ok(await timelineEntryService.remove(u.owner.ctx, id));
      ok(await timelineEntryService.upsert(u.admin.ctx, dose("B again", id, "2026-11-17T16:55:00.000Z")));
      expect(await stored(id)).toMatchObject({
        deletedAt: null,
        createdBy: u.admin.user.id,
        details: { note: "B again" },
      });
    });

    it("still restores when the displaced author's account is gone", async () => {
      const { u, dose, stored } = await doseSetup();
      const id = randomUUID();
      ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("A", id)));
      ok(await timelineEntryService.remove(u.owner.ctx, id));
      await getDb().delete(userSchema).where(eq(userSchema.id, u.caretaker.user.id));

      ok(await timelineEntryService.upsert(u.admin.ctx, dose("B", id, LATER)));

      expect(await stored(id)).toMatchObject({ deletedAt: null, createdBy: u.admin.user.id });
    });
  });

  it("lets an Easy helper upload onto another member's live dose, changing nothing", async () => {
    const { u, dose, stored } = await doseSetup();
    const id = randomUUID();
    ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("first", id)));

    expect(codeOf(await timelineEntryService.upsert(u.easy_helper.ctx, dose("helper", id, LATER)))).toBe(
      "ok",
    );

    expect(await stored(id)).toMatchObject({ createdBy: u.caretaker.user.id, details: { note: "first" } });
    // The update permission is no wider: a real edit of that row is still refused.
    expect(codeOf(await timelineEntryService.update(u.easy_helper.ctx, id, { body: "changed" }))).toBe(
      "permissions:unauthorized",
    );
  });

  it("lets an Easy helper restore a dose another member deleted, and then own it", async () => {
    const { u, dose, stored } = await doseSetup();
    const id = randomUUID();
    ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("first", id)));
    ok(await timelineEntryService.remove(u.caretaker.ctx, id));

    ok(await timelineEntryService.upsert(u.easy_helper.ctx, dose("helper", id, LATER)));

    expect(await stored(id)).toMatchObject({
      deletedAt: null,
      createdBy: u.easy_helper.user.id,
      details: { note: "helper" },
    });
    // Theirs now: an edit is a PATCH, and a replay of the upload changes nothing.
    ok(
      await timelineEntryService.update(u.easy_helper.ctx, id, {
        details: dose("helper edit", id).details as never,
      }),
    );
    ok(await timelineEntryService.upsert(u.easy_helper.ctx, dose("helper", id, LATER)));
    expect((await stored(id)).details).toMatchObject({ note: "helper edit" });
  });

  it("lets the first of two simultaneous uploads win, and the other no-op", async () => {
    const { u, dose, stored } = await doseSetup();
    const id = randomUUID();
    const [a, b] = await Promise.all([
      timelineEntryService.upsert(u.caretaker.ctx, dose("caretaker", id)),
      timelineEntryService.upsert(u.admin.ctx, dose("admin", id)),
    ]);
    ok(a);
    ok(b);
    const row = await stored(id);
    expect(row.details).toMatchObject({
      note: row.createdBy === u.caretaker.user.id ? "caretaker" : "admin",
    });
  });

  it("finds another member's dose for a logger, never for its author or a viewer", async () => {
    const { u, dose } = await doseSetup();
    const id = randomUUID();
    ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("first", id)));

    expect(ok(await timelineEntryService.anotherMembersDose(u.admin.ctx, id))?.id).toBe(id);
    expect(ok(await timelineEntryService.anotherMembersDose(u.easy_helper.ctx, id))?.id).toBe(id);
    expect(ok(await timelineEntryService.anotherMembersDose(u.caretaker.ctx, id))).toBeNull();
    expect(ok(await timelineEntryService.anotherMembersDose(u.viewer.ctx, id))).toBeNull();
  });

  it("changes nothing for a viewer on a live dose and restores nothing for one", async () => {
    const { u, dose, stored } = await doseSetup();
    const id = randomUUID();
    ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("first", id)));
    // A replay of a create, whatever the role now: nothing changes.
    expect(ok(await timelineEntryService.upsert(u.viewer.ctx, dose("viewer", id))).created).toBe(false);
    expect((await stored(id)).details).toMatchObject({ note: "first" });

    ok(await timelineEntryService.remove(u.caretaker.ctx, id));
    await timelineEntryService.upsert(u.viewer.ctx, dose("viewer", id));
    const row = await stored(id);
    expect(row.deletedAt).not.toBeNull();
    expect(row.details).toMatchObject({ status: "given", scheduledFor: "08:00" });
    expect(row.details).not.toHaveProperty("note");
  });

  it("doesn't let another group's member touch the id, live or deleted", async () => {
    const { u, dose, stored } = await doseSetup();
    const id = randomUUID();
    ok(await timelineEntryService.upsert(u.caretaker.ctx, dose("first", id)));
    const theirs = await createGroup(u.outsider);
    const foreign = { ...dose("outsider", id), groupId: theirs.group.id };

    expect(codeOf(await timelineEntryService.upsert(u.outsider.ctx, foreign))).toBe(
      "permissions:unauthorized",
    );
    ok(await timelineEntryService.remove(u.caretaker.ctx, id));
    expect(codeOf(await timelineEntryService.upsert(u.outsider.ctx, foreign))).toBe(
      "permissions:unauthorized",
    );
    expect((await stored(id)).deletedAt).not.toBeNull();
  });

  it("leaves other kinds as they were: a deleted one stays, a live one is unchanged", async () => {
    const s = await setup();
    const id = randomUUID();
    const input = { ...s.note(), id } as Parameters<typeof timelineEntryService.upsert>[1];
    ok(await timelineEntryService.upsert(s.u.caretaker.ctx, input));

    const again = ok(await timelineEntryService.upsert(s.u.admin.ctx, { ...input, title: "Ate half" }));
    expect(again.row).toMatchObject({ title: "Ate lunch", createdBy: s.u.caretaker.user.id });

    ok(await timelineEntryService.remove(s.u.caretaker.ctx, id));
    const late = ok(await timelineEntryService.upsert(s.u.admin.ctx, { ...input, title: "Late" }));
    expect(late.row).toMatchObject({ title: null });
    expect(late.row?.deletedAt).not.toBeNull();
  });
});
