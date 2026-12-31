import { DEFAULT_PASSES, entryProviderId, passKey, passRoundId, providerPlaceId } from "../schema";
import { localDate } from "../../domain/core/entryTiming";
import { uuidV5 } from "../../domain/core/uuidV5";
import { encodeNoteDoc, noteDocFromText } from "../../domain/live-notes/noteYjs";
import { BASICS_ALLERGIES, BASICS_CONDITIONS, BASICS_RECIPIENT, BASICS_USERS, seedRows } from "./basicsGroup";

// The made-up care record of the account Apple's reviewer signs in to
// (ops/app-store.md): "Just the basics" (basicsGroup.ts) as the changes a phone
// uploads, for one account's own group. It reaches a server only through that
// server's API, as anyone's changes do (scripts/reviewAccount.ts): nothing here
// writes to a database, and the seeds keep refusing production (guard.ts).
//
// Every row gets an id of its own, derived from the group, so the same group
// gets the same ids and sending the ops twice makes nothing twice. What the
// services write themselves is left out: a medication's "started" entry, a
// repeating event's visits, a symptom's name in the group's list.

/** The sample's people, by email; everything they did becomes the account's. */
const [OWNER] = BASICS_USERS;

/** Never change it: the ids of a filled group are derived from it. */
const REVIEW_NAMESPACE = "b0f4a3c6-52a7-4f1e-8a55-6c1d9e7b2f48";

/** The conditions were on record before the first medication: about as long as the timeline goes back. */
const ON_RECORD_DAYS = 175;
const DAY = 24 * 60 * 60 * 1000;

export type ReviewOp =
  | { op: "PUT"; table: string; id: string; data: Record<string, unknown> }
  | { op: "DELETE"; table: string; id: string };

const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** A value as a phone's SQLite holds it: JSON as text, a boolean as 1 or 0. */
const cell = (value: unknown) =>
  typeof value === "boolean"
    ? Number(value)
    : value !== null && typeof value === "object"
      ? JSON.stringify(value)
      : (value ?? null);

const cells = (row: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [snake(key), cell(value)]));

/** The Med times every new group starts with, by name. */
export const STARTING_PASSES: readonly string[] = DEFAULT_PASSES.map((pass) => pass.name);

/** The group and account to fill, as `careGroup.create`'s input names them. */
export const REVIEW_RECIPIENT = {
  recipientName: BASICS_RECIPIENT.name,
  preferredName: BASICS_RECIPIENT.preferredName,
  timeZone: BASICS_RECIPIENT.timeZone,
};

/**
 * The sample's record as uploads into `groupId`, all by `userId`, in an order the upload accepts.
 * `startingPassIds`: the Med times every new group starts with, which the sample's own replace.
 */
