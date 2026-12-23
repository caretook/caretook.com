import type { SyncDb } from "../sync/index";

import { isPersonType } from "@caretook/data/schema";
import { and, eq, isNull } from "drizzle-orm";
import { careGroupMembers, providers } from "../sync/schema";
import { linkedMemberSql } from "./providerPlaces.sync";

// The saved person (a provider) a row names by its `contact_id`: a todo's
// assignee, someone in an entry's role.

/** The saved person a row names, as its query reads them; `memberId`: the current member they are linked to. */
export type HeldContact = { name: string; type: string; memberId: string | null };

/**
 * What a query selects as `contact`: who `alias.contact_id` names, as
 * `{ name, type, memberId }` JSON; null when there's none or they were deleted.
 */
export const contactSql = (alias: string) =>
  `(SELECT json_object('name', person.name, 'type', person.type,
      'memberId', ${linkedMemberSql("person")}) FROM provider person
    WHERE person.id = ${alias}.contact_id AND person.deleted_at IS NULL) AS contact`;

/** The member whose what `alias.contact_id` has is, or null: they are linked to that saved person. */
export const contactMemberSql = (alias: string) =>
  `(SELECT ${linkedMemberSql("person")} FROM provider person
    WHERE person.id = ${alias}.contact_id AND person.deleted_at IS NULL)`;

/** `contactSql`'s column, read. */
export const contactOf = (json: string | null | undefined): HeldContact | null => {
  if (!json) return null;
  const { name, type, memberId } = JSON.parse(json) as Partial<Record<keyof HeldContact, string | null>>;
  return { name: name ?? "", type: type ?? "", memberId: memberId ?? null };
};

/** The current member saved person `contactId` is linked to, as it is in `tx`, or null. */
export const linkedMemberIn = async (tx: Pick<SyncDb["drizzle"], "select">, contactId: string | null) => {
  if (!contactId) return null;
  const [row] = await tx
    .select({ userId: careGroupMembers.userId })
    .from(providers)
    .innerJoin(
      careGroupMembers,
      and(
        eq(careGroupMembers.groupId, providers.groupId),
        eq(careGroupMembers.userId, providers.memberUserId),
      ),
    )
    .where(and(eq(providers.id, contactId), isNull(providers.deletedAt)))
    .limit(1);
  return row?.userId ?? null;
};

/**
 * Whether `contactId` is a live saved person of the group, never a place: who
 * may be given something. `tx`: the device's database, or a transaction the
 * caller holds, which sees a person it has just saved.
 */
export const isLivePerson = async (
  tx: Pick<SyncDb["drizzle"], "select">,
  groupId: string,
  contactId: string,
) => {
  const [row] = await tx
    .select({ type: providers.type })
    .from(providers)
    .where(and(eq(providers.id, contactId), eq(providers.groupId, groupId), isNull(providers.deletedAt)))
    .limit(1);
  return !!row && isPersonType(row.type ?? "");
};
