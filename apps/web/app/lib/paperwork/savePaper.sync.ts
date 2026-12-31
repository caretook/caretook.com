import type {
  MedicationUpdateInput,
  TimelineEntryDetails,
  TimelineEntryUpdateInput,
} from "@caretook/data/schema";
import type { PickedPaper } from "../../components/paperwork/PaperFiles";
import type { Refusal } from "../core/api";
import type { MedicationRow, SyncTx } from "../medications/medications.sync";
import type { UndoStays } from "../medications/undoStays";
import type { AddedProviders } from "../providers/providers.sync";
import type { SyncDb } from "../sync/index";
import type { DeviceRow } from "../sync/schema";
import type { EntryRow } from "../timeline/timeline.sync";
import type { GroupDoseRow } from "./groupDoses.sync";
import type { SavedFinds, Written } from "./paperFinds.sync";
import type { PaperPlan } from "./paperPlan";

import { canChangeEntry, canLogEntry, recordUndoAddMetadata, zonedInstant } from "@caretook/data/domain";
import { isLoggerRole } from "@caretook/data/permissions";
import { scan } from "@caretook/data/i18n";
import { entryProviderId, isPaperworkDetails, timelineEntryContentZSchema } from "@caretook/data/schema";
import { eq, inArray } from "drizzle-orm";
import { changedPrior, sameValue } from "../app-shell/editUndo";
import { refuse } from "../core/api";
import { refusalCode } from "../core/outboxRules";
import { rpc } from "../core/rpc";
import { wipesBegun } from "../documents/deviceFiles";
import { discardWaiting, undoWaiting } from "../documents/uploadOutbox";
import {
  claimDoseIds,
  doseRows,
  liveMedicationIn,
  medicationQuery,
  newMedicationDoseRow,
  newMedicationRows,
  planMedicationUpdate,
  removeDoses,
  removeMedications,
  toMedication,
} from "../medications/medications.sync";
import { errorText } from "../i18n/errorText";
import { textOf } from "../i18n/text";
import { takeBackBeside } from "../medications/takeBackBeside.sync";
import { undoStaysText } from "../medications/undoStays";
import { entryProviderRows, plannedProviders, removeProviders } from "../providers/providers.sync";
import { entryEventRow } from "../timeline/entryEvents.sync";
import {
  medications,
  type providers,
  recordTags,
  tags,
  type todos,
  timelineEntries,
  timelineEntryEvents,
  timelineEntryMedications,
  timelineEntryProviders,
  timelineEntryTodos,
} from "../sync/schema";
import { newTagRow, recordTagRow } from "../tags/tags.sync";
import { groupDosesQuery } from "./groupDoses.sync";
import { isLive, prepareFinds, undoFinds, untouched, written } from "./paperFinds.sync";
import { givenTimes, minuteOf } from "./paperPlan";
import { storePaperFiles } from "./storePaperFiles";
import { entryTodoRow } from "../todos/entryTodos.sync";
import { entryMedicationRow } from "../timeline/entryMedications.sync";
import {
  canWrite,
  existingEntry,
  forbidden,
  futureRefusal,
  groupFor,
  invalid,
  newEntryRow,
  nowTimestamp,
  readIn,
  readRows,
  removeEntry,
  toLocalTimestamp,
  toTimelineEntry,
} from "../timeline/timeline.sync";

// A read paper's save on this device, and its Undo. One save is one local transaction, so the group never
// has half a paper: the new contacts, the new medications (each before its "started" entry), the changes and
// stops, the stay and the conditions, the paper's entry, the doses, the tag and what it goes on, the visits and the
// to-dos, then the paper's links to its medications, its contacts, its visits and its to-dos. They
// upload in that order, each row after the ones it names. The paper's files are stored after, on the
// written entry.

/** A paper's own fields, those a save writes. */
type PaperFields = Pick<TimelineEntryUpdateInput, "title" | "occurredAt" | "timeZone" | "allDay" | "details">;

