import type { ServiceContext } from "./types";

import { z } from "zod";
import { withTransaction } from "../db";
import { optionalTextZSchema, timeZoneZSchema } from "../db/schema";
import { canEditRecipient } from "../domain/profiles/profileVisibility";
import { HOME_LIMITS } from "../domain/profiles/recipientHome";
import { isError, newError } from "../errors";
import { careGroupMemberModel, careRecipientHomeModel, careRecipientModel } from "../models";
import { rejectError } from "../permissions";
import { actorRole } from "./emergencyContactService";
import { invalid } from "./invalid";

// Where the recipient lives: their City, State (`care_recipient_home`, one
// row per recipient, made on the first save) and the time zone that applies
// there (`care_recipient.time_zone`), saved together. Every member reads
// them from their device; owners, admins and caretakers write.

export const schemaName = careRecipientHomeModel.schemaName;

/** What writers save: what's left out keeps its value, and empty text clears. */
export const careRecipientHomeZSchema = z.strictObject({
  city: optionalTextZSchema(HOME_LIMITS.city).optional(),
  state: optionalTextZSchema(HOME_LIMITS.state).optional(),
  timeZone: timeZoneZSchema.optional(),
});

/**
 * Save the recipient's City, State and time zone, all or none (owners, admins
 * and caretakers), and return them as saved. A non-member gets not-found; a
 * viewer `permissions:unauthorized`. A save of the zone alone makes no home row.
 */
export const saveHome = (
  ctx: ServiceContext,
  groupId: string,
  input: z.input<typeof careRecipientHomeZSchema>,
) =>
  withTransaction(async (tx) => {
    const parsed = careRecipientHomeZSchema.safeParse(input);
    if (!parsed.success) return invalid("careRecipientHomeService:invalid", parsed.error);
    const { timeZone, ...fields } = parsed.data;
    const place = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));

    const scope = { ...ctx, tx };
    const byGroup = { groupId: { type: "eq", value: groupId } } as const;

    const recipient = await careRecipientModel.get({ ...scope, filter: byGroup });
    if (isError(recipient)) return recipient;
    if (!recipient) return newError({ code: "careRecipientService:notFound" });

    const role = await actorRole(ctx, groupId, tx);
    if (isError(role)) return role;
    if (!canEditRecipient(role, "identity")) return rejectError(ctx.authUser);

    const byRecipient = { recipientId: { type: "eq", value: recipient.id } } as const;
    const getHome = () => careRecipientHomeModel.get({ ...scope, filter: byRecipient });
    let home = await getHome();
    if (isError(home)) return home;

    if (Object.keys(place).length) {
      if (!home) {
        // No row to update yet: two first saves queue on the group's members,
        // and the later one finds the row the first made.
        const members = await careGroupMemberModel.lockGroupMembers(groupId, tx);
        if (isError(members)) return members;
        home = await getHome();
        if (isError(home)) return home;
      }
      const saved = home
        ? await careRecipientHomeModel.update({ ...scope, filter: byRecipient, data: place })
        : await careRecipientHomeModel.create({
            ...scope,
            data: { groupId, recipientId: recipient.id, ...place },
          });
      if (isError(saved)) return saved;
      home = Array.isArray(saved) ? (saved[0] ?? null) : saved;
    }

    if (timeZone !== undefined) {
      const updated = await careRecipientModel.update({
        ...scope,
        filter: { id: { type: "eq", value: recipient.id } },
        data: { timeZone },
      });
      if (isError(updated)) return updated;
    }

    return {
      home: home && { city: home.city, state: home.state },
      timeZone: timeZone ?? recipient.timeZone,
    };
  }, ctx);
