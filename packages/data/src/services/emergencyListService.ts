import type { CareGroupMember, EmergencyListInput, EmergencyPerson, EmergencyRef, Provider, Tx } from "../db";
import type { ServiceContext } from "./types";

import { SYSTEM_USER } from "../constants";
import {
  emergencyListZSchema,
  emergencyOrder,
  emergencyRefKey,
  isPersonType,
  MAX_EMERGENCY_CONTACTS,
} from "../db/schema";
import { canBeEmergencyContact, canManageEmergencyContacts } from "../domain/profiles/profileVisibility";
import { isError, newError } from "../errors";
import {
  careGroupMemberModel,
  connectorImportUseModel,
  memberContactShareModel,
  providerModel,
} from "../models";
import { actorRole, setContactRank, setMemberPlace } from "./emergencyContactService";
import { invalid } from "./invalid";
import * as providerService from "./providerService";
import { withDeadlockRetry } from "./retryOnDeadlock";

// The group's emergency list (profiles): one order across its members and
// its saved people, and one member who is called first of all. Owners and
// admins set it. A member needs a phone the group sees, a saved person one of
// their own; someone new is saved as a person along with the list. Leaving
// the list keeps a person saved. Locks: the memberships, then the contacts.

const system = (tx: Tx) => ({ authUser: SYSTEM_USER, tx });

/** The group's memberships, locked, once the actor is known to be an owner or admin of it. */
const forManager = async (ctx: ServiceContext, groupId: string, tx: Tx) => {
  const role = await actorRole(ctx, groupId, tx);
  if (isError(role)) return role;
  if (!role) return newError({ code: "careGroupService:notFound" });
  if (!canManageEmergencyContacts(role)) return newError({ code: "emergencyContactService:notAllowed" });
  return careGroupMemberModel.lockGroupMembers(groupId, tx);
};

/** The phones the group sees of each member who shows it one, by user id. */
const phonesSeen = async (groupId: string, tx: Tx) => {
  const shares = await memberContactShareModel.list({
    ...system(tx),
    filter: { groupId: { type: "eq", value: groupId } },
  });
  if (isError(shares)) return shares;
  return new Map(shares.data.filter((s) => canBeEmergencyContact(s)).map((s) => [s.userId, s.phones]));
};

const refused = (path: string, message: string) =>
  invalid("emergencyContactService:invalid", [{ path: [path], message }]);

const noPhone = (path: string) =>
  newError({
    code: "emergencyContactService:noPhone",
    meta: { issues: [{ path, message: "Has no phone number in this group" }] },
  });

/** The people saved with the list: someone new, and a phone for someone who had none. */
const savePeople = async (
  ctx: ServiceContext & { tx: Tx },
  groupId: string,
  people: readonly EmergencyPerson[],
) => {
  for (const [i, person] of people.entries()) {
    if (person.kind === "new") {
      const { id, name, relationship, phone } = person;
      const made = await providerService.upsert(ctx, {
        id,
        groupId,
        type: "person",
        name,
        specialty: relationship,
        phones: [{ label: "", number: phone }],
      });
      if (isError(made)) return made;
    } else if (person.kind === "contact") {
      const contact = await providerModel.lockLive(person.contactId, ctx.tx, "update");
      if (isError(contact)) return contact;
      if (contact?.groupId !== groupId || !isPersonType(contact.type))
        return refused(String(i), "No such person in this group");
      if (!person.phone || contact.phones.length) continue;
      const phones = [{ label: "", number: person.phone }];
      const saved = await providerService.update(ctx, contact.id, { phones });
      if (isError(saved)) return saved;
    }
  }
  return null;
};

/**
 * Where a member's place is kept: on whichever of the membership and the
 * `linked` people has one already, so taking them apart leaves each its own;
 * with none, on the person whose phone the group sees, else the membership.
 */
const placeOf = (
  member: CareGroupMember,
  linked: readonly Provider[],
  shown: readonly { number: string }[] | null | undefined,
) => {
  const ranked = linked.filter((c) => c.emergencyRank != null);
  if (ranked.length || member.emergencyRank != null)
    return { onMember: member.emergencyRank != null, contacts: ranked };
  const source = member.contactPhones?.length
    ? undefined
    : linked.find((c) => c.phones.length && JSON.stringify(c.phones) === JSON.stringify(shown));
  return source ? { onMember: false, contacts: [source] } : { onMember: true, contacts: [] };
};

/**
 * Save the whole list, first to call first, and who is called first of all
 * (owners and admins): everyone on it, or nothing. Anyone left out is off it,
 * and any "fell off the list" note is answered. A saved person linked to a
 * member is listed as that member. Returns the stored list.
 */
