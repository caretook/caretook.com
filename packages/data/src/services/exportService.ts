import type { DbFieldKey, DbSchemaName, DbSelect, User } from "../db";
import type { AppError } from "../errors";
import type { Filter, QuerySelectArgs } from "../models";
import type { ServiceContext } from "./types";

import { getTableColumns } from "drizzle-orm";
import { getSchema, withTransaction } from "../db";
import { buildNoteDoc, noteText } from "../domain/live-notes/noteYjs";
import { isError, newError } from "../errors";
import {
  appointmentSeriesModel,
  appointmentSeriesRoleModel,
  careGroupConsentModel,
  careGroupMemberModel,
  careGroupModel,
  carePeriodModel,
  careRecipientDetailsModel,
  careRecipientHomeAddressModel,
  careRecipientHomeModel,
  careRecipientModel,
  conditionManagerModel,
  groupRoleModel,
  legalAcceptanceModel,
  medicationConditionModel,
  medicationModel,
  medicationPassModel,
  memberCalendarSettingModel,
  memberContactShareModel,
  noteDocumentModel,
  noteUpdateModel,
  providerModel,
  providerPlaceModel,
  recipientAllergyModel,
  recipientConditionModel,
  recipientDocumentModel,
  recipientDocumentTextModel,
  recordTagModel,
  reminderOverrideModel,
  printedSheetModel,
  sheetChoiceModel,
  symptomTypeModel,
  tagModel,
  timelineEntryMemberModel,
  timelineEntryEventModel,
  timelineEntryMedicationModel,
  timelineEntryNeedModel,
  timelineEntryModel,
  timelineEntryProviderModel,
  timelineEntryTodoModel,
  todoModel,
  userContactModel,
  userModel,
} from "../models";
import { isSystemUser, rejectError } from "../permissions";
import { PUBLIC_PROFILE_FIELDS } from "../permissions/blocks";
import * as problemReportService from "./problemReportService";

// "Download my data": one file of everything a member can read, or of one
// care group's part of it, built as that member. Every read goes through a model with the member's own scope,
// so a role that can't see something in the app (a viewer and the
// recipient's contact and insurance details) doesn't get it here either.

type Row = Record<string, unknown>;

type ExportedTable = {
  read: (ctx: ServiceContext, groupId: string) => Promise<Row[] | AppError>;
  /** Columns the file never holds. */
  omit: readonly string[];
  /**
   * Columns pointing at a row that can be soft-deleted, and that row's table.
   * A row pointing at one the file doesn't hold is left out with it.
   */
  parents: Readonly<Record<string, DbSchemaName>>;
};

type ListResult = { data: object[] } | AppError;

/** A table the file holds: the model that reads it, scoped to the actor. */
const table = <K extends DbSchemaName>(
  model: { schemaName: K; list: (args: QuerySelectArgs<K>) => Promise<ListResult> },
  options: {
    omit?: readonly DbFieldKey<K>[];
    parents?: Partial<Record<DbFieldKey<K>, DbSchemaName>>;
    /** Which of the group's rows the file holds; every one when unset. */
    rows?: Filter<K>;
  } = {},
): ExportedTable => ({
  omit: options.omit ?? [],
  parents: (options.parents ?? {}) as Record<string, DbSchemaName>,
  read: async (ctx, groupId) => {
    const rows = await model.list({
      ...ctx,
      filter: { ...options.rows, groupId: { type: "eq", value: groupId } } as unknown as Filter<K>,
    });
    return isError(rows) ? rows : rows.data.map((row) => ({ ...row }));
  },
});

