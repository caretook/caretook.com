import type { Language } from "../db/schema/app-shell/language";
import type { ReminderLead } from "../db/schema";
import type { Tx } from "../db";

import { and, eq, getTableColumns, gte, inArray, isNull, lt, notInArray, or, sql } from "drizzle-orm";
import { EASY_ROLE_NAMES } from "../constants";
import { dbMayFail, txOrDb } from "../db";
import {
  careGroupMemberSchema,
  careGroupSchema,
  careRecipientSchema,
  hasDetailsConsent,
  memberCalendarSettingSchema,
  providerSchema,
  reminderOverrideSchema,
  savedOrDefault,
  todoSchema,
  timelineEntryProviderSchema,
  timelineEntrySchema,
  userSchema,
} from "../db/schema";
import { DAY_MS } from "../domain/core/time";
import { isError } from "../errors";
import { appSettingModel } from "../models";
import type { CalendarEntryInput, CalendarTodoInput } from "../domain/calendars/calendarItems";
import type { ReminderOverrideRule } from "../domain/calendars/reminderPlan";
import type { HeldTodo } from "../domain/todos/todoRules";
import type { DosePushKind } from "../domain/medications/dosePush";
import type { AppError } from "../errors";

// What the reminder sweep reads, as the system: for
// every group where a current member has reminders on, its recipient, those
// members (address, language, leads), the appointments and their
// assignees' open todos (by account, or as the saved person linked to it) starting in a window, and those members' overrides.
// Not a model service: one sweep reads across groups with direct queries,
// like the outbox's. The sweep itself (planning, notify) is
// @caretook/notifications' `sweepReminders`.
//
// `calendars.lastReminderRunAt` is an app setting row the sweep keeps (not
// in the staff registry, APP_SETTINGS): locked for the sweep's transaction,
// so two runs at once queue up.
//
// `dosePushInputs` is the dose pings' (`sweepDosePush`): who wants which, by
// group. It keeps no last run: each run asks what is due now.

export const LAST_RUN_KEY = "calendars.lastReminderRunAt";

export type ReminderRecipientMember = {
  userId: string;
  email: string;
  /** Their saved language, else English: the reminder's words. */
  language: Language;
  leads: ReminderLead[];
};

export type ReminderTodoInput = CalendarTodoInput & HeldTodo & { createdAt: string };

export type ReminderGroupInputs = {
  groupId: string;
  recipient: { displayName: string; timeZone: string };
  members: ReminderRecipientMember[];
  entries: CalendarEntryInput[];
  todos: ReminderTodoInput[];
  overrides: ReminderOverrideRule[];
};

const query = <T>(fn: () => Promise<T>) => dbMayFail(fn, "calendarReminderService:query");

/** The last sweep's `now`, locked until `tx` ends; null before the first. */
export const lockLastRun = async (tx: Tx) => {
  const row = await appSettingModel.getForUpdate(tx, LAST_RUN_KEY);
  if (isError(row)) return row;
  const value = typeof row?.value === "string" ? Date.parse(row.value) : NaN;
  return Number.isFinite(value) ? new Date(value) : null;
};

/** Record this sweep's `now`. */
export const setLastRun = async (tx: Tx, now: Date) => {
  const put = await appSettingModel.put(tx, LAST_RUN_KEY, now.toISOString(), null);
  return isError(put) ? put : null;
};

/**
 * Every group with a member who has reminders on, and what its reminders
 * need, for items starting in `[from, to)` (all-day ones and todos by
 * their day, a day either side). Disabled accounts and former members are
 * left out (a member's settings also go when they leave).
 */