/** What a save wrote, by id: everything its Undo takes back. */
export type SavedPaper = {
  /** The paper's entry; null where the paper wasn't kept. */
  entry: string | null;
  /** That entry as written, where this save made it. */
  paper: Written | null;
  /** Saved onto a paper that stood there already: its own fields before (`prior`), and as written (`wrote`). */
  onto: { prior: PaperFields; wrote: PaperFields } | null;
  /** The new medications, by the plan's row: each one's id, its "started" entry, and whether it took the tag. */
  medications: { row: number; id: string; entry: string | null; tagged: boolean }[];
  /**
   * The medications changed or stopped, by the plan's row: the fields the save changed as they were before
   * (`prior`) and as it wrote them (`wrote`, with what a stop says beside its status). One the save left as it was is not here.
   */
  changes: { row: number; id: string; prior: MedicationUpdateInput; wrote: MedicationUpdateInput }[];
  /** The doses logged, in the plan's order, each as written with its tag's links (`record_tag`). */
  doses: (Written & { tags: string[] })[];
  /** The tag put on the doses and the tagged medications; `made`: this save added it to the group. */
  tag: { id: string; made: boolean } | null;
  /** The paper's links to its medications (`timeline_entry_medication`). */
  links: string[];
  /** The new contacts, and the places made for them. */
  contacts: AddedProviders;
  /** The paper's links to its contacts (`timeline_entry_provider`). */
  about: string[];
  /** The paper's links to events (`timeline_entry_event`). */
  events: string[];
  /** The stay, visits, to-dos and conditions it made. */
  finds: SavedFinds;
  /** The paper's links to to-dos (`timeline_entry_todo`). */
  todoLinks: string[];
  /** The files stored on the entry, uploaded or waiting to be. */
  files: string[];
};

/** `row` of a refusal: the plan's row the save stopped on, where one is at fault. */
export type SavePaperResult = ({ ok: true } & SavedPaper) | (Refusal & { row?: number });

/** What an Undo left, for its toast: the names (`stays`) and the sentence that says them, null when nothing stays. */
export type PaperUndone = { ok: true; stays: UndoStays; text: string | null } | Refusal;

const medicationGone = refuse("That medication is gone. It may have been deleted.");
const changedSince = refuse("That medication was changed after the paper was read.");
const changedTwice = refuse("Two rows change that medication. Untick one of them.");
const paperGone = refuse("That paper was deleted meanwhile. Save again to add it as a new one.");
const contactGone = refuse("That contact is gone. It may have been deleted.");
const eventGone = refuse("That event is gone. It may have been deleted.");
const todoGone = refuse("That todo is gone. It may have been deleted.");
const tagGone = refuse("That tag is gone. It may have been deleted.");
const noRecipient = refuse("This care group has no care recipient yet");

/** What says why and when a medication stopped: cleared with it as its status goes back to current. */
const STOP_FIELDS = ["stoppedOn", "stopReason", "stopNote"];

type Judged = PaperPlan["changes"][number]["judged"];

/** A live medication of the group as this device has it now, or null. */
const liveMedication = async (db: SyncDb, groupId: string, id: string) => {
  const [row] = await readRows<MedicationRow>(db, medicationQuery(id));
  const medication = row ? toMedication(row) : null;
  return medication && !medication.deletedAt && medication.groupId === groupId ? medication : null;
};

/** Whether a medication is still what its row was judged by. */
const asJudged = (
  now: { strength: string | null; directions: string | null; schedule: unknown; status: string | null },
  judged: Judged,
) =>
  now.status === judged.status &&
  sameValue(now.strength, judged.strength) &&
  sameValue(now.directions, judged.directions) &&
  (judged.schedule === undefined || sameValue(now.schedule, judged.schedule));

/** A medication found changed inside the save's transaction: thrown, so the transaction writes nothing. */
class ChangedMeanwhile extends Error {
  row: number;
  constructor(row: number) {
    super(changedSince.error);
    this.row = row;
  }
}

/** The paper saved onto was deleted before the save's transaction: thrown, as `ChangedMeanwhile` is. */
class PaperGoneMeanwhile extends Error {}

type NewTagRow = Extract<Awaited<ReturnType<typeof newTagRow>>, { ok: true }>["row"];

/** The plan's tag, checked: the group's own (`row` null), or the row of one to make by `createTag`'s rule. */
const plannedTag = async (
  db: SyncDb,
  groupId: string,
  wanted: PaperPlan["tag"],
): Promise<{ ok: true; tag: { id: string; row: NewTagRow } | null } | Refusal> => {
  if (!wanted) return { ok: true, tag: null };
  if ("create" in wanted) {
    const planned = await newTagRow(db, groupId, wanted.create);
    return planned.ok ? { ok: true, tag: { id: planned.id, row: planned.row } } : planned;
  }
  const [has] = await readRows<DeviceRow<typeof tags, "id">>(db, {
    sql: "SELECT id FROM tag WHERE id = ? AND group_id = ?",
    params: [wanted.id, groupId],
  });
  return has ? { ok: true, tag: { id: has.id, row: null } } : tagGone;
};

const fieldsOf = (entry: {
  title?: string | null;
  occurredAt: string;
  timeZone: string;
  allDay?: boolean | null;
  details?: TimelineEntryDetails | null;
}): Required<PaperFields> => ({
  title: entry.title ?? null,
  occurredAt: new Date(entry.occurredAt).toISOString(),
  timeZone: entry.timeZone,
  allDay: !!entry.allDay,
  details: isPaperworkDetails(entry.details) ? entry.details : null,
});

