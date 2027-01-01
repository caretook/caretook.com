import type { GroupRoleName } from "../constants";
import type { AppError } from "../errors";
import type { AccountExport } from "./exportService";

import { randomUUID } from "node:crypto";
import { getTableColumns, isTable, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser, newYDoc, ok, system, typeParagraph } from "../../test/fixtures";
import { getDb } from "../db";
import * as schema from "../db/schema";
import { isError } from "../errors";
import { careGroupMemberModel } from "../models";
import {
  careGroupMemberService,
  memberSharingService,
  noteDocumentService,
  providerService,
  timelineEntryService,
  todoService,
  userContactService,
} from ".";
import { EXPORT_SPEC, forAccount, forGroup } from "./exportService";

// The "Download my data" file, at the service: what a member's file holds and
// leaves out. The spec's cover of the schema is exportSpec.test.ts's. Names,
// contacts and tokens are made up.

type Person = Awaited<ReturnType<typeof createUser>>;

const exportOf = async (who: Person): Promise<AccountExport> =>
  ok<AccountExport | AppError>(await forAccount(who.ctx));
const partFor = (file: AccountExport, groupId: string) => {
  const part = file.groups.find((g) => g.group.id === groupId);
  if (!part) throw new Error("No part for the group");
  return part;
};

const exportedNames = Object.keys(EXPORT_SPEC.exported) as (keyof typeof EXPORT_SPEC.exported)[];

/** Rows written straight to a table, so a test can put one in every one. */
const audited = (userId: string) => ({ createdBy: userId, updatedBy: userId });

