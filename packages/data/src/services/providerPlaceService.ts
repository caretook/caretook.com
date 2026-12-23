import type { Provider, ProviderPlaceLinkInput, Tx } from "../db";
import type { ServiceContext } from "./types";

import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import { canBeAt, providerPlaceId, providerPlaceLinkZSchema } from "../db/schema";
import { isError, newError } from "../errors";
import { providerModel, providerPlaceModel } from "../models";
import { rejectError } from "../permissions";
import { refuseContactEdit } from "./contactAccess";
import { invalid } from "./invalid";

// The places a person or a lab works at, many to many. Write through here:
// this is where both ends are checked (live, in the link's group, and of
// types that go together: `canBeAt`).
//
// A link's id is derived from its pair (`providerPlaceId`), so linking is
// idempotent everywhere: a replay, or two devices linking the same pair.

export const schemaName = providerPlaceModel.schemaName;

const inGroup = (groupId: string) => ({ groupId: { type: "eq" as const, value: groupId } });
const oneOf = (ids: readonly string[]) => ({ type: "inArray" as const, value: [...ids] });

/** The refusal of a place, on the field that names it. */
const badPlace = () =>
  newError({
    code: "providerPlaceService:badPlace",
    meta: {
      issues: [{ path: "placeIds", message: "Choose a place in this care group that they can work at" }],
    },
  });

/** The live provider the actor can see, or the right refusal. */
const visibleProvider = async (ctx: ServiceContext, tx: Tx, id: string) => {
  const visible = await providerModel.getById(id, { ...ctx, tx });
  if (isError(visible) || visible) return visible;
  const any = await providerModel.getById(id, { authUser: SYSTEM_USER, tx });
  if (isError(any)) return any;
  return any ? rejectError(ctx.authUser) : newError({ code: "providerPlaceService:providerNotFound" });
};

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/**
 * Each provider's live places, A to Z, of a group's `providers` (those the
 * caller has read: a place that isn't among them is left out). One read.
 */
export const placesOf = async (ctx: ServiceContext, groupId: string, providers: readonly Provider[]) => {
  const links = await providerPlaceModel.list({ ...ctx, filter: inGroup(groupId) });
  if (isError(links)) return links;
  const byId = new Map(providers.map((p) => [p.id, p]));
  const places = new Map<string, Provider[]>();
  for (const { providerId, placeId } of links.data) {
    const place = byId.get(placeId);
    if (place && !place.deletedAt) places.set(providerId, [...(places.get(providerId) ?? []), place]);
  }
  for (const list of places.values())
    list.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return places;
};

/** The links of the group's `placeIds` whose provider is live, as the actor sees them, with that provider. */
export const peopleAt = async (ctx: ServiceContext, groupId: string, placeIds: readonly string[]) => {
  const links = await providerPlaceModel.list({
    ...ctx,
    filter: { ...inGroup(groupId), placeId: oneOf(placeIds) },
  });
  if (isError(links)) return links;
  if (!links.data.length) return [] as Provider[];
  const people = await providerModel.list({
    ...ctx,
    filter: { ...inGroup(groupId), id: oneOf([...new Set(links.data.map((l) => l.providerId))]) },
  });
  return isError(people) ? people : people.data;
};

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/**
 * Say a provider works at a place. Writers only. Both must be live, in
 * `groupId`, and go together (`canBeAt`), and the provider the actor's to
 * edit (`canEditContact`). A pair already linked returns its link.
 */
export const link = (ctx: ServiceContext, input: ProviderPlaceLinkInput) =>
  withTransaction(async (tx) => {
    const parsed = providerPlaceLinkZSchema.safeParse(input);
    if (!parsed.success) return invalid("providerPlaceService:invalid", parsed.error);
    const { groupId, providerId, placeId } = parsed.data;
    const id = providerPlaceId(providerId, placeId);

    const visible = await visibleProvider(ctx, tx, providerId);
    if (isError(visible)) return visible;
    if (visible.groupId !== groupId) return newError({ code: "providerPlaceService:immutable" });

    // Both locked until the save commits, in one order, so a delete of either,
    // or a change of its type, waits for it (and then sees the link) or goes
    // first (and this reads it so). The group check below scopes the place.
    const ends = new Map<string, Provider>();
    for (const end of [...new Set([providerId, placeId])].sort()) {
      const locked = await providerModel.lockLive(end, tx, "share");
      if (isError(locked)) return locked;
      if (locked) ends.set(end, locked);
    }
    const provider = ends.get(providerId);
    if (!provider) return newError({ code: "providerPlaceService:providerNotFound" });
    const refused = await refuseContactEdit(ctx, tx, provider);
    if (refused) return refused;
    const place = ends.get(placeId);
    if (!place || placeId === providerId || place.groupId !== groupId || !canBeAt(provider.type, place.type))
      return badPlace();

    const existing = await providerPlaceModel.getById(id, { ...ctx, tx });
    if (isError(existing)) return existing;
    if (existing) return existing;
    return providerPlaceModel.create({ ...ctx, tx, data: { id, groupId, providerId, placeId } });
  }, ctx);