export const reviewGroupOps = (
  now: number,
  {
    groupId,
    recipientId,
    userId,
    startingPassIds,
  }: { groupId: string; recipientId: string; userId: string; startingPassIds: readonly string[] },
): ReviewOp[] => {
  const rows = seedRows(now);
  const idOf = (sampleId: string) => uuidV5(`${groupId.toLowerCase()}:${sampleId}`, REVIEW_NAMESPACE);
  const refOf = (sampleId: string | null | undefined) => (sampleId ? idOf(sampleId) : null);
  const inGroup = { groupId, recipientId };

  const put = (table: string, id: string, row: Record<string, unknown>): ReviewOp => ({
    op: "PUT",
    table,
    id,
    data: cells(row),
  });
  /** A live document and, when it has words, the update that types them. */
  const document = (id: string, subject: "entry" | "provider", text: string): ReviewOp[] => {
    const made = put("note_document", id, { groupId, subject });
    if (!text) return [made];
    const doc = noteDocFromText(text);
    const data = encodeNoteDoc(doc);
    doc.destroy();
    return [made, put("note_update", idOf(`${id}:text`), { groupId, documentId: id, data })];
  };

  const providers = rows.providers.flatMap(({ id, groupId: _, emergencyRank: _rank, ...provider }) =>
    put("provider", idOf(id), { groupId, ...provider }),
  );
  const places = rows.providerPlaces.map((link) => {
    const ends = { providerId: idOf(link.providerId), placeId: idOf(link.placeId) };
    return put("provider_place", providerPlaceId(ends.providerId, ends.placeId), { groupId, ...ends });
  });
  const providerNotes = rows.providerNotes.flatMap((note) => document(idOf(note.id), "provider", note.text));

  const passes = rows.passes.map(({ id, name, time, sortOrder }) =>
    put("medication_pass", idOf(id), { ...inGroup, name, time, sortOrder }),
  );
  const medications = rows.medications.map(({ row: { id, ...content }, addedAt }) => {
    const { schedule } = content;
    return put("medication", idOf(id), {
      ...content,
      ...inGroup,
      prescriberId: refOf(content.prescriberId),
      pharmacyId: refOf(content.pharmacyId),
      schedule:
        "slots" in schedule
          ? {
              ...schedule,
              slots: schedule.slots.map((slot) =>
                "passId" in slot && slot.passId ? { ...slot, passId: idOf(slot.passId) } : slot,
              ),
            }
          : schedule,
      // The change's time: the service dates its "started" entry by it.
      createdAt: addedAt,
      updatedAt: addedAt,
    });
  });

  const recordedAt = new Date(now - ON_RECORD_DAYS * DAY).toISOString();
  const conditions = BASICS_CONDITIONS.map(({ id, ...condition }) =>
    put("recipient_condition", idOf(id), {
      ...inGroup,
      ...condition,
      createdAt: recordedAt,
      updatedAt: recordedAt,
    }),
  );
  const allergies = BASICS_ALLERGIES.map(({ id, ...allergy }) =>
    put("recipient_allergy", idOf(id), { ...inGroup, ...allergy }),
  );

  const entries = rows.entries.flatMap(({ row: { id, ...entry }, documentText }) => [
    put("timeline_entry", idOf(id), { ...entry, ...inGroup }),
    ...(documentText === null ? [] : document(idOf(id), "entry", documentText)),
  ]);
  const doses = rows.doses.map(({ row: { id, details, ...dose } }) => {
    const { medicationId, passId, passLogId, ...rest } = details;
    const pass = passId && idOf(passId);
    return put("timeline_entry", idOf(id), {
      ...dose,
      ...inGroup,
      details: {
        ...rest,
        medicationId: idOf(medicationId),
        ...(pass && { passId: pass }),
        // One round of a Med time on its day, as the app names it.
        ...(pass &&
          passLogId && {
            passLogId: passRoundId(passKey(pass), localDate(dose.occurredAt, dose.timeZone)),
          }),
      },
    });
  });

  const events = rows.appointments.flatMap(({ id, content, text, providerIds }) => [
    put("timeline_entry", idOf(id), { ...content, ...inGroup }),
    ...document(idOf(id), "entry", text),
    ...providerIds.map((sampleId) => {
      const ends = { entryId: idOf(id), providerId: idOf(sampleId) };
      return put("timeline_entry_provider", entryProviderId(ends.entryId, ends.providerId), {
        groupId,
        ...ends,
      });
    }),
  ]);
  // Without `topped_up_through` the server writes the visits, from today on.
  const series = rows.series.map(({ row: { id, toppedUpThrough: _, ...repeating } }) =>
    put("appointment_series", idOf(id), { ...repeating, ...inGroup }),
  );

  const todos = rows.todos.map((todo) =>
    put("todo", idOf(todo.id), {
      ...inGroup,
      title: todo.title,
      // The helper has no account here, so what was theirs is nobody's yet.
      assigneeId: todo.assignee === OWNER.email ? userId : null,
      dueOn: todo.dueOn,
      dueTime: todo.dueTime,
      doneAt: todo.doneAt,
      providerId: refOf(todo.providerId),
      medicationId: refOf(todo.medicationId),
    }),
  );

  return [
    ...providers,
    ...places,
    ...providerNotes,
    ...startingPassIds.map((id): ReviewOp => ({ op: "DELETE", table: "medication_pass", id })),
    ...passes,
    ...medications,
    ...conditions,
    ...allergies,
    ...entries,
    ...doses,
    ...events,
    ...series,
    ...todos,
  ];
};