/** One live record of everything in a group, with a marker in its text, owned by `owner`. */
const fill = async (owner: Person, group: { id: string }, recipient: { id: string }, marker: string) => {
  const db = getDb();
  const groupId = group.id;
  const recipientId = recipient.id;
  const by = audited(owner.user.id);
  const common = { groupId, recipientId, ...by };
  const ids = {
    series: randomUUID(),
    provider: randomUUID(),
    place: randomUUID(),
    medication: randomUUID(),
    period: randomUUID(),
    todo: randomUUID(),
    entry: randomUUID(),
    condition: randomUUID(),
    tag: randomUUID(),
    symptomType: randomUUID(),
  };
  await db
    .insert(schema.providerSchema)
    .values({ id: ids.provider, groupId, type: "clinician", name: `Dr. ${marker}`, ...by });
  await db.insert(schema.providerSchema).values({
    id: ids.place,
    groupId,
    type: "practice",
    name: `Clinic ${marker}`,
    ...by,
  });
  await db
    .insert(schema.providerPlaceSchema)
    .values({ id: randomUUID(), groupId, providerId: ids.provider, placeId: ids.place, ...by });
  await db.insert(schema.medicationSchema).values({
    id: ids.medication,
    ...common,
    name: `Med ${marker}`,
    schedule: { type: "asNeeded" },
  });
  await db.insert(schema.carePeriodSchema).values({
    id: ids.period,
    ...common,
    type: "home",
    label: marker,
    startedAt: "2026-03-01T08:00:00Z",
  });
  await db.insert(schema.todoSchema).values({ id: ids.todo, ...common, title: `Todo ${marker}` });
  await db.insert(schema.timelineEntrySchema).values({
    id: ids.entry,
    ...common,
    kind: "note",
    title: `Note ${marker}`,
    occurredAt: "2026-03-01T08:00:00Z",
    timeZone: "America/Los_Angeles",
  });
  await db
    .insert(schema.recipientConditionSchema)
    .values({ id: ids.condition, ...common, name: `Condition ${marker}` });
  await db.insert(schema.recipientAllergySchema).values({ ...common, substance: `Allergy ${marker}` });
  await db.insert(schema.appointmentSeriesSchema).values({
    id: ids.series,
    ...common,
    kind: "event",
    rule: "FREQ=WEEKLY",
    startsOn: "2026-03-01",
    allDay: true,
    timeZone: "America/Los_Angeles",
    title: `Series ${marker}`,
  });
  await db
    .insert(schema.tagSchema)
    .values({ id: ids.tag, groupId, name: marker, nameKey: marker.toLowerCase(), ...by });
  await db
    .insert(schema.symptomTypeSchema)
    .values({ id: ids.symptomType, groupId, name: marker, nameKey: marker.toLowerCase(), ...by });
  await db
    .insert(schema.sheetChoiceSchema)
    .values({ groupId, choice: { pain: true, symptoms: [ids.symptomType], vitals: ["sleep"] }, ...by });
  await db.insert(schema.printedSheetSchema).values({
    groupId,
    kind: "todos",
    code: "7KQ4M2XP",
    layoutVersion: 1,
    shown: { locale: "en", people: [], sheets: [{ rows: [], newTodosTop: 300 }] },
    ...by,
  });
  await db
    .insert(schema.groupRoleSchema)
    .values({ id: randomUUID(), groupId, name: `Role ${marker}`, ...by });
  await db
    .insert(schema.timelineEntryProviderSchema)
    .values({ id: randomUUID(), groupId, entryId: ids.entry, providerId: ids.provider, ...by });
  await db
    .insert(schema.timelineEntryTodoSchema)
    .values({ id: randomUUID(), groupId, entryId: ids.entry, todoId: ids.todo, ...by });
  const eventId = randomUUID();
  await db.insert(schema.timelineEntrySchema).values({
    id: eventId,
    ...common,
    kind: "event",
    title: `Event ${marker}`,
    occurredAt: "2026-03-01T07:00:00Z",
    timeZone: "America/Los_Angeles",
  });
  await db
    .insert(schema.timelineEntryEventSchema)
    .values({ id: randomUUID(), groupId, entryId: ids.entry, eventId, ...by });
  const paperId = randomUUID();
  await db.insert(schema.timelineEntrySchema).values({
    id: paperId,
    ...common,
    kind: "paperwork",
    title: `Paper ${marker}`,
    occurredAt: "2026-03-01T07:00:00Z",
    timeZone: "America/Los_Angeles",
  });
  await db
    .insert(schema.timelineEntryMedicationSchema)
    .values({ id: randomUUID(), groupId, entryId: paperId, medicationId: ids.medication, ...by });
  await db
    .insert(schema.timelineEntryMemberSchema)
    .values({ id: randomUUID(), groupId, entryId: ids.entry, role: "with", name: `Aunt ${marker}`, ...by });
  await db
    .insert(schema.timelineEntryNeedSchema)
    .values({ id: randomUUID(), groupId, entryId: ids.entry, role: "driver", ...by });
  await db
    .insert(schema.appointmentSeriesRoleSchema)
    .values({ id: randomUUID(), groupId, seriesId: ids.series, role: "driver", ...by });
  await db
    .insert(schema.medicationConditionSchema)
    .values({ id: randomUUID(), groupId, medicationId: ids.medication, conditionId: ids.condition, ...by });
  await db
    .insert(schema.conditionManagerSchema)
    .values({ id: randomUUID(), groupId, conditionId: ids.condition, providerId: ids.provider, ...by });
  await db
    .insert(schema.recordTagSchema)
    .values({ id: randomUUID(), groupId, tagId: ids.tag, entryId: ids.entry, ...by });
  await db.insert(schema.careRecipientDetailsSchema).values({
    id: recipientId,
    ...common,
    email: `${marker.toLowerCase()}@example.com`,
  });
  const homeId = randomUUID();
  await db
    .insert(schema.careRecipientHomeSchema)
    .values({ id: homeId, ...common, city: `${marker}ton`, state: "OR" });
  await db
    .insert(schema.careRecipientHomeAddressSchema)
    .values({ groupId, homeId, street: `2 ${marker} Street`, zip: "97477", ...by });
  const documentId = randomUUID();
  await db.insert(schema.recipientDocumentSchema).values({
    ...common,
    id: documentId,
    kind: "directive",
    name: `DNR ${marker}`,
    mime: "application/pdf",
    fileBytes: 100,
    fileKey: randomUUID(),
    wrappedKey: "wrapped-file-key",
    state: "ready",
  });
  await db.insert(schema.recipientDocumentTextSchema).values({
    id: documentId,
    groupId,
    kind: "directive",
    audience: "everyone",
    text: `Made-up words of ${marker}`,
    ...by,
  });
  ok(await noteDocumentService.create(owner.ctx, { id: ids.entry, groupId }));
  return ids;
};