/** The entry a paper is saved as, by the schema every entry is checked by. */
const paperContent = ({ title, day, time, summary, timeZone }: NonNullable<PaperPlan["entry"]>) => {
  const at = zonedInstant(day, time ?? "00:00", timeZone);
  return timelineEntryContentZSchema.safeParse({
    kind: "paperwork",
    // A day that is none is refused by the schema, on its field.
    occurredAt: Number.isNaN(at.getTime()) ? "" : at.toISOString(),
    timeZone,
    allDay: time === null,
    title: title?.trim() || null,
    details: summary?.trim() ? { summary } : null,
  });
};

/**
 * Save a read paper: everything `plan` names in one local transaction, in the plan's order, then `files` on
 * the paper's entry, one after another. All or none: every check runs before the transaction opens, and a
 * refusal names the plan's row at fault. The medications a change or a stop was judged by are read again
 * inside the transaction: one whose strength, directions or status is no longer so stops the save on its
 * row, with nothing written; a dose its medication has been given at that minute since is left out. A plan of the entry alone (who may log but not write) writes the entry and
 * the files. One of `files` that is `stored` is on `onto` already, and is stored only where that paper is gone.
 * `onto`: a paper the group may have already (one given its title before its files), which the save
 * then writes on; with none there of that id, the entry is a new one. A plan with no `entry` saves what was ticked
 * and keeps nothing of the paper: no entry, no link to one, no file. The answer names every row written, for
 * `undoPaper`.
 */