export const reminderInputs = async ({ from, to, tx }: { from: Date; to: Date; tx?: Tx }) => {
  const db = txOrDb(tx);
  const setting = memberCalendarSettingSchema;
  const members = await query(() =>
    db
      .select({
        groupId: setting.groupId,
        userId: setting.userId,
        email: userSchema.email,
        preferences: userSchema.preferences,
        leads: setting.reminderLeads,
      })
      .from(setting)
      .innerJoin(
        careGroupMemberSchema,
        and(
          eq(careGroupMemberSchema.groupId, setting.groupId),
          eq(careGroupMemberSchema.userId, setting.userId),
        ),
      )
      .innerJoin(userSchema, eq(userSchema.id, setting.userId))
      .where(and(eq(setting.remindersOn, true), isNull(userSchema.disabledAt))),
  );
  if (isError(members)) return members;
  if (!members.length) return [] as ReminderGroupInputs[];

  const groupIds = [...new Set(members.map((m) => m.groupId))];
  const userIds = [...new Set(members.map((m) => m.userId))];
  const fromIso = new Date(from.getTime() - DAY_MS).toISOString();
  const toIso = to.toISOString();
  const fromDay = fromIso.slice(0, 10);
  const toDay = new Date(to.getTime() + DAY_MS).toISOString().slice(0, 10);

  const groups = await query(() =>
    db
      .select({
        groupId: careGroupSchema.id,
        name: careRecipientSchema.name,
        preferredName: careRecipientSchema.preferredName,
        timeZone: careRecipientSchema.timeZone,
      })
      .from(careGroupSchema)
      .innerJoin(careRecipientSchema, eq(careRecipientSchema.groupId, careGroupSchema.id))
      .where(inArray(careGroupSchema.id, groupIds)),
  );
  if (isError(groups)) return groups;

  const entries = await query(() =>
    db
      .select()
      .from(timelineEntrySchema)
      .where(
        and(
          inArray(timelineEntrySchema.groupId, groupIds),
          eq(timelineEntrySchema.kind, "event"),
          isNull(timelineEntrySchema.deletedAt),
          gte(timelineEntrySchema.occurredAt, fromIso),
          lt(timelineEntrySchema.occurredAt, toIso),
        ),
      ),
  );
  if (isError(entries)) return entries;

  const entryIds = entries.map((e) => e.id);
  const providers = entryIds.length
    ? await query(() =>
        db
          .select({ entryId: timelineEntryProviderSchema.entryId, name: providerSchema.name })
          .from(timelineEntryProviderSchema)
          .innerJoin(
            providerSchema,
            and(
              eq(providerSchema.groupId, timelineEntryProviderSchema.groupId),
              eq(providerSchema.id, timelineEntryProviderSchema.providerId),
            ),
          )
          .where(
            and(inArray(timelineEntryProviderSchema.entryId, entryIds), isNull(providerSchema.deletedAt)),
          )
          .orderBy(providerSchema.name),
      )
    : [];
  if (isError(providers)) return providers;

  const todos = await query(() =>
    db
      .select({ ...getTableColumns(todoSchema), memberId: careGroupMemberSchema.userId })
      .from(todoSchema)
      .leftJoin(
        providerSchema,
        and(
          eq(providerSchema.groupId, todoSchema.groupId),
          eq(providerSchema.id, todoSchema.contactId),
          isNull(providerSchema.deletedAt),
        ),
      )
      .leftJoin(
        careGroupMemberSchema,
        and(
          eq(careGroupMemberSchema.groupId, providerSchema.groupId),
          eq(careGroupMemberSchema.userId, providerSchema.memberUserId),
        ),
      )
      .where(
        and(
          inArray(todoSchema.groupId, groupIds),
          or(inArray(todoSchema.assigneeId, userIds), inArray(careGroupMemberSchema.userId, userIds)),
          isNull(todoSchema.deletedAt),
          isNull(todoSchema.doneAt),
          sql`${todoSchema.dueOn} BETWEEN ${fromDay} AND ${toDay}`,
        ),
      ),
  );
  if (isError(todos)) return todos;

  const overrides = await query(() =>
    db
      .select()
      .from(reminderOverrideSchema)
      .where(
        and(
          inArray(reminderOverrideSchema.groupId, groupIds),
          inArray(reminderOverrideSchema.userId, userIds),
        ),
      ),
  );
  if (isError(overrides)) return overrides;

  const namesOf = new Map<string, string[]>();
  for (const p of providers) namesOf.set(p.entryId, [...(namesOf.get(p.entryId) ?? []), p.name]);

  return groups.map((g): ReminderGroupInputs => ({
    groupId: g.groupId,
    recipient: { displayName: g.preferredName || g.name, timeZone: g.timeZone },
    members: members
      .filter((m) => m.groupId === g.groupId)
      .map((m) => ({
        userId: m.userId,
        email: m.email,
        language: savedOrDefault(m.preferences),
        leads: m.leads,
      })),
    entries: entries
      .filter((e) => e.groupId === g.groupId)
      .map((e) => ({ ...e, providers: namesOf.get(e.id) ?? [] })),
    todos: todos
      .filter((t) => t.groupId === g.groupId)
      .map(({ memberId, ...t }) => ({ ...t, contact: memberId ? { memberId } : null })),
    overrides: overrides
      .filter((o) => o.groupId === g.groupId)
      .map((o) => ({ userId: o.userId, entryId: o.entryId, mode: o.mode, leads: o.leads })),
  }));
};

/** Who still wants reminders in a group, and what their emails may say. */
export type HeldReminders = {
  groupAllowsDetails: boolean;
  /** By user id: only members with reminders on. */
  members: ReadonlyMap<string, { detailsConsent: boolean }>;
};