/** A member's own rows in a group: calendar settings with a feed, a reminder choice, shared contacts. */
const ownRows = async (who: Person, groupId: string, entryId: string) => {
  const db = getDb();
  const mine = { groupId, userId: who.user.id, ...audited(who.user.id) };
  const feedTokenHash = `hash-${randomUUID()}`;
  await db.insert(schema.memberCalendarSettingSchema).values({ ...mine, feedTokenHash });
  await db.insert(schema.reminderOverrideSchema).values({ ...mine, entryId, mode: "mute" });
  await db
    .insert(schema.memberContactShareSchema)
    .values({ ...mine, email: `share-${who.user.id}@example.com` });
  return feedTokenHash;
};

describe("exportService.forAccount", () => {
  let me: Person;
  let mate: Person;
  let groups: { id: string; recipientId: string; ids: Awaited<ReturnType<typeof fill>>; marker: string }[];
  let outside: Awaited<ReturnType<typeof createGroup>>;
  let file: AccountExport;
  let feedHash: string;

  // Two groups of mine and one I'm not in, each with a row of everything.
  beforeAll(async () => {
    me = await createUser("ex-me");
    mate = await createUser("ex-mate");
    const stranger = await createUser("ex-stranger");
    groups = [];
    for (const marker of ["Alder", "Birch"]) {
      const made = await createGroup(me, [{ user: mate.user, role: "admin" }]);
      const ids = await fill(me, made.group, made.recipient, marker);
      feedHash = await ownRows(me, made.group.id, ids.entry);
      groups.push({ id: made.group.id, recipientId: made.recipient.id, ids, marker });
    }
    outside = await createGroup(stranger);
    const outsideIds = await fill(stranger, outside.group, outside.recipient, "Outsider");
    await ownRows(stranger, outside.group.id, outsideIds.entry);
    await ownRows(mate, groups[0]!.id, groups[0]!.ids.entry);
    file = await exportOf(me);
  }, 60_000);

  it("gives both groups, with a row of each exported table", () => {
    expect(file).toMatchObject({ format: "caretook-export", version: 1 });
    expect(new Date(file.exportedAt).getTime()).not.toBeNaN();
    expect(file.groups.map((g) => g.group.id).sort()).toEqual(groups.map((g) => g.id).sort());
    for (const group of groups) {
      const part = partFor(file, group.id);
      expect(part.recipient?.id).toBe(group.recipientId);
      for (const name of exportedNames) {
        if (name === "careRecipientSchema") continue;
        const rows = part.tables[name];
        expect(rows.length, name).toBeGreaterThan(0);
        expect(
          rows.every((row) => row.groupId === group.id),
          name,
        ).toBe(true);
      }
      expect(JSON.stringify(part.tables)).toContain(`Note ${group.marker}`);
    }
  });

  it("holds nothing from a group they're not in, and no other member's own rows", () => {
    const text = JSON.stringify(file);
    expect(text).not.toContain(outside.group.id);
    expect(text).not.toContain("Outsider");
    for (const { tables: t } of file.groups) {
      for (const rows of [t.memberCalendarSettingSchema, t.reminderOverrideSchema])
        expect(rows.map((row) => row.userId)).toEqual([me.user.id]);
    }
  });

  it("holds no left-out column, anywhere", () => {
    expect(JSON.stringify(file)).not.toContain(feedHash);
    for (const part of file.groups) {
      for (const name of exportedNames) {
        const { omit } = EXPORT_SPEC.exported[name];
        const rows = name === "careRecipientSchema" ? [part.recipient!] : part.tables[name];
        for (const row of rows)
          for (const column of omit) expect(row, `${name}.${column}`).not.toHaveProperty(column);
      }
    }
  });

  it("gives members by their public profile fields only", () => {
    const part = partFor(file, groups[0]!.id);
    expect(part.members.map((m) => m.id).sort()).toEqual([me.user.id, mate.user.id].sort());
    for (const member of part.members)
      expect(Object.keys(member).sort()).toEqual(["avatarColor", "avatarIcon", "id", "image", "name"]);
    expect(JSON.stringify(file)).not.toContain(mate.user.email);
  });

  it("keeps co-members' emails from staff who are members too", async () => {
    const staff = await createUser("ex-staff", "admin");
    const { group } = await createGroup(mate, [{ user: staff.user, role: "viewer" }]);
    const staffFile = await exportOf(staff);
    expect(staffFile.groups.map((g) => g.group.id)).toEqual([group.id]);
    expect(JSON.stringify(staffFile)).not.toContain(mate.user.email);
  });

  it("refuses the system and a signed-out caller", async () => {
    const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");
    expect(codeOf(await forAccount(system))).toBe("permissions:unauthorized");
    expect(codeOf(await forAccount({ authUser: null }))).toBe("permissions:unauthenticated");
  });

  describe("forGroup", () => {
    it("gives one group's part of the same file, and nothing of the other group or the account", async () => {
      const [asked, other] = [groups[0]!, groups[1]!];
      const one = ok(await forGroup(me.ctx, asked.id));
      expect(one).toEqual({
        format: file.format,
        version: file.version,
        exportedAt: expect.any(String) as unknown,
        groups: [partFor(file, asked.id)],
      });
      const text = JSON.stringify(one);
      expect(text).not.toContain(other.id);
      expect(text).not.toContain(other.marker);
    });

    it("answers a group they're not in as one that doesn't exist", async () => {
      for (const id of [outside.group.id, randomUUID()])
        expect(await forGroup(me.ctx, id)).toMatchObject({ code: "careGroupService:notFound" });
    });

    it("refuses the system and a signed-out caller, as the account's file does", async () => {
      const { id } = groups[0]!;
      expect(await forGroup(system, id)).toMatchObject({ code: "permissions:unauthorized" });
      expect(await forGroup({ authUser: null }, id)).toMatchObject({ code: "permissions:unauthenticated" });
    });
  });
});

