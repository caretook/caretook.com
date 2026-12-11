import type { z } from "zod";
import type { CareRecipientDetails, Tx } from "../db";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import { careRecipientDetailsUpdateZSchema, outsideContactsZSchema } from "../db/schema";
import { isError, newError } from "../errors";
import { careGroupMemberModel, careRecipientDetailsModel, careRecipientModel } from "../models";
import { actorRole, renumber } from "./emergencyContactService";
import { invalid } from "./invalid";
import { canEditRecipient, canReadRecipient } from "../domain/profiles/profileVisibility";

// The recipient's sensitive details (profiles): phones, email, address and
// insurance (owners, admins and caretakers), and outside emergency contacts
// (read by those, written by owners and admins). Viewers get nothing. One
// row per recipient, its id the recipient's, made on the first save.

export const schemaName = careRecipientDetailsModel.schemaName;

/**
 * The group's recipient, and the actor's role, after checking they may use
 * `group` of the details. A non-member gets not-found and learns nothing.
 */
const access = async (ctx: ServiceContext, groupId: string, tx: Tx, need: "read" | "edit" | "manage") => {
  const recipient = await careRecipientModel.get({
    ...ctx,
    tx,
    filter: { groupId: { type: "eq", value: groupId } },
  });
  if (isError(recipient)) return recipient;
  if (!recipient) return newError({ code: "careRecipientService:notFound" });

  const role = await actorRole(ctx, groupId, tx);
  if (isError(role)) return role;
  if (need === "manage") {
    if (!canEditRecipient(role, "outsideContacts"))
      return newError({ code: "careRecipientDetailsService:managersOnly" });
  } else if (!(need === "read" ? canReadRecipient : canEditRecipient)(role, "details")) {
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
  address: null,
  insurance: [],
  outsideContacts: [],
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
 * Save the recipient's phones, email, address and insurance (owners, admins
 * and caretakers). Fields left out keep their value; empty text clears.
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
      // No row to lock yet: two first saves queue on the group's members (as
      // the outside contacts' saves do), and the later one finds the row the
      // first made and updates it instead of inserting a second.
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

type OutsideContacts = CareRecipientDetails["outsideContacts"];

/**
 * Save the contacts `change` makes of the stored ones, already parsed, under
 * the group's locks. The callers below parse; this doesn't parse again.
 */
const saveOutsideContacts = (
  ctx: ServiceContext,
  groupId: string,
  change: (stored: OutsideContacts) => z.output<typeof outsideContactsZSchema> | AppError,
) =>
  withTransaction(async (tx) => {
    const recipient = await access(ctx, groupId, tx, "manage");
    if (isError(recipient)) return recipient;

    // The members first, as the emergency order's writes lock them: that
    // keeps the two from deadlocking, and a group always has a member, so
    // two first saves queue here instead of both creating the row.
    const members = await careGroupMemberModel.lockGroupMembers(groupId, tx);
    if (isError(members)) return members;
    const existing = await careRecipientDetailsModel.lockForGroup(groupId, tx);
    if (isError(existing)) return existing;

    const changed = change(existing?.outsideContacts ?? []);
    if (isError(changed)) return changed;

    const rankOf = new Map((existing?.outsideContacts ?? []).map((c) => [c.id, c.emergencyRank]));
    const outsideContacts = changed.map((c) => ({ ...c, emergencyRank: rankOf.get(c.id) ?? null }));

    // Outside contacts are the managers' (a field the permissions map keeps
    // for the system): written as the system, now the role is checked.
    const system = { authUser: SYSTEM_USER, tx };
    const saved = existing
      ? await careRecipientDetailsModel.update({
          ...system,
          filter: { id: { type: "eq", value: existing.id } },
          data: { outsideContacts },
        })
      : await careRecipientDetailsModel.create({
          ...system,
          data: { id: recipient.id, groupId, recipientId: recipient.id, outsideContacts },
        });
    if (isError(saved)) return saved;

    const renumbered = await renumber(tx, groupId);
    if (isError(renumbered)) return renumbered;

    return careRecipientDetailsModel.get({ ...ctx, tx, filter: { groupId: { type: "eq", value: groupId } } });
  }, ctx);

/**
 * Replace the outside contacts with what `change` makes of the stored ones
 * (owners and admins), all under the group's locks: two changes at once run
 * one after the other, so neither loses the other's contact. A contact that
 * stays keeps its place on the emergency list; a new one isn't on it until
 * the order is set; a removed one leaves it, and the list is renumbered.
 * `change` may refuse with an error, which is returned and nothing is saved;
 * what it returns is parsed once, inside the locks.
 */
export const changeOutsideContacts = (
  ctx: ServiceContext,
  groupId: string,
  change: (stored: OutsideContacts) => z.input<typeof outsideContactsZSchema> | AppError,
) =>
  saveOutsideContacts(ctx, groupId, (stored) => {
    const changed = change(stored);
    if (isError(changed)) return changed;
    const parsed = outsideContactsZSchema.safeParse(changed);
    return parsed.success ? parsed.data : invalid("careRecipientDetailsService:invalid", parsed.error);
  });

/**
 * Replace the outside contacts (owners and admins) with `input`, as
 * `changeOutsideContacts` saves them. `input` is parsed once, before the
 * transaction, so invalid input is refused before any access check.
 */
export const updateOutsideContacts = (
  ctx: ServiceContext,
  groupId: string,
  input: z.input<typeof outsideContactsZSchema>,
) => {
  const parsed = outsideContactsZSchema.safeParse(input);
  if (!parsed.success) return Promise.resolve(invalid("careRecipientDetailsService:invalid", parsed.error));
  return saveOutsideContacts(ctx, groupId, () => parsed.data);
};