export const savePaper = async (
  db: SyncDb,
  groupId: string,
  plan: PaperPlan,
  files: readonly PickedPaper[] = [],
  { onto: ontoId }: { onto?: string } = {},
): Promise<SavePaperResult> => {
  const group = await groupFor(db, groupId);
  if (!isLoggerRole(group?.role)) return forbidden as Refusal;
  if (!group?.recipient) return noRecipient;
  const beyondEntry =
    [
      plan.medications,
      plan.changes,
      plan.doses,
      plan.links,
      plan.contacts.rows,
      plan.about,
      plan.events,
      plan.todoLinks,
      ...Object.values(plan.finds),
    ].some((some) => some.length > 0) || !!plan.tag;
  if (beyondEntry && !(await canWrite(db, groupId))) return forbidden as Refusal;
  // Signing out from here on keeps every one of the files off the device.
  const since = wipesBegun();

  const paper = plan.entry && paperContent(plan.entry);
  if (paper && !paper.success) return invalid(paper.error) as Refusal;
  const content = paper?.data ?? null;
  if (content) {
    if (!canLogEntry(group.role, content.kind, content)) return forbidden as Refusal;
    const future = futureRefusal(content.kind, content.occurredAt);
    if (future) return future as Refusal;
  }

  let contacts: Extract<Awaited<ReturnType<typeof plannedProviders>>, { ok: true }> | null = null;
  if (plan.contacts.rows.length) {
    const planned = await plannedProviders(db, groupId, plan.contacts);
    if (!planned.ok) return planned;
    contacts = planned;
  }
  const adding = new Set(plan.contacts.rows.map((row) => row.id));
  const named = [...plan.about, ...plan.finds.visits.flatMap(({ people }) => people)];
  const own = [...new Set(named)].filter((id) => !adding.has(id));
  const live = await readRows<DeviceRow<typeof providers, "id">>(db, {
    sql: `SELECT id FROM provider WHERE deleted_at IS NULL AND group_id = ?
          AND id IN (SELECT value FROM json_each(?)) ORDER BY id`,
    params: [groupId, JSON.stringify(own)],
  });
  if (live.length < own.length) return contactGone;
  const eventsHere = plan.events.filter((id) => !plan.finds.visits.some((one) => one.id === id));
  const liveEvents = await readRows<DeviceRow<typeof timelineEntries, "id">>(db, {
    sql: `SELECT id FROM timeline_entry WHERE deleted_at IS NULL AND kind = 'event' AND group_id = ?
          AND id IN (SELECT value FROM json_each(?)) ORDER BY id`,
    params: [groupId, JSON.stringify(eventsHere)],
  });
  if (liveEvents.length < eventsHere.length) return eventGone;
  const todosHere = plan.todoLinks.filter((id) => !plan.finds.todos.some((one) => one.id === id));
  const liveTodos = await readRows<DeviceRow<typeof todos, "id">>(db, {
    sql: `SELECT id FROM todo WHERE deleted_at IS NULL AND group_id = ?
          AND id IN (SELECT value FROM json_each(?)) ORDER BY id`,
    params: [groupId, JSON.stringify(todosHere)],
  });
  if (liveTodos.length < todosHere.length) return todoGone;
  const finds = await prepareFinds(db, groupId, group.recipient.id, plan.finds, adding);
  if (!finds.ok) return finds;

  // New medications, by the row that adds each.
  const added = new Map<number, Exclude<Awaited<ReturnType<typeof newMedicationRows>>, Refusal>>();
  for (const { row, content: input } of plan.medications) {
    const rows = await newMedicationRows(db, groupId, input);
    if ("ok" in rows) return { ...rows, row };
    added.set(row, rows);
  }

  const changes: {
    row: number;
    id: string;
    judged: Judged;
    prior: MedicationUpdateInput;
    guarded: string[];
    wrote: MedicationUpdateInput;
    write: NonNullable<Extract<Awaited<ReturnType<typeof planMedicationUpdate>>, { ok: true }>["write"]>;
  }[] = [];
  const changed = new Set<string>();
  for (const { row, id, judged, patch: asked } of plan.changes) {
    const before = await liveMedication(db, groupId, id);
    if (!before) return { ...medicationGone, row };
    // A paper dated before the day the medication says it started (the day it was added, often) can't stop it
    // on its own day: it is stopped on a day nobody knows.
    const patch =
      asked.stoppedOn && before.startedOn && asked.stoppedOn < before.startedOn
        ? { ...asked, stoppedOn: null }
        : asked;
    // Each write is planned from the medication as it is now: a second one of the same would not see the first.
    if (changed.has(id)) return { ...changedTwice, row };
    if (!asJudged(before, judged)) return { ...changedSince, row };
    changed.add(id);
    const planned = await planMedicationUpdate(db, id, patch);
    if (!planned.ok) return { ...planned, row };
    if (!planned.write) continue;
    const prior = changedPrior(before, patch) as MedicationUpdateInput;
    // A strength goes back as the ingredients it was made from: its text would lose what the amounts are
    // for, and may be longer than a typed strength may be, and be refused.
    if ("strength" in prior) {
      delete prior.strength;
      prior.ingredients = before.ingredients;
    }
    // Putting the status back clears why and when it stopped: those too must still be as this save left them.
    const guarded = [...Object.keys(prior), ...("status" in prior ? STOP_FIELDS : [])];
    changes.push({ row, id, judged, prior, guarded, wrote: {}, write: planned.write });
  }

  const now = nowTimestamp();
  let doses: (typeof timelineEntries.$inferInsert)[] = [];
  /** The group's own medication each dose goes on; one of a medication this save adds has none here. */
  const onto = new Map<(typeof doses)[number], string>();
  for (const { row, medication, dose } of plan.doses) {
    // The server takes no dose ahead of now, and by then the rest of the paper would stand without it.
    const ahead = futureRefusal("dose", dose.occurredAt);
    if (ahead) return { ...(ahead as Refusal), row };
    if ("id" in medication) {
      const planned = await doseRows(db, groupId, [{ ...dose, medicationId: medication.id }]);
      if (!planned.ok) return { ...planned, row };
      doses.push(...planned.rows);
      for (const one of planned.rows) onto.set(one, medication.id);
      continue;
    }
    const fresh = added.get(medication.row)?.medication;
    if (!fresh) return { ...medicationGone, row };
    const made = newMedicationDoseRow(fresh, dose, {
      id: crypto.randomUUID(),
      now,
      groupId,
      userId: db.userId,
    });
    if ("ok" in made) return { ...made, row };
    doses.push(made);
  }

  const plannedFor = await plannedTag(db, groupId, plan.tag);
  if (!plannedFor.ok) return plannedFor;
  const { tag } = plannedFor;

  const linked: string[] = [];
  for (const ref of plan.links) {
    if ("row" in ref) {
      const made = added.get(ref.row)?.medication.id;
      if (!made) return { ...medicationGone, row: ref.row };
      linked.push(made);
      continue;
    }
    if (!(await liveMedication(db, groupId, ref.id))) {
      // A link has no row of its own: the row that changes the medication or logs its doses, where one does.
      const row =
        plan.changes.find((one) => one.id === ref.id)?.row ??
        plan.doses.find(({ medication }) => "id" in medication && medication.id === ref.id)?.row;
      return { ...medicationGone, ...(row !== undefined && { row }) };
    }
    linked.push(ref.id);
  }

  const there = ontoId && content ? await existingEntry(db, ontoId) : null;
  const before = there?.kind === "paperwork" && there.groupId === groupId ? there : null;
  if (before && !canChangeEntry({ role: group.role, userId: db.userId, entry: before }))
    return forbidden as Refusal;
  const entry =
    content &&
    newEntryRow(content, {
      id: before?.id ?? crypto.randomUUID(),
      groupId,
      recipientId: group.recipient.id,
      userId: db.userId,
      now,
    });
  const tagged = plan.medications.flatMap(({ row, tagged: takes }) =>
    takes && tag ? [added.get(row)!.medication.id] : [],
  );
  let tagMade = false;
  let prior: PaperFields | null = null;
  let made: Written | null = null;
  const logged: SavedPaper["doses"] = [];
  // Every one of these links is the paper's own: with none kept, there are none.
  let links = entry
    ? linked.map((medicationId) => entryMedicationRow(db, groupId, entry.id, medicationId))
    : [];
  let about = entry ? await entryProviderRows(db, groupId, entry.id, plan.about) : [];
  let events = entry ? plan.events.map((eventId) => entryEventRow(db, groupId, entry.id, eventId)) : [];
  let todoLinks = entry ? plan.todoLinks.map((id) => entryTodoRow(db, groupId, entry.id, id)) : [];
  try {
    await db.drizzle.transaction(async (tx) => {
      await contacts?.write(tx);
      for (const { medication, entry: started } of added.values()) {
        await tx.insert(medications).values(medication);
        if (started) await tx.insert(timelineEntries).values(started);
      }
      for (const change of changes) {
        const [row] = await readIn<MedicationRow>(tx, medicationQuery(change.id));
        const stored = row ? toMedication(row) : null;
        if (!stored || stored.deletedAt || !asJudged(stored, change.judged))
          throw new ChangedMeanwhile(change.row);
        await change.write(tx);
        const after = (await liveMedicationIn(tx, change.id)) as Record<string, unknown> | null;
        change.wrote = Object.fromEntries(change.guarded.map((key) => [key, after?.[key] ?? null]));
      }
      await finds.write(tx);
      if (entry && before) {
        const { title, occurredAt, timeZone, allDay, details, updatedAt, updatedBy } = entry;
        // What an Undo puts back is what this write goes over, an edit that came in meanwhile too.
        prior = await entryIn(tx, entry.id);
        if (!prior) throw new PaperGoneMeanwhile();
        await tx
          .update(timelineEntries)
          .set({ title, occurredAt, timeZone, allDay, details, updatedAt, updatedBy })
          .where(eq(timelineEntries.id, entry.id));
        // What was linked to it by hand is linked already, and stays at an Undo.
        const has = await tx
          .select({ id: timelineEntryMedications.id })
          .from(timelineEntryMedications)
          .where(eq(timelineEntryMedications.entryId, entry.id))
          .orderBy(timelineEntryMedications.id);
        links = links.filter((link) => !has.some(({ id }) => id === link.id));
        const hasAbout = await tx
          .select({ id: timelineEntryProviders.id })
          .from(timelineEntryProviders)
          .where(eq(timelineEntryProviders.entryId, entry.id))
          .orderBy(timelineEntryProviders.id);
        about = about.filter((link) => !hasAbout.some(({ id }) => id === link.id));
        const hasEvents = await tx
          .select({ id: timelineEntryEvents.id })
          .from(timelineEntryEvents)
          .where(eq(timelineEntryEvents.entryId, entry.id))
          .orderBy(timelineEntryEvents.id);
        events = events.filter((link) => !hasEvents.some(({ id }) => id === link.id));
        const hasTodos = await tx
          .select({ id: timelineEntryTodos.id })
          .from(timelineEntryTodos)
          .where(eq(timelineEntryTodos.entryId, entry.id))
          .orderBy(timelineEntryTodos.id);
        todoLinks = todoLinks.filter((link) => !hasTodos.some(({ id }) => id === link.id));
      } else if (entry) {
        await tx.insert(timelineEntries).values(entry);
        made = await written(tx, "timeline_entry", entry.id);
      }
      // One logged since the plan was made, here or synced down from another phone, isn't logged again.
      const given = givenTimes(await readIn<GroupDoseRow>(tx, groupDosesQuery(groupId)));
      doses = doses.filter((dose) => {
        const at = minuteOf(String(dose.occurredAt));
        return !given[onto.get(dose) ?? ""]?.some((one) => minuteOf(one) === at);
      });
      await claimDoseIds(tx, doses);
      let doseTags: ReturnType<typeof recordTagRow>[] = [];
      for (const dose of doses) await tx.insert(timelineEntries).values(dose);
      if (tag && doses.length + tagged.length > 0) {
        if (tag.row) {
          // Looked up inside the write: the same name made on another device may have synced down since.
          const [has] = await tx.select({ id: tags.id }).from(tags).where(eq(tags.id, tag.row.id)).limit(1);
          if (!has) await tx.insert(tags).values(tag.row);
          tagMade = !has;
        }
        const onDoses = doses.map((dose) => recordTagRow(db, groupId, tag.id, "entry", dose.id));
        const onMedications = tagged.map((id) => recordTagRow(db, groupId, tag.id, "medication", id));
        for (const row of [...onDoses, ...onMedications]) await tx.insert(recordTags).values(row);
        doseTags = onDoses;
      }
      for (const { id } of doses)
        logged.push({
          ...(await written(tx, "timeline_entry", id)),
          tags: doseTags.flatMap((link) => (link.entryId === id ? [link.id] : [])),
        });
      await finds.writeNext(tx);
      for (const link of links) await tx.insert(timelineEntryMedications).values(link);
      for (const link of about) await tx.insert(timelineEntryProviders).values(link);
      for (const link of events) await tx.insert(timelineEntryEvents).values(link);
      for (const link of todoLinks) await tx.insert(timelineEntryTodos).values(link);
    });
  } catch (error) {
    if (error instanceof ChangedMeanwhile) return { ...changedSince, row: error.row };
    if (error instanceof PaperGoneMeanwhile) return paperGone;
    throw error;
  }

  const stored = entry
    ? await storePaperFiles(db, {
        groupId,
        entryId: entry.id,
        files: files.filter((one) => !(before && one.stored)).map((one) => one.file),
        since,
      })
    : [];
  return {
    ok: true,
    entry: entry?.id ?? null,
    paper: made,
    onto: content && prior && { prior, wrote: fieldsOf(content) },
    medications: plan.medications.map(({ row, tagged: takes }) => {
      const rows = added.get(row)!;
      return { row, id: rows.medication.id, entry: rows.entry?.id ?? null, tagged: takes && !!tag };
    }),
    changes: changes.map(({ row, id, prior, wrote }) => ({ row, id, prior, wrote })),
    doses: logged,
    tag: tag && { id: tag.id, made: tagMade },
    links: links.map((link) => link.id),
    contacts: contacts?.added ?? { ids: [], links: [] },
    about: about.map((link) => link.id),
    events: events.map((link) => link.id),
    finds: finds.saved,
    todoLinks: todoLinks.map((link) => link.id),
    files: stored,
  };
};