describe("a member's contact details", () => {
  it("are in both files as the group sees them, the group's own and not the account's it stands in for", async () => {
    const [owner, member] = [await createUser("ex-own"), await createUser("ex-mem")];
    const { group } = await createGroup(owner, [{ user: member.user, role: "caretaker" }]);
    const account = {
      phones: [{ label: "Mobile", number: "555 010 1001" }],
      contactEmail: "hidden@example.com",
      address: "Shown Street",
    };
    ok(await userContactService.update(member.ctx, account));
    const filter = {
      groupId: { type: "eq", value: group.id },
      userId: { type: "eq", value: member.user.id },
    };
    ok(
      await careGroupMemberModel.update({
        ...system,
        filter: filter as never,
        data: { sharedFields: ["address"] },
      }),
    );
    const phones = [{ label: "Mobile", number: "555 010 2002" }];
    ok(
      await memberSharingService.updateDetails(owner.ctx, group.id, member.user.id, {
        phones,
        relationship: "Son",
      }),
    );
    expect(ok(await memberSharingService.contactNotices(member.ctx, group.id))).toHaveLength(1);

    const [mine, theirs, groups] = [
      await exportOf(member),
      await exportOf(owner),
      ok(await forGroup(owner.ctx, group.id)),
    ];
    for (const file of [mine, theirs, groups]) {
      const { tables } = file.groups.find((g) => g.group.id === group.id)!;
      const own = (rows: Record<string, unknown>[]) => rows.find((r) => r.userId === member.user.id);
      expect(own(tables.careGroupMemberSchema)).toMatchObject({ contactPhones: phones, relationship: "Son" });
      expect(own(tables.memberContactShareSchema)).toMatchObject({
        phones,
        email: null,
        address: "Shown Street",
      });
      expect(tables).not.toHaveProperty("memberContactNoticeSchema");
    }
    expect(mine.account.contacts).toMatchObject(account);
    for (const file of [theirs, groups]) {
      expect(JSON.stringify(file)).not.toContain("hidden@example.com");
      expect(JSON.stringify(file)).not.toContain("555 010 1001");
    }
  });
});