export const saveList = (ctx: ServiceContext, groupId: string, input: EmergencyListInput) =>
  withDeadlockRetry(ctx, async (tx) => {
    const parsed = emergencyListZSchema.safeParse(input);
    if (!parsed.success) return invalid("emergencyContactService:invalid", parsed.error);
    const { people, primaryUserId } = parsed.data;

    const members = await forManager(ctx, groupId, tx);
    if (isError(members)) return members;
    const saved = await savePeople({ ...ctx, tx }, groupId, people);
    if (saved) return saved;

    const named = people.flatMap((p) =>
      p.kind === "contact" ? [p.contactId] : p.kind === "new" ? [p.id] : [],
    );
    const contacts = await providerModel.lockForEmergency(groupId, named, tx);
    if (isError(contacts)) return contacts;
    const phones = await phonesSeen(groupId, tx);
    if (isError(phones)) return phones;

    const refs = new Map<string, EmergencyRef>();
    for (const [i, person] of people.entries()) {
      const contactId =
        person.kind === "contact" ? person.contactId : person.kind === "new" ? person.id : null;
      const contact = contacts.find((c) => c.id === contactId);
      const userId = person.kind === "member" ? person.userId : contact?.memberUserId;
      const member = members.find((m) => m.userId === userId);
      let ref: EmergencyRef;
      if (member) {
        if (!phones.has(member.userId)) return noPhone(String(i));
        ref = { kind: "member", userId: member.userId };
      } else {
        if (person.kind === "member") return refused(String(i), "Not a member of this group");
        if (!contact) return refused(String(i), "No such person in this group");
        if (!contact.phones.length) return noPhone(String(i));
        ref = { kind: "contact", contactId: contact.id };
      }
      if (!refs.has(emergencyRefKey(ref))) refs.set(emergencyRefKey(ref), ref);
    }
    const primary = primaryUserId ? members.find((m) => m.userId === primaryUserId) : null;
    if (primaryUserId && !primary) return refused("primaryUserId", "Not a member of this group");
    if (primary && !phones.has(primary.userId)) return noPhone("primaryUserId");

    const rankOf = new Map([...refs.keys()].map((key, i) => [key, i + 1]));
    const contactRanks = new Map<string, number>();
    const memberRanks = new Map<string, number>();
    for (const [key, ref] of refs) {
      const rank = rankOf.get(key)!;
      if (ref.kind === "contact") {
        contactRanks.set(ref.contactId, rank);
        continue;
      }
      const member = members.find((m) => m.userId === ref.userId)!;
      const linked = contacts.filter((c) => c.memberUserId === ref.userId);
      const place = placeOf(member, linked, phones.get(ref.userId));
      if (place.onMember) memberRanks.set(ref.userId, rank);
      for (const contact of place.contacts) contactRanks.set(contact.id, rank);
    }
    for (const contact of contacts) {
      const failed = await setContactRank(tx, contact, contactRanks.get(contact.id) ?? null);
      if (failed) return failed;
    }
    const isPrimary = (m: CareGroupMember) =>
      primaryUserId === undefined ? m.isPrimaryContact : m.userId === primaryUserId;
    // Whoever is called first now goes last: at most one per group (a unique index).
    for (const member of [...members].sort((a, b) => Number(isPrimary(a)) - Number(isPrimary(b)))) {
      const failed = await setMemberPlace(tx, member, {
        emergencyRank: memberRanks.get(member.userId) ?? null,
        isPrimaryContact: isPrimary(member),
        emergencyDroppedAt: null,
      });
      if (failed) return failed;
    }
    return { contacts: [...refs.values()], primaryUserId: members.find(isPrimary)?.userId ?? null };
  });

/**
 * Save someone new as a person and put them last on the list, in one write
 * (owners and admins). Nobody else's row changes. Returns the person.
 */
export const addPerson = (
  ctx: ServiceContext,
  groupId: string,
  input: Omit<Extract<EmergencyPerson, { kind: "new" }>, "kind">,
) =>
  withDeadlockRetry(ctx, async (tx) => {
    const parsed = emergencyListZSchema.safeParse({ people: [{ kind: "new", ...input }] });
    if (!parsed.success) return invalid("emergencyContactService:invalid", parsed.error);
    const members = await forManager(ctx, groupId, tx);
    if (isError(members)) return members;
    const before = await providerModel.lockForEmergency(groupId, [], tx);
    if (isError(before)) return before;
    if (emergencyOrder(members, before).length >= MAX_EMERGENCY_CONTACTS)
      return refused("name", `At most ${MAX_EMERGENCY_CONTACTS} emergency contacts`);
    const saved = await savePeople({ ...ctx, tx }, groupId, parsed.data.people);
    if (saved) return saved;
    const added = await providerModel.lockLive(input.id, tx, "update");
    if (isError(added)) return added;
    if (!added) return refused("name", "No such person in this group");
    const last = Math.max(0, ...[...members, ...before].map((p) => p.emergencyRank ?? 0));
    const failed = await setContactRank(tx, added, last + 1);
    return failed ?? { ...added, emergencyRank: last + 1 };
  });

/**
 * Take a saved person off the list, and delete them when nothing else uses
 * them: no assignment, record, note, tag or place (owners and admins).
 * Returns whether they were deleted, or null when there is no such person on
 * the list: one linked to a member is there as that member.
 */
export const removePerson = (ctx: ServiceContext, groupId: string, contactId: string) =>
  withDeadlockRetry(ctx, async (tx) => {
    const members = await forManager(ctx, groupId, tx);
    if (isError(members)) return members;
    const contact = await providerModel.lockLive(contactId, tx, "update");
    if (isError(contact)) return contact;
    if (contact?.groupId !== groupId || contact.emergencyRank == null) return null;
    if (members.some((m) => m.userId === contact.memberUserId)) return null;
    // What hangs on them from another time than theirs, or names them, is a use; their own edits aren't.
    const times = [contact.createdAt, contact.updatedAt];
    const uses = await connectorImportUseModel.useOf(groupId, "provider", [contactId], times, tx);
    if (isError(uses)) return uses;
    const isFree = uses.get(contactId) === "free";
    const failed = await setContactRank(tx, contact, null);
    if (failed) return failed;
    if (isFree) {
      const removed = await providerService.remove({ ...ctx, tx }, contactId);
      if (isError(removed)) return removed;
    }
    return { name: contact.name, isDeleted: isFree };
  });
