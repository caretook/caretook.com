import type { ServiceContext } from "./types";
import type { Tx } from "../db";

import { z } from "zod";
import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import { LANGUAGES } from "../db/schema/app-shell/language";
import { optionalTextZSchema, timeZoneZSchema } from "../db/schema";
import { canEditRecipient } from "../domain/profiles/profileVisibility";
import {
  HOME_LIMITS,
  homePlace,
  placeWithoutHome,
  placeWithoutMembers,
} from "../domain/profiles/recipientHome";
import { isError, newError } from "../errors";
import { entrySections } from "../i18n/en/entrySections";
import { serverWords } from "../i18n/server";
import {
  careGroupMemberModel,
  careRecipientHomeAddressModel,
  careRecipientHomeModel,
  careRecipientModel,
  memberContactShareModel,
  userModel,
} from "../models";
import { rejectError } from "../permissions";
import { actorRole } from "./emergencyContactService";
import { invalid } from "./invalid";

// Where the recipient lives: their City, State (`care_recipient_home`, one
// row per recipient, made on the first save), its street and ZIP
// (`care_recipient_home_address`, one row per home, made on their first save)
// and the time zone that applies there (`care_recipient.time_zone`), saved
// together. Owners, admins and caretakers write. Every member reads the City,
// State and zone from their device; only writers read the street and ZIP.
// A connected assistant reads the City, State alone (`getPlace`), as its member.

export const schemaName = careRecipientHomeModel.schemaName;

/** What writers save: what's left out keeps its value, and empty text clears. */
export const careRecipientHomeZSchema = z.strictObject({
  city: optionalTextZSchema(HOME_LIMITS.city).optional(),
  state: optionalTextZSchema(HOME_LIMITS.state).optional(),
  street: optionalTextZSchema(HOME_LIMITS.street).optional(),
  zip: optionalTextZSchema(HOME_LIMITS.zip).optional(),
  timeZone: timeZoneZSchema.optional(),
});

/** The fields that were given, or null when none were. */
const given = <T extends object>(fields: T): Partial<T> | null => {
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  return entries.length ? (Object.fromEntries(entries) as Partial<T>) : null;
};

/**
 * Save the recipient's City, State, street, ZIP and time zone, all or none
 * (owners, admins and caretakers), and return them as saved. A non-member gets
 * not-found; a viewer `permissions:unauthorized`. A street or ZIP makes the
 * home row if there is none; a save of the zone alone makes no row.
 */
export const saveHome = (
  ctx: ServiceContext,
  groupId: string,
  input: z.input<typeof careRecipientHomeZSchema>,
) =>
  withTransaction(async (tx) => {
    const parsed = careRecipientHomeZSchema.safeParse(input);
    if (!parsed.success) return invalid("careRecipientHomeService:invalid", parsed.error);
    const { city, state, street, zip, timeZone } = parsed.data;
    const placeData = given({ city, state });
    const addressData = given({ street, zip });

    const scope = { ...ctx, tx };

    const recipient = await careRecipientModel.get({
      ...scope,
      filter: { groupId: { type: "eq", value: groupId } },
    });
    if (isError(recipient)) return recipient;
    if (!recipient) return newError({ code: "careRecipientService:notFound" });

    const role = await actorRole(ctx, groupId, tx);
    if (isError(role)) return role;
    if (!canEditRecipient(role, "identity")) return rejectError(ctx.authUser);
    if (addressData && !canEditRecipient(role, "details")) return rejectError(ctx.authUser);

    const getSaved = async () => {
      const home = await careRecipientHomeModel.get({
        ...scope,
        filter: { recipientId: { type: "eq", value: recipient.id } },
      });
      if (isError(home)) return home;
      if (!home) return { home: null, address: null };
      const address = await careRecipientHomeAddressModel.get({
        ...scope,
        filter: { homeId: { type: "eq", value: home.id } },
      });
      if (isError(address)) return address;
      return { home, address };
    };
    let saved = await getSaved();
    if (isError(saved)) return saved;

    if (((placeData || addressData) && !saved.home) || (addressData && !saved.address)) {
      // A row to write isn't there to update yet: two first saves queue on the
      // group's members, and the later one finds the rows the first made.
      const members = await careGroupMemberModel.lockGroupMembers(groupId, tx);
      if (isError(members)) return members;
      saved = await getSaved();
      if (isError(saved)) return saved;
    }
    let { home, address } = saved;

    if (!home && (placeData || addressData)) {
      const created = await careRecipientHomeModel.create({
        ...scope,
        data: { groupId, recipientId: recipient.id, ...placeData },
      });
      if (isError(created)) return created;
      home = created;
    } else if (home && placeData) {
      const updated = await careRecipientHomeModel.update({
        ...scope,
        filter: { id: { type: "eq", value: home.id } },
        data: placeData,
      });
      if (isError(updated)) return updated;
      home = updated[0] ?? null;
    }

    if (home && addressData) {
      if (address) {
        const updated = await careRecipientHomeAddressModel.update({
          ...scope,
          filter: { id: { type: "eq", value: address.id } },
          data: addressData,
        });
        if (isError(updated)) return updated;
        address = updated[0] ?? null;
      } else {
        const created = await careRecipientHomeAddressModel.create({
          ...scope,
          data: { groupId, homeId: home.id, ...addressData },
        });
        if (isError(created)) return created;
        address = created;
      }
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
      address: address && { street: address.street, zip: address.zip },
      timeZone: timeZone ?? recipient.timeZone,
    };
  }, ctx);