describe("deleted rows", () => {
  it("stay out, and so does what hangs off them", async () => {
    const owner = await createUser("ex-del");
    const { group, recipient } = await createGroup(owner);
    const ids = await fill(owner, group, recipient, "Cedar");
    await ownRows(owner, group.id, ids.entry);
    const db = getDb();
    for (const table of Object.values(schema)) {
      if (!isTable(table)) continue;
      const columns = getTableColumns(table) as Record<string, unknown>;
      if (!columns.groupId || !columns.deletedAt) continue;
      await db.execute(sql`UPDATE ${table} SET deleted_at = now() WHERE group_id = ${group.id}`);
    }
    const part = partFor(await exportOf(owner), group.id);
    const left = Object.entries(part.tables)
      .filter(([, rows]) => rows.length)
      .map(([name]) => name);
    expect(left.sort()).toEqual(
      [
        "careGroupMemberSchema",
        "careRecipientDetailsSchema",
        "careRecipientHomeAddressSchema",
        "careRecipientHomeSchema",
        "groupRoleSchema",
        "memberCalendarSettingSchema",
        "memberContactShareSchema",
        "printedSheetSchema",
        "sheetChoiceSchema",
        "symptomTypeSchema",
        "tagSchema",
      ].sort(),
    );
    for (const id of [ids.entry, ids.provider, ids.medication, ids.todo, ids.period, ids.condition])
      expect(JSON.stringify(part.tables)).not.toContain(id);
  });
});

