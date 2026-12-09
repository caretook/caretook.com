import type { Words } from "@caretook/data/i18n";

import { labelWords, members } from "@caretook/data/i18n";
import {
  role as roleNames,
  roleChanges,
  roleDescription,
  roleGroup,
  roleSees,
} from "@caretook/data/labels/roles";
import { isGroupRoleName } from "@caretook/data/permissions";

// A role as people read it, in the language of `words`; a role this build doesn't know shows as it is.

/** A role's name; none is "Member". */
export const roleName = (role: string | null, words: Words) =>
  role === null
    ? words.of(members)("fallbackName")
    : isGroupRoleName(role)
      ? labelWords({ role: roleNames }, role, words)
      : role;

/** Who a role is for and what it may do; empty for a role this build doesn't know. */
export const roleAbout = (role: string | null, words: Words) =>
  isGroupRoleName(role) ? labelWords({ roleDescription }, role, words) : "";

/** What a role can see. */
export const roleSeeing = (role: keyof typeof roleSees, words: Words) =>
  labelWords({ roleSees }, role, words);

/** What a role can change. */
export const roleChanging = (role: keyof typeof roleChanges, words: Words) =>
  labelWords({ roleChanges }, role, words);

/** A role picker's group heading. */
export const roleGroupName = (group: keyof typeof roleGroup, words: Words) =>
  labelWords({ roleGroup }, group, words);