/**
 * Remove a link (a hard delete). Writers only, as `link`. Removing a link that's
 * already gone is fine (a replay); one the actor can see but not remove is
 * refused.
 */
export const unlink = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const linked = await providerPlaceModel.getById(id, { ...ctx, tx });
    if (isError(linked)) return linked;
    const provider = linked && (await providerModel.getById(linked.providerId, { ...ctx, tx }));
    if (isError(provider)) return provider;
    const refused = provider && (await refuseContactEdit(ctx, tx, provider));
    if (refused) return refused;
    const res = await providerPlaceModel.remove({ ...ctx, tx, filter: { id: { type: "eq", value: id } } });
    if (!isError(res)) return res;
    if (res.code !== "baseModel:remove:nothingRemoved") return res;
    const any = await providerPlaceModel.getById(id, { authUser: SYSTEM_USER, tx });
    if (isError(any)) return any;
    return any ? rejectError(ctx.authUser) : { ids: [] as string[] };
  }, ctx);

/**
 * Make `placeIds` the whole set of a provider's places: the others are
 * unlinked, the new ones linked with `link`'s checks. All or nothing. A link
 * to a deleted place stays, as an Undo of that delete needs it.
 */
export const setPlaces = (
  ctx: ServiceContext,
  { groupId, providerId, placeIds }: { groupId: string; providerId: string; placeIds: readonly string[] },
) =>
  withTransaction(async (tx) => {
    const existing = await providerPlaceModel.list({
      ...ctx,
      tx,
      filter: { ...inGroup(groupId), providerId: { type: "eq", value: providerId } },
    });
    if (isError(existing)) return existing;
    const wanted = new Set(placeIds.map((id) => id.toLowerCase()));
    const extra = existing.data.filter((l) => !wanted.has(l.placeId));
    if (extra.length) {
      const live = await providerModel.list({
        ...ctx,
        tx,
        filter: { id: oneOf(extra.map((l) => l.placeId)) },
      });
      if (isError(live)) return live;
      const liveIds = new Set(live.data.map((p) => p.id));
      for (const { id } of extra.filter((l) => liveIds.has(l.placeId))) {
        const gone = await unlink({ ...ctx, tx }, id);
        if (isError(gone)) return gone;
      }
    }
    for (const placeId of wanted) {
      const linked = await link({ ...ctx, tx }, { groupId, providerId, placeId });
      if (isError(linked)) return linked;
    }
    return null;
  }, ctx);

/**
 * Remove the links that a provider's new type rules out: its own places, and
 * those of deleted providers at it (live ones refuse the change first).
 */
export const dropUnfit = (
  ctx: ServiceContext,
  { id, groupId, type }: Pick<Provider, "id" | "groupId" | "type">,
) =>
  withTransaction(async (tx) => {
    const list = (end: "providerId" | "placeId") =>
      providerPlaceModel.list({
        ...ctx,
        tx,
        filter: { ...inGroup(groupId), [end]: { type: "eq" as const, value: id } },
      });
    const own = await list("providerId");
    if (isError(own)) return own;
    const at = await list("placeId");
    if (isError(at)) return at;
    if (!own.data.length && !at.data.length) return null;
    const others = await providerModel.list({
      ...ctx,
      tx,
      includeDeleted: true,
      filter: { id: oneOf([...own.data.map((l) => l.placeId), ...at.data.map((l) => l.providerId)]) },
    });
    if (isError(others)) return others;
    const typeOf = new Map(others.data.map((p) => [p.id, p.type]));
    const unfit = [
      ...own.data.filter((l) => !canBeAt(type, typeOf.get(l.placeId) ?? "")),
      ...at.data.filter((l) => !canBeAt(typeOf.get(l.providerId) ?? "", type)),
    ];
    for (const { id: linkId } of unfit) {
      const gone = await unlink({ ...ctx, tx }, linkId);
      if (isError(gone)) return gone;
    }
    return null;
  }, ctx);
