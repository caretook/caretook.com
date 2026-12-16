import type { MyGroup } from "../core/rpc";
import type { GroupRow } from "../timeline/timeline.sync";

import { homePlace } from "@caretook/data/domain";
import { isEasyRole, isLoggerRole, isWriterRole } from "@caretook/data/permissions";

// The care group a group route is about, as its layout loads it once per
// navigation (`routes/app/groups/layout`). Pure: no database or React here,
// so web:unit can test it. `lib/app-shell/group.tsx` loads it and serves it to loaders
// (the router context) and components (`useGroup()`).

export type GroupRecipient = Readonly<{
  id: string;
  name: string;
  preferredName: string | null;
  /** The preferred name, else the name. */
  displayName: string;
  /** Where they live (IANA): medication times are in it. Null until it has synced. */
  timeZone: string | null;
  /** Their home's City, State, as saved; null when they have no home row. */
  home: Readonly<{ city: string | null; state: string | null }> | null;
  /** Where they live as people say it ("Springfield, OR"): the home's, else the older place text, else null. */
  place: string | null;
}>;

/** Everything a group screen may read about its group. Nothing else is loaded. */
export type GroupContext = Readonly<{
  /** The signed-in user. */
  userId: string;
  id: string;
  name: string;
  /** What the group is called on screen: the recipient's display name, else the group's name. */
  displayName: string;
  /** Your role in the group (null for a role this build doesn't know). */
  role: MyGroup["role"];
  /** Whether you may change the group's setup and anyone's entries (owners, admins, caretakers). */
  canWrite: boolean;
  /** Whether you may log care: add entries, doses and Given all (writers, and an Easy helper). */
  canLog: boolean;
  /** Whether your role is one of the easy roles (Easy helper, Easy viewer): the easy view always. */
  easyRole: boolean;
  recipient: GroupRecipient | null;
}>;

/** The context for one of `userId`'s local group rows. */
export const toGroupContext = (row: GroupRow, userId: string): GroupContext => {
  const home = row.recipient_home_id ? { city: row.recipient_city, state: row.recipient_state } : null;
  const recipient: GroupRecipient | null = row.recipient_id
    ? {
        id: row.recipient_id,
        name: row.recipient_name ?? "",
        preferredName: row.recipient_preferred_name || null,
        displayName: row.recipient_preferred_name || row.recipient_name || "",
        timeZone: row.recipient_time_zone || null,
        home,
        place: homePlace(home) ?? (row.recipient_place?.trim() || null),
      }
    : null;
  const name = row.name ?? "";
  return {
    userId,
    id: row.id,
    name,
    displayName: recipient?.displayName || name,
    role: (row.role ?? null) as MyGroup["role"],
    canWrite: isWriterRole(row.role),
    canLog: isLoggerRole(row.role),
    easyRole: isEasyRole(row.role),
    recipient,
  };
};
