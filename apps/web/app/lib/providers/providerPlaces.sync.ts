import type { SyncDb } from "../sync/index";
import type { DeviceRow } from "../sync/schema";

import { providerPlaceId } from "@caretook/data/schema";
import { inArray } from "drizzle-orm";
import { parseJson } from "../core/json";
import { providerPlaces, type providers } from "../sync/schema";

// The places a person or a lab works at, on this device (`provider_place`,
// one row per pair): the columns a provider's row reads them by, and the
// write of a whole list. A deleted place's links stay, so its Undo brings
// them back; they are never read.

/** A provider's row with its places, as `providerColumns` reads it. */
export type ProviderRow = DeviceRow<typeof providers> & {
  /** Its live places' ids, as a JSON list. */
  place_ids: string;
  /** The member of its group they are: null when it names no account, or one that isn't a member now. */
  member_id: string | null;
  /** That member's role in the group. */
  member_role: string | null;
};

const memberSql = (alias: string, column: "user_id" | "role") =>
  `(SELECT m.${column} FROM care_group_member m WHERE m.group_id = ${alias}.group_id AND m.user_id = ${alias}.member_user_id)`;

/** The member of the group a provider (`alias`) is linked to, or null. */
export const linkedMemberSql = (alias: string) => memberSql(alias, "user_id");

const LIVE_PLACES = (alias: string) => `FROM provider_place l
  JOIN provider w ON w.id = l.place_id AND w.group_id = l.group_id AND w.deleted_at IS NULL
  WHERE l.provider_id = ${alias}.id`;

/**
 * The columns of a provider (`alias`, its table's name in the query) with its
 * places and the member it is linked to: what every query read by `toProvider` selects.
 */
export const providerColumns = (alias: string) =>
  `${alias}.*, (SELECT json_group_array(l.place_id) ${LIVE_PLACES(alias)}) AS place_ids, ${linkedMemberSql(alias)} AS member_id,
  ${memberSql(alias, "role")} AS member_role`;

/** A provider's live places' names, as a JSON list (`parsePlaceList`), for a row that has no list of the group's to name them by. */
export const placeNamesColumn = (alias: string) =>
  `(SELECT json_group_array(w.name) ${LIVE_PLACES(alias)}) AS place_names`;

/** A JSON list of ids or names as the columns above give it. */
export const parsePlaceList = (json: string | null | undefined): string[] => {
  const list = parseJson(json ?? null);
  return Array.isArray(list) ? list.filter((v): v is string => typeof v === "string") : [];
};

/** The transaction of the provider's own write. */
type Tx = Parameters<Parameters<SyncDb["drizzle"]["transaction"]>[0]>[0];

export type PlaceLink = { providerId: string; placeId: string };

/** Link pairs in a write of the providers they name, after their rows: the upload keeps that order. */
export const addPlaceLinks = async (
  tx: Tx,
  { groupId, userId, now }: { groupId: string; userId: string; now: string },
  links: readonly PlaceLink[],
) => {
  for (const { providerId, placeId } of links)
    await tx.insert(providerPlaces).values({
      id: providerPlaceId(providerId, placeId),
      groupId,
      providerId,
      placeId,
      createdAt: now,
      updatedAt: now,
      createdBy: userId,
      updatedBy: userId,
    });
};

/** Make a provider's live places these, in the provider's own write: only what differs is written. */
export const setPlaces = async (
  tx: Tx,
  by: { groupId: string; userId: string; now: string },
  { id: providerId, placeIds: before }: { id: string; placeIds: readonly string[] },
  placeIds: readonly string[],
) => {
  const gone = before.filter((id) => !placeIds.includes(id));
  if (gone.length)
    await tx.delete(providerPlaces).where(
      inArray(
        providerPlaces.id,
        gone.map((id) => providerPlaceId(providerId, id)),
      ),
    );
  await addPlaceLinks(
    tx,
    by,
    placeIds.filter((id) => !before.includes(id)).map((placeId) => ({ providerId, placeId })),
  );
};
