import type { z } from "zod";
import type { Tx } from "../db";
import type { ServiceContext } from "./types";

import { withTransaction } from "../db";
import { careRecipientDetailsUpdateZSchema } from "../db/schema";
import { isError, newError } from "../errors";
import { careGroupMemberModel, careRecipientDetailsModel, careRecipientModel } from "../models";
import { actorRole } from "./emergencyContactService";
import { invalid } from "./invalid";
import { canEditRecipient, canReadRecipient } from "../domain/profiles/profileVisibility";

// The recipient's sensitive details (profiles): phones, email and insurance,
// for owners, admins and caretakers. Viewers get nothing. One row per
// recipient, its id the recipient's, made on the first save.

export const schemaName = careRecipientDetailsModel.schemaName;

/**
 * The group's recipient, and the actor's role, after checking they may use
 * `group` of the details. A non-member gets not-found and learns nothing.
 */
const access = async (ctx: ServiceContext, groupId: string, tx: Tx, need: "read" | "edit") => {
  const recipient = await careRecipientModel.get({
    ...ctx,
    tx,
    filter: { groupId: { type: "eq", value: groupId } },
  });
  if (isError(recipient)) return recipient;
  if (!recipient) return newError({ code: "careRecipientService:notFound" });

  const role = await actorRole(ctx, groupId, tx);
  if (isError(role)) return role;
  if (!(need === "read" ? canReadRecipient : canEditRecipient)(role, "details")) {
    return newError({ code: "careRecipientDetailsService:notAllowed" });
  }
  return recipient;
};

/** Empty details, for a recipient with none saved yet. */
const empty = (recipient: { id: string; groupId: string }) => ({
  id: recipient.id,
  groupId: recipient.groupId,
  recipientId: recipient.id,
  phones: [],
  email: null,
  insurance: [],
});

/** The recipient's details (owners, admins and caretakers): empty until someone saves them. */
export const get = (ctx: ServiceContext, groupId: string) =>
  withTransaction(async (tx) => {
    const recipient = await access(ctx, groupId, tx, "read");
    if (isError(recipient)) return recipient;
    const details = await careRecipientDetailsModel.get({
      ...ctx,
      tx,
      filter: { groupId: { type: "eq", value: groupId } },
    });
    if (isError(details)) return details;
    return details ?? empty(recipient);
  }, ctx);

/**
 * Save the recipient's phones, email and insurance (owners, admins and
 * caretakers). Fields left out keep their value; empty text clears.
 */
export const update = (
  ctx: ServiceContext,
  groupId: string,
  input: z.input<typeof careRecipientDetailsUpdateZSchema>,
) =>
  withTransaction(async (tx) => {
    const parsed = careRecipientDetailsUpdateZSchema.safeParse(input);
    if (!parsed.success) return invalid("careRecipientDetailsService:invalid", parsed.error);
    const data = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined));

    const recipient = await access(ctx, groupId, tx, "edit");
    if (isError(recipient)) return recipient;

    let existing = await careRecipientDetailsModel.lockForGroup(groupId, tx);
    if (isError(existing)) return existing;
    if (!existing) {
      // No row to lock yet: two first saves queue on the group's members, and
      // the later one finds the row the first made and updates it instead of
      // inserting a second.
      const members = await careGroupMemberModel.lockGroupMembers(groupId, tx);
      if (isError(members)) return members;
      existing = await careRecipientDetailsModel.lockForGroup(groupId, tx);
      if (isError(existing)) return existing;
    }
    if (!existing) {
      return careRecipientDetailsModel.create({
        ...ctx,
        tx,
        data: { id: recipient.id, groupId, recipientId: recipient.id, ...data },
      });
    }
    if (!Object.keys(data).length) return existing;

    const updated = await careRecipientDetailsModel.update({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: existing.id } },
      data,
    });
    if (isError(updated)) return updated;
    return updated[0] ?? null;
  }, ctx);
