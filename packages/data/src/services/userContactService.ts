import type { z } from "zod";
import type { UserContact } from "../db";
import type { Tx } from "../db";
import type { ServiceContext } from "./types";

import { withTransaction } from "../db";
import { EMPTY_CONTACT, userContactUpdateZSchema } from "../db/schema";
import { isError, newError } from "../errors";
import { careGroupMemberModel, userContactModel } from "../models";
import { invalid } from "./invalid";
import { holdGroupsOf, rebuildShares } from "./memberSharingService";

// A member's own contact details (profiles): phones, a contact email and an
// address, entered once on their account. Only they read or write them; what
// each group sees of them is rebuilt here in the same transaction.

export const schemaName = userContactModel.schemaName;

/** The details, and (`agreed`, for an older app) whether any group of theirs was ticked to see some. */
const toContact = async (row: UserContact | null, userId: string, tx: Tx) => {
  const memberships = await careGroupMemberModel.listForUser(userId, tx);
  if (isError(memberships)) return memberships;
  return {
    ...(row ? { phones: row.phones, contactEmail: row.contactEmail, address: row.address } : EMPTY_CONTACT),
    agreed: memberships.some((m) => m.sharedFields.length > 0),
  };
};

/** The actor's contact details: empty until they save some. */
export const get = (ctx: ServiceContext) =>
  withTransaction(async (tx) => {
    if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
    const { id } = ctx.authUser;
    const row = await userContactModel.get({ ...ctx, tx, filter: { userId: { type: "eq", value: id } } });
    if (isError(row)) return row;
    return toContact(row, id, tx);
  }, ctx);

/**
 * Save the actor's contact details. Fields left out keep their value; empty
 * clears. A save shows nothing new to any group: what each one sees is ticked
 * for it (`memberSharingService.setSharedFields`), and an older app's `agreed`
 * is ignored. A group left seeing no phone of theirs takes them off its
 * emergency list.
 */
export const update = (ctx: ServiceContext, input: z.input<typeof userContactUpdateZSchema>) =>
  withTransaction(async (tx) => {
    const parsed = userContactUpdateZSchema.safeParse(input);
    if (!parsed.success) return invalid("userContactService:invalid", parsed.error);
    if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
    const userId = ctx.authUser.id;
    const { agreed: _ignored, ...values } = parsed.data;
    const data = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined));
    const held = await holdGroupsOf(tx, userId);
    if (held) return held;

    const existing = await userContactModel.get({
      ...ctx,
      tx,
      filter: { userId: { type: "eq", value: userId } },
    });
    if (isError(existing)) return existing;
    const saved = existing
      ? Object.keys(data).length
        ? await userContactModel.update({
            ...ctx,
            tx,
            filter: { id: { type: "eq", value: existing.id } },
            data,
          })
        : [existing]
      : [await userContactModel.create({ ...ctx, tx, data: { userId, ...data } })];
    if (isError(saved)) return saved;
    const row = saved[0] ?? null;
    if (isError(row)) return row;

    const droppedFrom = await rebuildShares(tx, userId);
    if (isError(droppedFrom)) return droppedFrom;
    const contact = await toContact(row, userId, tx);
    if (isError(contact)) return contact;
    return { ...contact, droppedFromEmergencyLists: droppedFrom };
  }, ctx);
