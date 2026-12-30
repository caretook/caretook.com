import type { EntryMedicationLinkInput } from "../db";
import type { ServiceContext } from "./types";

import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import { entryMedicationId, entryMedicationLinkZSchema } from "../db/schema";
import { isError, newError } from "../errors";
import { medicationModel, timelineEntryMedicationModel, timelineEntryModel } from "../models";
import { rejectError } from "../permissions";
import { invalid } from "./invalid";

// Links between a paper (a `paperwork` entry) and the medications it names,
// many to many. Write through here: this is where both ends are checked
// (live, in the link's group, and the entry a paper).
//
// A link's id is derived from its ordered pair (`entryMedicationId`), so
// linking is idempotent everywhere: a replay, or two devices linking the same
// pair. A deleted paper's or medication's links stay in place: readers join
// live rows only.

export const schemaName = timelineEntryMedicationModel.schemaName;

type NotFound = "entryMedicationService:entryNotFound" | "entryMedicationService:medicationNotFound";

/**
 * Refuses an end no live row was found for. `find` reads it, deleted or not,
 * as the one given: `unauthorized` when it's in a group the actor can't see,
 * `notFound` when it doesn't exist or is deleted.
 */
const refusedEnd = async (
  ctx: ServiceContext,
  find: (as: Pick<ServiceContext, "authUser">) => Promise<unknown>,
  notFound: NotFound,
) => {
  const visible = await find(ctx);
  if (isError(visible)) return visible;
  if (visible) return newError({ code: notFound });
  const any = await find({ authUser: SYSTEM_USER });
  if (isError(any)) return any;
  return any ? rejectError(ctx.authUser) : newError({ code: notFound });
};

/**
 * Link a paper to a medication. Writers only. Both must be live and in
 * `groupId`, and the entry of kind `paperwork`. Linking a pair that's
 * already linked returns the existing link.
 */
export const link = (ctx: ServiceContext, input: EntryMedicationLinkInput) =>
  withTransaction(async (tx) => {
    const parsed = entryMedicationLinkZSchema.safeParse(input);
    if (!parsed.success) return invalid("entryMedicationService:invalid", parsed.error);
    const { entryId, medicationId } = parsed.data;
    const groupId = parsed.data.groupId.toLowerCase();

    const entry = await timelineEntryModel.getById(entryId, { ...ctx, tx });
    if (isError(entry)) return entry;
    if (!entry)
      return refusedEnd(
        ctx,
        ({ authUser }) => timelineEntryModel.getById(entryId, { authUser, tx, includeDeleted: true }),
        "entryMedicationService:entryNotFound",
      );
    const medication = await medicationModel.getById(medicationId, { ...ctx, tx });
    if (isError(medication)) return medication;
    if (!medication)
      return refusedEnd(
        ctx,
        ({ authUser }) => medicationModel.getById(medicationId, { authUser, tx, includeDeleted: true }),
        "entryMedicationService:medicationNotFound",
      );
    if (entry.groupId !== groupId || medication.groupId !== groupId)
      return newError({ code: "entryMedicationService:immutable" });
    if (entry.kind !== "paperwork") return newError({ code: "entryMedicationService:wrongKind" });

    const id = entryMedicationId(entryId, medicationId);
    const existing = await timelineEntryMedicationModel.getById(id, { ...ctx, tx });
    if (isError(existing) || existing) return existing;
    return timelineEntryMedicationModel.create({
      ...ctx,
      tx,
      data: { id, groupId, entryId, medicationId },
    });
  }, ctx);

/**
 * Remove a link (a hard delete). Writers only. Removing a link that's
 * already gone is fine (a replay); one the actor can see but not remove is
 * refused. The paper and the medication stay as they are.
 */
export const unlink = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const res = await timelineEntryMedicationModel.remove({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: id } },
    });
    if (!isError(res)) return res;
    if (res.code !== "baseModel:remove:nothingRemoved") return res;
    const any = await timelineEntryMedicationModel.getById(id, { authUser: SYSTEM_USER, tx });
    if (isError(any)) return any;
    return any ? rejectError(ctx.authUser) : { ids: [] as string[] };
  }, ctx);