/**
 * The recipient's "City, State" (`homePlace`) in group `groupId`, read as
 * `ctx`'s member through the home's own permissions, or null when none is
 * saved or `ctx` can't see it. Never the street or ZIP.
 */
export const getPlace = async (ctx: ServiceContext, groupId: string) => {
  const home = await careRecipientHomeModel.get({
    ...ctx,
    filter: { groupId: { type: "eq", value: groupId } },
  });
  if (isError(home)) return home;
  return homePlace(home);
};

/** The Home suggestion's name in every language, English first. */
const homeNames = () => [
  ...new Set(LANGUAGES.map((language) => serverWords(language).of(entrySections)("place.home"))),
];

/**
 * The group's members, with their names and the address each shares with it
 * (null when none); read as the system. A member who stopped sharing has no
 * address kept, so only their name matches (`placeWithoutMembers`).
 */
const groupMembers = async (groupId: string, tx: Tx) => {
  const system = { authUser: SYSTEM_USER, tx };
  const filter = { groupId: { type: "eq" as const, value: groupId } };
  const memberships = await careGroupMemberModel.list({ ...system, filter });
  if (isError(memberships)) return memberships;
  if (!memberships.data.length) return [];
  const shares = await memberContactShareModel.list({ ...system, filter });
  if (isError(shares)) return shares;
  // Unpaged, as a page holds at most `MAX_PAGE_SIZE` rows and every member counts.
  const users = await userModel.listWhole({
    ...system,
    filter: { id: { type: "inArray", value: memberships.data.map((m) => m.userId) } },
  });
  if (isError(users)) return users;
  return memberships.data.map((m) => ({
    name: users.data.find((u) => u.id === m.userId)?.name ?? null,
    address: shares.data.find((s) => s.userId === m.userId)?.address?.trim() || null,
  }));
};

/**
 * `places` in order, each with the recipient's home address taken out
 * (`placeWithoutHome`) and then members' addresses
 * (`placeWithoutMembers`), for what leaves the app. The caller must see the
 * group (a non-member gets not-found; a member of a group with no recipient
 * row has no home to take out); the street and the members' addresses are
 * read as the system, as a viewer may not read the street, and never leave
 * this function.
 */
export const withoutHomeAddress = (
  ctx: ServiceContext,
  groupId: string,
  places: readonly (string | null)[],
) =>
  withTransaction(async (tx) => {
    const recipient = await careRecipientModel.get({
      ...ctx,
      tx,
      filter: { groupId: { type: "eq", value: groupId } },
    });
    if (isError(recipient)) return recipient;
    if (!recipient) {
      // Null means a non-member or a group with no recipient row: tell them
      // apart by membership. A member's group has no home to take out.
      const role = await actorRole(ctx, groupId, tx);
      if (isError(role)) return role;
      if (!role) return newError({ code: "careRecipientService:notFound" });
    }
    const members = await groupMembers(groupId, tx);
    if (isError(members)) return members;
    if (!recipient) return places.map((place) => placeWithoutMembers(place, members));

    const system = { authUser: SYSTEM_USER, tx };
    const home = await careRecipientHomeModel.get({
      ...system,
      filter: { recipientId: { type: "eq", value: recipient.id } },
    });
    if (isError(home)) return home;
    const address = home
      ? await careRecipientHomeAddressModel.get({
          ...system,
          filter: { homeId: { type: "eq", value: home.id } },
        })
      : null;
    if (isError(address)) return address;

    const names = homeNames();
    return places.map((place) =>
      placeWithoutMembers(placeWithoutHome(place, address?.street ?? null, names), members),
    );
  }, ctx);