/** A live entry's fields that a paper's save writes, read inside a write. */
const entryIn = async (tx: SyncTx, id: string) => {
  const [row] = await readIn<EntryRow>(tx, {
    sql: "SELECT * FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [id],
  });
  const entry = row && toTimelineEntry(row);
  return entry ? fieldsOf(entry) : null;
};

/**
 * The one way an Undo here puts a record back: read (`read`) and judged in the transaction that writes it, so an
 * edit that a sync brings in at any moment before is somebody's, and stays. `same`: whether a field still is as
 * the save wrote it (`wrote`). False: gone, or left as it is.
 */
const putBack = (
  db: SyncDb,
  wrote: object,
  read: (tx: SyncTx) => Promise<object | null>,
  write: (tx: SyncTx, same: (key: string) => boolean) => Promise<boolean>,
): Promise<boolean> =>
  db.drizzle.transaction(async (tx) => {
    const now = await read(tx);
    return (
      !!now &&
      write(tx, (key) =>
        sameValue((now as Record<string, unknown>)[key], (wrote as Record<string, unknown>)[key]),
      )
    );
  });

/** How a kept paper is said: its title, or its kind where it has none. */
const paperName = ({ wrote }: Written) =>
  typeof wrote.title === "string" && wrote.title ? wrote.title : textOf(scan)("undoStays.paper");

