import type { z } from "zod";
import type { UserContact } from "../db";
import type { ServiceContext } from "./types";

import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import { EMPTY_CONTACT, userContactUpdateZSchema } from "../db/schema";
import { isError, newError } from "../errors";
import { userContactModel } from "../models";
import { invalid } from "./invalid";
import { holdGroupsOf, rebuildShares } from "./memberSharingService";

// A member's own contact details (profiles): phones, a contact email and an
// address, entered once on their account. Only they read or write them; what
// each group sees of them is rebuilt here in the same transaction.

export const schemaName = userContactModel.schemaName;

/** The details, and whether their owner agreed that every group they're in sees them. */
const toContact = (row: UserContact | null) => ({
  ...(row ? { phones: row.phones, contactEmail: row.contactEmail, address: row.address } : EMPTY_CONTACT),
  agreed: !!row?.shownToGroupsAt,
});

/** The actor's contact details: empty until they save some. */
export const get = async (ctx: ServiceContext) => {
  if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
  const row = await userContactModel.get({
    ...ctx,
    filter: { userId: { type: "eq", value: ctx.authUser.id } },
  });
  if (isError(row)) return row;
  return toContact(row);
};

/**
 * Save the actor's contact details. Fields left out keep their value; empty
 * clears. `agreed` (the page said so) shows them to every group they're in, now
 * and later; without it nothing new is shown. A group left seeing no phone of
 * theirs takes them off its emergency list.
 */
export const update = (ctx: ServiceContext, input: z.input<typeof userContactUpdateZSchema>) =>
  withTransaction(async (tx) => {
    const parsed = userContactUpdateZSchema.safeParse(input);
    if (!parsed.success) return invalid("userContactService:invalid", parsed.error);
    if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
    const userId = ctx.authUser.id;
    const { agreed, ...values } = parsed.data;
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
    let row = saved[0] ?? null;
    if (isError(row)) return row;
    if (agreed && row && !row.shownToGroupsAt) {
      const shown = await userContactModel.update({
        authUser: SYSTEM_USER,
        tx,
        filter: { id: { type: "eq", value: row.id } },
        data: { shownToGroupsAt: new Date().toISOString() },
      });
      if (isError(shown)) return shown;
      row = shown[0] ?? row;
    }

    const droppedFrom = await rebuildShares(tx, userId);
    if (isError(droppedFrom)) return droppedFrom;
    return { ...toContact(row), droppedFromEmergencyLists: droppedFrom };
  }, ctx);