/** Every table with a group id: in the file, or never, with the reason. */
export const EXPORT_SPEC = {
  exported: {
    // In the file as the group's `recipient`; the rest are under `tables`.
    careRecipientSchema: table(careRecipientModel),
    careRecipientDetailsSchema: table(careRecipientDetailsModel, { omit: ["outsideContacts"] }),
    careRecipientHomeSchema: table(careRecipientHomeModel),
    careRecipientHomeAddressSchema: table(careRecipientHomeAddressModel),
    careGroupMemberSchema: table(careGroupMemberModel, { omit: ["emergencyDroppedAt"] }),
    memberContactShareSchema: table(memberContactShareModel),
    carePeriodSchema: table(carePeriodModel),
    providerSchema: table(providerModel),
    providerPlaceSchema: table(providerPlaceModel, {
      parents: { providerId: "providerSchema", placeId: "providerSchema" },
    }),
    medicationSchema: table(medicationModel),
    medicationPassSchema: table(medicationPassModel),
    recipientAllergySchema: table(recipientAllergyModel),
    recipientConditionSchema: table(recipientConditionModel),
    medicationConditionSchema: table(medicationConditionModel, {
      parents: { medicationId: "medicationSchema", conditionId: "recipientConditionSchema" },
    }),
    conditionManagerSchema: table(conditionManagerModel, {
      parents: { conditionId: "recipientConditionSchema", providerId: "providerSchema" },
    }),
    symptomTypeSchema: table(symptomTypeModel),
    printedSheetSchema: table(printedSheetModel),
    sheetChoiceSchema: table(sheetChoiceModel),
    groupRoleSchema: table(groupRoleModel),
    appointmentSeriesSchema: table(appointmentSeriesModel),
    timelineEntrySchema: table(timelineEntryModel),
    timelineEntryProviderSchema: table(timelineEntryProviderModel, {
      parents: { entryId: "timelineEntrySchema", providerId: "providerSchema" },
    }),
    timelineEntryTodoSchema: table(timelineEntryTodoModel, {
      parents: { entryId: "timelineEntrySchema", todoId: "todoSchema" },
    }),
    timelineEntryEventSchema: table(timelineEntryEventModel, {
      parents: { entryId: "timelineEntrySchema", eventId: "timelineEntrySchema" },
    }),
    timelineEntryMedicationSchema: table(timelineEntryMedicationModel, {
      parents: { entryId: "timelineEntrySchema", medicationId: "medicationSchema" },
    }),
    timelineEntryMemberSchema: table(timelineEntryMemberModel, {
      parents: { entryId: "timelineEntrySchema" },
    }),
    timelineEntryNeedSchema: table(timelineEntryNeedModel, {
      parents: { entryId: "timelineEntrySchema" },
    }),
    appointmentSeriesRoleSchema: table(appointmentSeriesRoleModel, {
      parents: { seriesId: "appointmentSeriesSchema" },
    }),
    todoSchema: table(todoModel),
    tagSchema: table(tagModel),
    recordTagSchema: table(recordTagModel, {
      parents: {
        entryId: "timelineEntrySchema",
        todoId: "todoSchema",
        providerId: "providerSchema",
        medicationId: "medicationSchema",
      },
    }),
    // The plain text, with edits not yet compacted (`withCurrentText`).
    noteDocumentSchema: table(noteDocumentModel, {
      omit: ["snapshot", "editors"],
      parents: {
        entryId: "timelineEntrySchema",
        providerId: "providerSchema",
        medicationId: "medicationSchema",
        carePeriodId: "carePeriodSchema",
        todoId: "todoSchema",
      },
    }),
    // The member's own rows only.
    memberCalendarSettingSchema: table(memberCalendarSettingModel, { omit: ["feedTokenHash"] }),
    reminderOverrideSchema: table(reminderOverrideModel, { parents: { entryId: "timelineEntrySchema" } }),
    // A list of the finished documents the member sees (the model narrows by kind); never a key
    // nor the id its file was sealed under.
    // The files aren't in it. A file on an entry or a record leaves with it.
    recipientDocumentSchema: table(recipientDocumentModel, {
      omit: ["wrappedKey", "fileKey", "previewKey", "sealedAs", "state"],
      parents: {
        entryId: "timelineEntrySchema",
        providerId: "providerSchema",
        medicationId: "medicationSchema",
        carePeriodId: "carePeriodSchema",
        todoId: "todoSchema",
      },
      rows: { state: { type: "eq", value: "ready" } },
    }),
    // The text read from those files; `kind` and `audience` are the file's.
    recipientDocumentTextSchema: table(recipientDocumentTextModel, {
      omit: ["kind", "audience"],
      parents: { id: "recipientDocumentSchema" },
    }),
  },
  never: {
    noteUpdateSchema: "pending edits, folded into the document's text",
    careGroupConsentSchema: "the account part holds the member's own rows",
    careGroupInviteSchema: "invitees' addresses and link tokens",
    careGroupJoinRequestSchema: "joining's bookkeeping, about people who may not be members",
    accessCodeRedemptionSchema: "staff only",
    connectorGrantSchema: "assistant access, not care data",
    assistantRequestSchema: "bookkeeping for a request email",
    connectorImportSchema: "the group's import bookkeeping, kept with the group",
    connectorImportKeySchema: "the group's import bookkeeping, kept with the group",
    googleCalendarConnectionSchema: "sealed Google tokens",
    googleOauthStateSchema: "sealed sign-in secrets",
    calendarSyncJobSchema: "a job queue",
    groupFileKeySchema: "a wrapped group key",
    memberContactNoticeSchema: "an open one tells that the member's account holds another value",
    appInviteSchema: "invitees' addresses and tokens",
    registeredAppGroupSchema: "which apps reach the group, not care data",
    registeredAppMemberSchema: "roles in other apps, not care data",
    usageEventSchema: "usage counts, not care data",
  },
} as const satisfies {
  exported: Partial<Record<DbSchemaName, ExportedTable>>;
  never: Partial<Record<DbSchemaName, string>>;
};

