import type { EntryMemberRole } from "../../db/schema/timeline/entryMember";

import { ENTRY_DEFAULT_ROLES } from "./entryMembers";

// A role on an entry as it's stored: a built-in's word, or `custom-` and the
// id of one of the group's own roles. Pure and client-safe.

/** A group's own role, as stored: `custom-` and its row's id, in lowercase. */
export type CustomRole = `custom-${string}`;

/** A role someone holds on an entry, or that it needs: a built-in, or a group's own. */
export type EntryRole = EntryMemberRole | CustomRole;

/** Every built-in, by its word; a missing one is a type error. */
const BUILT_IN: Readonly<Record<EntryMemberRole, true>> = {
  going: true,
  driver: true,
  with: true,
  phoneSupport: true,
  gave: true,
  assisted: true,
  measured: true,
};

const CUSTOM = /^custom-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

const isBuiltIn = (stored: string): stored is EntryMemberRole => Object.hasOwn(BUILT_IN, stored);
const isCustom = (stored: string): stored is CustomRole => CUSTOM.test(stored);

/** The role a group's own role (its row's id, in any case) is stored as. */
export const customRole = (id: string): CustomRole => `custom-${id.toLowerCase()}`;

/** The row's id in a group's own role; null for a built-in, and for an id that's malformed or uppercase. */
export const customRoleId = (role: EntryRole): string | null => CUSTOM.exec(role)?.[1] ?? null;

/** A stored role, parsed: null when it's neither a built-in nor a group's own. */
export const toEntryRole = (stored: string): EntryRole | null =>
  isBuiltIn(stored) || isCustom(stored) ? stored : null;

/**
 * On an event with no role, by the role as it reads (`readRole`, so an older
 * With too): stored as `going`, and never named; someone in it is on the event
 * and nothing more, and an open one needs someone.
 */
export const isNoRole = (role: EntryRole): role is "going" => role === "going";

/** Gave or Measured: it holds one person, and is the logger's until a row names someone. */
export const isDefaultRole = (role: EntryRole): role is "gave" | "measured" =>
  ENTRY_DEFAULT_ROLES.some((one) => one === role);