describe("documents", () => {
  it("list only the finished ones, not one still being added", async () => {
    const owner = await createUser("ex-docs");
    const { group, recipient } = await createGroup(owner);
    const db = getDb();
    const doc = (name: string, state: "ready" | "pending") => ({
      id: randomUUID(),
      groupId: group.id,
      recipientId: recipient.id,
      ...audited(owner.user.id),
      kind: "directive" as const,
      name,
      mime: "application/pdf" as const,
      fileBytes: 100,
      fileKey: randomUUID(),
      wrappedKey: "wrapped-file-key",
      state,
    });
    const ready = doc("Living will Edie", "ready");
    await db.insert(schema.recipientDocumentSchema).values([ready, doc("Half-added Edie", "pending")]);
    const { tables: t } = partFor(await exportOf(owner), group.id);
    expect(t.recipientDocumentSchema.map((row) => row.id)).toEqual([ready.id]);
  });

  it("come with the text read from those the member sees, and only those", async () => {
    const owner = await createUser("ex-file-text");
    const viewer = await createUser("ex-file-text-viewer");
    const { group, recipient } = await createGroup(owner, [{ user: viewer.user, role: "viewer" }]);
    const add = async (audience: "everyone" | "writers") => {
      const id = randomUUID();
      const of = { id, groupId: group.id, kind: "directive" as const, audience, ...audited(owner.user.id) };
      await getDb()
        .insert(schema.recipientDocumentSchema)
        .values({
          ...of,
          recipientId: recipient.id,
          name: `Living will ${audience}`,
          mime: "application/pdf",
          fileBytes: 100,
          fileKey: randomUUID(),
          wrappedKey: "wrapped-file-key",
          state: "ready",
        });
      await getDb()
        .insert(schema.recipientDocumentTextSchema)
        .values({ ...of, text: `Made-up words ${audience}` });
      return id;
    };
    const open = await add("everyone");
    const hidden = await add("writers");
    const texts = async (who: Person) =>
      Object.fromEntries(
        partFor(await exportOf(who), group.id).tables.recipientDocumentTextSchema.map((r) => [
          String(r.id),
          String(r.text),
        ]),
      );
    expect(await texts(viewer)).toEqual({ [open]: "Made-up words everyone" });
    expect(await texts(owner)).toEqual({
      [open]: "Made-up words everyone",
      [hidden]: "Made-up words writers",
    });
  });

  it("list a note's file for a viewer, and leave it out once the note is deleted", async () => {
    const owner = await createUser("ex-entry-files");
    const viewer = await createUser("ex-entry-viewer");
    const { group, recipient } = await createGroup(owner, [{ user: viewer.user, role: "viewer" }]);
    const note = ok(
      await timelineEntryService.create(owner.ctx, {
        groupId: group.id,
        kind: "note",
        title: "Rash on the left arm",
        occurredAt: "2026-11-17T12:00:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    )!;
    const file = {
      id: randomUUID(),
      groupId: group.id,
      recipientId: recipient.id,
      ...audited(owner.user.id),
      kind: "entry" as const,
      entryId: note.id,
      name: "Rash photo",
      mime: "image/jpeg" as const,
      fileBytes: 100,
      fileKey: randomUUID(),
      wrappedKey: "wrapped-file-key",
      state: "ready" as const,
    };
    await getDb().insert(schema.recipientDocumentSchema).values(file);
    const listed = async () => partFor(await exportOf(viewer), group.id).tables.recipientDocumentSchema;
    expect((await listed()).map((row) => row.id)).toEqual([file.id]);
    ok(await timelineEntryService.remove(owner.ctx, note.id));
    expect(await listed()).toEqual([]);
  });
});

describe("a role", () => {
  // What the owner has but this role may not read in the app stays unreadable
  // here: the recipient's contact and insurance details are the writers'. The home
  // address is every member's.
  const roleView: { role: GroupRoleName; details: boolean }[] = [
    { role: "admin", details: true },
    { role: "caretaker", details: true },
    { role: "viewer", details: false },
    { role: "easy_helper", details: false },
    { role: "easy_viewer", details: false },
  ];

  it("gets the same group rows as the owner, but the details only where the app shows them", async () => {
    const owner = await createUser("ex-owner");
    const { group, recipient } = await createGroup(owner);
    await fill(owner, group, recipient, "Maple");
    const people: { who: Person; role: GroupRoleName; details: boolean }[] = [];
    for (const { role, details } of roleView) {
      const who = await createUser(`ex-${role}`);
      ok(await careGroupMemberService.create(system, { groupId: group.id, userId: who.user.id, role }));
      people.push({ who, role, details });
    }
    const shared = async (who: Person) => {
      const part = partFor(await exportOf(who), group.id);
      const {
        careRecipientDetailsSchema: details,
        careRecipientHomeAddressSchema: address,
        ...rest
      } = part.tables;
      return { details, address, rest: { ...part, tables: rest } };
    };
    const whole = await shared(owner);
    expect(whole.details).toHaveLength(1);
    expect(whole.address).toHaveLength(1);
    for (const { who, role, details } of people) {
      const view = await shared(who);
      expect(view.rest, role).toEqual(whole.rest);
      expect(view.details, role).toEqual(details ? whole.details : []);
      expect(view.address, role).toEqual(whole.address);
    }
  });

  it("gets no more from one group's file: a viewer's has the home address and no details", async () => {
    const owner = await createUser("ex-one-owner");
    const viewer = await createUser("ex-one-viewer");
    const { group, recipient } = await createGroup(owner, [{ user: viewer.user, role: "viewer" }]);
    await fill(owner, group, recipient, "Willow");
    const one = ok(await forGroup(viewer.ctx, group.id));
    expect(one.groups).toEqual([partFor(await exportOf(viewer), group.id)]);
    expect(one.groups[0]!.tables.careRecipientDetailsSchema).toEqual([]);
    expect(one.groups[0]!.tables.careRecipientHomeAddressSchema).toHaveLength(1);
  });
});

describe("live notes", () => {
  const typeInto = (doc: ReturnType<typeof newYDoc>, groupId: string, documentId: string, text: string) => ({
    id: randomUUID(),
    groupId,
    documentId,
    data: typeParagraph(doc, text),
  });

  it("come as plain text, edits not yet compacted included, on every kind of owner", async () => {
    const owner = await createUser("ex-notes");
    const { group, recipient } = await createGroup(owner);
    const ids = await fill(owner, group, recipient, "Rowan");
    const owners = [
      { subject: "provider", id: ids.provider },
      { subject: "medication", id: ids.medication },
      { subject: "carePeriod", id: ids.period },
      { subject: "todo", id: ids.todo },
    ] as const;
    for (const { subject, id } of owners)
      ok(await noteDocumentService.create(owner.ctx, { id, groupId: group.id, subject }));

    const doc = newYDoc();
    const add = async (text: string) =>
      ok(await noteDocumentService.appendUpdate(owner.ctx, typeInto(doc, group.id, ids.entry, text)));
    await add("Slept well");
    ok(await noteDocumentService.compact(ids.entry));
    await add("Ate breakfast");
    for (const { subject, id } of owners)
      ok(
        await noteDocumentService.appendUpdate(
          owner.ctx,
          typeInto(newYDoc(), group.id, id, `About ${subject}`),
        ),
      );

    const part = partFor(await exportOf(owner), group.id);
    const textOf = (id: string) => part.tables.noteDocumentSchema.find((row) => row.id === id)?.text;
    expect(textOf(ids.entry)).toBe("Slept well\nAte breakfast");
    for (const { subject, id } of owners) expect(textOf(id)).toBe(`About ${subject}`);
    expect(part.tables).not.toHaveProperty("noteUpdateSchema");
  });

  it("go with a deleted record, and a tag's link with the record it tagged", async () => {
    const owner = await createUser("ex-gone");
    const { group, recipient } = await createGroup(owner);
    const ids = await fill(owner, group, recipient, "Hazel");
    ok(
      await noteDocumentService.create(owner.ctx, {
        id: ids.provider,
        groupId: group.id,
        subject: "provider",
      }),
    );
    ok(await providerService.remove(owner.ctx, ids.provider));
    ok(await todoService.remove(owner.ctx, ids.todo));
    const { tables: t } = partFor(await exportOf(owner), group.id);
    expect(t.noteDocumentSchema.map((row) => row.id)).toEqual([ids.entry]);
    expect(t.timelineEntryProviderSchema).toEqual([]);
    expect(t.providerPlaceSchema).toEqual([]);
    expect(t.timelineEntryTodoSchema).toEqual([]);
    expect(t.recordTagSchema).toHaveLength(1);
  });
});

describe("the account part", () => {
  it("has their profile, contacts, preferences, acceptances and consent, and no one else's", async () => {
    const owner = await createUser("ex-acct");
    const other = await createUser("ex-acct-other");
    const { group } = await createGroup(owner, [{ user: other.user, role: "caretaker" }]);
    const db = getDb();
    const evidence = async (who: Person) => {
      await db.insert(schema.userContactSchema).values({
        userId: who.user.id,
        contactEmail: `contact-${who.user.id}@example.com`,
        ...audited(who.user.id),
      });
      await db.insert(schema.legalAcceptanceSchema).values({
        userId: who.user.id,
        termsVersion: "t1",
        privacyVersion: "p1",
        healthDataPrivacyVersion: "h1",
        wordingVersion: "w1",
        source: "invite_signup",
        ...audited(who.user.id),
      });
      await db.insert(schema.careGroupConsentSchema).values({
        groupId: group.id,
        userId: who.user.id,
        consentVersion: "c1",
        ...audited(who.user.id),
      });
    };
    await evidence(owner);
    await evidence(other);
    // A consent row outlives its group.
    await db.insert(schema.careGroupConsentSchema).values({
      groupId: randomUUID(),
      userId: owner.user.id,
      consentVersion: "c0",
      ...audited(owner.user.id),
    });

    const { account } = await exportOf(owner);
    expect(account.profile).toMatchObject({ id: owner.user.id, email: owner.user.email, name: "ex-acct" });
    for (const field of ["role", "disabledReason", "groupLimit", "emailKey"])
      expect(account.profile).not.toHaveProperty(field);
    expect(account.preferences).toEqual({});
    expect(account.contacts).toMatchObject({ contactEmail: `contact-${owner.user.id}@example.com` });
    expect(account.legalAcceptances.map((row) => row.userId)).toEqual([owner.user.id]);
    expect(account.consents.map((row) => row.consentVersion).sort()).toEqual(["c0", "c1"]);
    expect(JSON.stringify(account)).not.toContain(other.user.id);
  });

  it("has empty parts for someone with nothing and no group", async () => {
    const alone = await createUser("ex-alone");
    const file = await exportOf(alone);
    expect(file.groups).toEqual([]);
    expect(file.account).toMatchObject({ contacts: null, legalAcceptances: [], consents: [] });
  });
});