/** The doses that stay, by their medications' names, each once; none of a medication said to stay itself (`said`). */
const doseNames = async (db: SyncDb, doses: readonly Written[], said: readonly string[]) => {
  const names = await readRows<DeviceRow<typeof medications, "name">>(db, {
    sql: "SELECT DISTINCT name FROM medication WHERE id IN (SELECT value FROM json_each(?)) ORDER BY name",
    params: [
      JSON.stringify(doses.map(({ wrote }) => (wrote.details as { medicationId?: string }).medicationId)),
    ],
  });
  return names.flatMap(({ name }) =>
    name && !said.includes(name) ? [textOf(scan)("undoStays.dose", { name })] : [],
  );
};

/**
 * Undo `savePaper`, as one action, taking back exactly what it wrote (`saved`):
 * 1. its doses go (one changed or used since stays, and is said), each delete naming its tag link, which the server
 *    takes with a dose it lets go; the paper's links to what the save made are deleted, for a link is a use that would
 *    keep a new one (all of the save's, on a paper that stood there already); then the to-dos, visits, conditions and care periods it made go
 *    (`undoFinds`: one changed or used since stays, and is said);
 * 2. each change and stop is put back, the fields the save changed at the values they had before, unless
 *    somebody has changed one of them since: that medication is left as it is, and said;
 * 3. the new medications go with their "started" entries (`removeMedications`: one changed or used since
 *    stays, and is said). A new medication's tag link is not deleted here: it is named on the delete, and
 *    the server takes it with a medication it lets go;
 * 4. the new contacts go, with the places made for them (`removeProviders`: one changed or used since stays, and is
 *    said);
 * 5. the paper's entry goes (one changed or used since stays, and is said, with its files and its links to what the
 *    group had already; the server judges that and the doses again, as `undoFinds` says, so files still waiting to
 *    upload wait for its answer, `undoWaiting`). One that stood there already loses the save's files, gets its own
 *    fields back and stays; one that wasn't kept has none. And last the tag, if the save made it and nothing else has used it since.
 */