export type ExportedTableName = keyof typeof EXPORT_SPEC.exported;

/** The account's own fields; staff's notes on it (why it was disabled, its limits) aren't among them. */
const PROFILE_FIELDS = [
  "id",
  "email",
  "emailVerified",
  "name",
  "image",
  "avatarColor",
  "avatarIcon",
  "twoFactorEnabled",
  "createdAt",
  "updatedAt",
] as const satisfies readonly (keyof User)[];

const pick = <T extends object, K extends keyof T>(row: T, keys: readonly K[]) =>
  Object.fromEntries(keys.map((key) => [key, row[key]])) as Pick<T, K>;

/** The table's columns (nothing a model adds) without the left-out ones. */
const exportColumns = (name: ExportedTableName, row: Row): Row => {
  const omit: readonly string[] = EXPORT_SPEC.exported[name].omit;
  const keys = Object.keys(getTableColumns(getSchema(name))).filter((key) => !omit.includes(key));
  return Object.fromEntries(keys.map((key) => [key, row[key]]));
};

/**
 * The documents with their current text. `updates` was read before the
 * documents, so an edit compacted in between is in the snapshot as well
 * (applying one twice changes nothing) and none is lost.
 */
const withCurrentText = (documents: Row[], updates: { documentId: string; data: string }[]): Row[] => {
  const pending = new Map<string, string[]>();
  for (const { documentId, data } of updates) {
    const list = pending.get(documentId);
    if (list) list.push(data);
    else pending.set(documentId, [data]);
  }
  return documents.map((row) => {
    const edits = pending.get(row.id as string);
    if (!edits) return row;
    const doc = buildNoteDoc(row.snapshot as DbSelect<"noteDocumentSchema">["snapshot"], edits);
    const text = noteText(doc);
    doc.destroy();
    return { ...row, text };
  });
};