/**
 * One group's reminder switches and consents as they stand, held until `tx`
 * ends: reminders or details turned off, a member leaving, the owners keeping
 * details in or the group's deletion waits, then stops what `tx` queued, so no
 * reminder slips in behind it. Nobody, in a group deleted meanwhile.
 */
export const holdReminderGroup = async (tx: Tx, groupId: string): Promise<HeldReminders | AppError> => {
  const setting = memberCalendarSettingSchema;
  return query(async () => {
    // The group first, as its deletion takes it, then the settings. A share
    // lock, not a key share: the owners' details switch is a column of its row.
    const [group] = await tx
      .select({ allows: careGroupSchema.detailsOutsideAllowed })
      .from(careGroupSchema)
      .where(eq(careGroupSchema.id, groupId))
      .for("share");
    if (!group) return { groupAllowsDetails: false, members: new Map() };
    const rows = await tx
      .select({
        userId: setting.userId,
        consentAt: setting.detailsConsentAt,
        consentVersion: setting.detailsConsentVersion,
      })
      .from(setting)
      .where(and(eq(setting.groupId, groupId), eq(setting.remindersOn, true)))
      .orderBy(setting.userId)
      .for("share");
    return {
      groupAllowsDetails: group.allows,
      members: new Map(rows.map((m) => [m.userId, { detailsConsent: hasDetailsConsent(m) }])),
    };
  });
};

/** A member who gets dose pings in a group, and which kinds. */
export type DosePushMember = { userId: string; language: Language } & Record<DosePushKind, boolean>;
export type DosePushGroup = { groupId: string; timeZone: string; members: DosePushMember[] };

/**
 * Every group where a current member, not disabled, has a dose switch on: its
 * recipient's zone and those members. Reminder emails needn't be on. A member
 * with an easy role gets none: they can't open the settings to stop them.
 */
export const dosePushInputs = () => readDosePush();

/** One group's `dosePushInputs` as they stand now, or null when nobody wants any. */
export const dosePushGroup = async (groupId: string): Promise<DosePushGroup | null | AppError> => {
  const groups = await readDosePush({ groupId });
  return isError(groups) ? groups : (groups[0] ?? null);
};

/**
 * One group's `dosePushInputs` as they stand, held until `tx` ends: a switch
 * turned off, a member leaving or the group's deletion waits, then stops what
 * `tx` queued, so no ping slips in behind it. Null when nobody wants any more.
 */
export const holdDosePushGroup = async (
  tx: Tx,
  groupId: string,
): Promise<DosePushGroup | null | AppError> => {
  // The group first, as its deletion takes it, then the settings.
  const held = await query(() =>
    tx
      .select({ id: careGroupSchema.id })
      .from(careGroupSchema)
      .where(eq(careGroupSchema.id, groupId))
      .for("key share"),
  );
  if (isError(held)) return held;
  const groups = await readDosePush({ tx, groupId });
  return isError(groups) ? groups : (groups[0] ?? null);
};

/** `dosePushInputs`, or one group's; in a `tx`, its settings are locked against a change until that ends. */
const readDosePush = async (one?: { groupId: string; tx?: Tx }): Promise<DosePushGroup[] | AppError> => {
  const setting = memberCalendarSettingSchema;
  const rows = await query(() => {
    const read = txOrDb(one?.tx)
      .select({
        groupId: setting.groupId,
        timeZone: careRecipientSchema.timeZone,
        userId: setting.userId,
        preferences: userSchema.preferences,
        due: setting.doseDueOn,
        unmarked: setting.doseUnmarkedOn,
      })
      .from(setting)
      .innerJoin(
        careGroupMemberSchema,
        and(
          eq(careGroupMemberSchema.groupId, setting.groupId),
          eq(careGroupMemberSchema.userId, setting.userId),
        ),
      )
      .innerJoin(userSchema, eq(userSchema.id, setting.userId))
      .innerJoin(careRecipientSchema, eq(careRecipientSchema.groupId, setting.groupId))
      .where(
        and(
          or(eq(setting.doseDueOn, true), eq(setting.doseUnmarkedOn, true)),
          isNull(userSchema.disabledAt),
          notInArray(careGroupMemberSchema.role, [...EASY_ROLE_NAMES]),
          one && eq(setting.groupId, one.groupId),
        ),
      )
      .orderBy(setting.groupId, setting.userId);
    return one?.tx ? read.for("share", { of: setting }) : read;
  });
  if (isError(rows)) return rows;
  const groups = new Map<string, DosePushGroup>();
  for (const { groupId, timeZone, preferences, ...member } of rows) {
    const group = groups.get(groupId) ?? { groupId, timeZone, members: [] };
    group.members.push({ ...member, language: savedOrDefault(preferences) });
    groups.set(groupId, group);
  }
  return [...groups.values()];
};