export const undoPaper = async (db: SyncDb, groupId: string, saved: SavedPaper): Promise<PaperUndone> => {
  const beyondEntry =
    [
      saved.medications,
      saved.changes,
      saved.doses,
      saved.links,
      saved.contacts.ids,
      saved.about,
      saved.events,
      saved.todoLinks,
      saved.finds.periods,
      saved.finds.conditions,
      saved.finds.visits,
      saved.finds.todos,
    ].some((some) => some.length > 0) || !!saved.tag;
  if (beyondEntry && !(await canWrite(db, groupId))) return forbidden as Refusal;

  const { paper } = saved;
  // The rows on the paper that are this save's own, no use of it.
  const ownRows = [saved.links, saved.about, saved.events, saved.todoLinks, saved.files].flat();
  const changedPaper = async () =>
    !!paper && (await isLive(db, paper)) && !(await untouched(db, paper, ownRows));
  const paperStays = await changedPaper();

  // Each leaves the list as it goes: an Undo tried again after a refusal goes on from there.
  // Only those put on a paper that stood there: a new one's wait for what becomes of it (below).
  for (let id = saved.onto && saved.files[0]; id; id = saved.files[0]) {
    const waited = await discardWaiting(id);
    if (!waited || waited.confirmed || waited.uploaded) {
      try {
        await rpc.documents.remove({ id }, { context: { forUser: db.userId } });
      } catch (error) {
        // One taken off the paper since is gone already.
        if (refusalCode(error) !== "documentService:notFound") return refuse(errorText(error));
      }
    }
    saved.files.shift();
  }
  const keptDoses: Written[] = [];
  const doses: SavedPaper["doses"] = [];
  for (const dose of saved.doses)
    if ((await isLive(db, dose)) && !(await untouched(db, dose, dose.tags))) keptDoses.push(dose);
    else doses.push(dose);
  const tagsOn = new Map(doses.map(({ id, tags }) => [id, tags]));
  const removed = await removeDoses(
    db,
    doses.map(({ id }) => id),
    { metadata: (id) => recordUndoAddMetadata(tagsOn.get(id)) },
  );
  if (!removed.ok) return removed;
  /**
   * Of the paper's links, those to go here: of a new paper, only the ones to what this save made. Its others go with it
   * on the server, named on its delete, as a dose's tag does: deleted here, a paper the server keeps would lose them.
   */
  const going = (
    links: readonly string[],
    linkTo: (id: string) => { id: string },
    made: readonly string[],
  ) => {
    const toMade = new Set(made.map((id) => linkTo(id).id));
    return links.filter((link) => !paper || toMade.has(link));
  };
  const on = saved.entry ?? "";
  const links = going(
    saved.links,
    (id) => entryMedicationRow(db, groupId, on, id),
    saved.medications.map(({ id }) => id),
  );
  const about = going(saved.about, (id) => ({ id: entryProviderId(on, id) }), saved.contacts.ids);
  const events = going(
    saved.events,
    (id) => entryEventRow(db, groupId, on, id),
    saved.finds.visits.map(({ id }) => id),
  );
  const todoLinks = going(
    saved.todoLinks,
    (id) => entryTodoRow(db, groupId, on, id),
    saved.finds.todos.map(({ id }) => id),
  );
  if ([links, about, events, todoLinks].some((some) => some.length))
    await db.drizzle.transaction(async (tx) => {
      if (links.length)
        await tx.delete(timelineEntryMedications).where(inArray(timelineEntryMedications.id, links));
      if (about.length)
        await tx.delete(timelineEntryProviders).where(inArray(timelineEntryProviders.id, about));
      if (events.length) await tx.delete(timelineEntryEvents).where(inArray(timelineEntryEvents.id, events));
      if (todoLinks.length)
        await tx.delete(timelineEntryTodos).where(inArray(timelineEntryTodos.id, todoLinks));
    });
  const finds = await undoFinds(db, groupId, saved.finds);
  if (!finds.ok) return finds;

  const left: string[] = [];
  for (const { id, prior, wrote } of saved.changes) {
    const now = await liveMedication(db, groupId, id);
    if (!now) continue;
    const planned = await planMedicationUpdate(db, id, prior);
    const back =
      planned.ok &&
      (await putBack(
        db,
        wrote,
        (tx) => liveMedicationIn(tx, id),
        async (tx, same) => {
          if (!Object.keys(wrote).every(same)) return false;
          await planned.write?.(tx);
          return true;
        },
      ));
    if (!back) left.push(now.name);
  }

  const fresh = saved.medications.map((one) => one.id);
  if (fresh.length) {
    const { tag } = saved;
    // What is left says which stayed; the answer only says that some did.
    await removeMedications(db, groupId, {
      medications: fresh,
      entries: saved.medications.flatMap((one) => (one.entry ? [one.entry] : [])),
      links: Object.fromEntries(
        saved.medications.flatMap((one) =>
          one.tagged && tag ? [[one.id, { tagIds: [tag.id], conditionIds: [] }]] : [],
        ),
      ),
    });
    const kept = await readRows<DeviceRow<typeof medications, "name">>(db, {
      sql: `SELECT name FROM medication WHERE deleted_at IS NULL AND group_id = ?
            AND id IN (SELECT value FROM json_each(?)) ORDER BY name, id`,
      params: [groupId, JSON.stringify(fresh)],
    });
    left.push(...kept.map((one) => one.name ?? ""));
  }

  let leftContacts: string[] = [];
  if (saved.contacts.ids.length) {
    // Its answer only says that some stayed: which, is read here.
    await removeProviders(db, saved.contacts);
    const kept = await readRows<DeviceRow<typeof providers, "name">>(db, {
      sql: `SELECT name FROM provider WHERE deleted_at IS NULL AND group_id = ?
            AND id IN (SELECT value FROM json_each(?)) ORDER BY name, id`,
      params: [groupId, JSON.stringify(saved.contacts.ids)],
    });
    leftContacts = kept.map((one) => one.name ?? "");
  }

  const leftPaper: string[] = [];
  const { entry } = saved;
  if (entry && saved.onto) {
    const { prior, wrote } = saved.onto;
    const [now, group] = [await existingEntry(db, entry), await groupFor(db, groupId)];
    if (now && !canChangeEntry({ role: group?.role, userId: db.userId, entry: now }))
      return forbidden as Refusal;
    await putBack(
      db,
      wrote,
      (tx) => entryIn(tx, entry),
      async (tx, same) => {
        // Its day and its time are one: a new day never gets the old one's clock.
        const day = ["occurredAt", "timeZone", "allDay"];
        const back = Object.fromEntries(
          // A field somebody changed since is left as they put it.
          Object.entries(changedPrior(prior, wrote)).filter(([key]) =>
            day.includes(key) ? day.every(same) : same(key),
          ),
        ) as PaperFields;
        if (!Object.keys(back).length) return false;
        const { occurredAt, allDay, details, ...rest } = back;
        await tx
          .update(timelineEntries)
          .set({
            ...rest,
            ...(occurredAt && { occurredAt: toLocalTimestamp(occurredAt) }),
            ...(allDay !== undefined && { allDay: allDay ? 1 : 0 }),
            ...(details !== undefined && { details: details && JSON.stringify(details) }),
            updatedAt: nowTimestamp(),
            updatedBy: db.userId,
          })
          .where(eq(timelineEntries.id, entry));
        return true;
      },
    );
  } else if (paper) {
    // Judged again: an edit may have come in since.
    if (paperStays || (await changedPaper())) leftPaper.push(paperName(paper));
    else {
      await undoWaiting(saved.files);
      const deleted = new Set([links, about, events, todoLinks].flat());
      const own = ownRows.filter((id) => !deleted.has(id));
      const gone = await removeEntry(db, paper.id, { metadata: recordUndoAddMetadata(own) });
      if (!gone.ok) return gone;
    }
  }
  let leftTags: string[] = [];
  if (saved.tag?.made) {
    // With no new medication, no id stands in for one: no medication has it.
    const [first = "", ...rest] = fresh;
    const beside = { contacts: [], medTimes: [], tags: [saved.tag.id] };
    leftTags = (
      await takeBackBeside(db, groupId, first, beside, {
        medications: rest,
        entries: doses.map(({ id }) => id),
      })
    ).tags;
  }
  const stays: UndoStays = {
    medications: left,
    contacts: leftContacts,
    medTimes: [],
    tags: leftTags,
    others: [...leftPaper, ...(await doseNames(db, keptDoses, left)), ...finds.left],
  };
  return { ok: true, stays, text: undoStaysText(stays) };
};