/** A group's part of the file: its recipient, members and tables, as the actor sees them. */
const groupPart = async (ctx: ServiceContext, group: DbSelect<"careGroupSchema">) => {
  const updates = await noteUpdateModel.list({
    ...ctx,
    filter: { groupId: { type: "eq", value: group.id } },
  });
  if (isError(updates)) return updates;

  const names = Object.keys(EXPORT_SPEC.exported) as ExportedTableName[];
  const rows = {} as Record<ExportedTableName, Row[]>;
  for (const name of names) {
    const read = await EXPORT_SPEC.exported[name].read(ctx, group.id);
    if (isError(read)) return read;
    rows[name] = read;
  }
  rows.noteDocumentSchema = withCurrentText(rows.noteDocumentSchema, updates.data);

  // Only live rows were read: what points at a missing one belongs to a deleted record.
  const ids = new Map<DbSchemaName, Set<unknown>>(
    names.map((name) => [name, new Set(rows[name].map((row) => row.id))]),
  );
  const tables = {} as Record<Exclude<ExportedTableName, "careRecipientSchema">, Row[]>;
  for (const name of names) {
    if (name === "careRecipientSchema") continue;
    const parents = Object.entries(EXPORT_SPEC.exported[name].parents);
    tables[name] = rows[name]
      .filter((row) =>
        parents.every(([field, parent]) => row[field] === null || ids.get(parent)?.has(row[field])),
      )
      .map((row) => exportColumns(name, row));
  }

  const members = await userModel.list({
    ...ctx,
    filter: {
      id: { type: "inArray", value: rows.careGroupMemberSchema.map((row) => row.userId as string) },
    },
  });
  if (isError(members)) return members;

  const recipient = rows.careRecipientSchema[0];
  return {
    group,
    recipient: recipient ? exportColumns("careRecipientSchema", recipient) : null,
    members: members.data.map((member) => pick(member, PUBLIC_PROFILE_FIELDS)),
    tables,
  };
};

/** The account's part of the file: the member's own rows, whatever group they're about. */
const accountPart = async (ctx: ServiceContext, userId: string) => {
  const user = await userModel.getWholeById(userId, ctx);
  if (isError(user)) return user;
  if (!user) return newError({ code: "userModel:notFound" });

  const own = { userId: { type: "eq", value: userId } } as const;
  const contacts = await userContactModel.get({ ...ctx, filter: own });
  if (isError(contacts)) return contacts;
  const legalAcceptances = await legalAcceptanceModel.list({ ...ctx, filter: own });
  if (isError(legalAcceptances)) return legalAcceptances;
  // A manager reads the whole group's consent: only their own is theirs.
  const consents = await careGroupConsentModel.list({ ...ctx, filter: own });
  if (isError(consents)) return consents;
  const problemReports = await problemReportService.own(ctx);
  if (isError(problemReports)) return problemReports;

  return {
    profile: pick(user, PROFILE_FIELDS),
    preferences: user.preferences,
    contacts,
    legalAcceptances: legalAcceptances.data,
    consents: consents.data,
    problemReports,
  };
};

/** What every exported file opens with. */
const fileHeader = () => ({
  format: "caretook-export" as const,
  version: 1 as const,
  exportedAt: new Date().toISOString(),
});

/**
 * Everything the actor can read, as one JSON file's content. A signed-in
 * person only: the system, which reads everything, has no account to export.
 */
export const forAccount = (ctx: ServiceContext) =>
  withTransaction(async (tx) => {
    const { authUser } = ctx;
    if (!authUser || isSystemUser(authUser)) return rejectError(authUser);
    const inTx = { authUser, tx };

    const account = await accountPart(inTx, authUser.id);
    if (isError(account)) return account;

    const groups = await careGroupModel.list(inTx);
    if (isError(groups)) return groups;
    const parts = [];
    for (const group of groups.data) {
      const part = await groupPart(inTx, group);
      if (isError(part)) return part;
      parts.push(part);
    }

    return { ...fileHeader(), account, groups: parts };
  }, ctx);

/**
 * One group's part of that file, alone: no account part, nothing of the
 * actor's other groups. A group they can't read is `careGroupService:notFound`,
 * the same as one that doesn't exist. A signed-in person only, as `forAccount`.
 */
export const forGroup = (ctx: ServiceContext, groupId: string) =>
  withTransaction(async (tx) => {
    const { authUser } = ctx;
    if (!authUser || isSystemUser(authUser)) return rejectError(authUser);
    const inTx = { authUser, tx };

    const group = await careGroupModel.getById(groupId, inTx);
    if (isError(group)) return group;
    if (!group) return newError({ code: "careGroupService:notFound" });
    const part = await groupPart(inTx, group);
    if (isError(part)) return part;

    return { ...fileHeader(), groups: [part] };
  }, ctx);

type ForAccount = Awaited<ReturnType<typeof forAccount>>;
/** The exported file. */
export type AccountExport = Exclude<ForAccount, AppError>;
