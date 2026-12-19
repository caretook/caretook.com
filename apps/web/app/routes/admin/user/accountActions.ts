import type { StaffCapability } from "@caretook/data/schema";
import type { DeletedRecords } from "../accountDeletion";
import type { ActionCopy } from "./helpActions";

import { ASSIGNABLE_ROLE_NAMES } from "@caretook/data/schema";
import { formString } from "../../../lib/core/form";
import { accountDeletedMessage, recordsDeletedMessage } from "../accountDeletion";
import { staffRoleLabel } from "../accountDisplay";
import { countText } from "../groupDisplay";

// The account actions beyond the help ones: disable,
// re-enable, a two-factor reset, the staff role, deletion, and deleting a deleted
// account's records (admins only), and the care group limit
// (admin and support). Each takes a reason, like the help
// actions, and needs its own capability. Pure, tested.

export const ACCOUNT_ACTION_INTENTS = [
  "disable",
  "enable",
  "resetTwoFactor",
  "setRole",
  "setGroupLimit",
  "delete",
  "deleteRecords",
] as const;
export type AccountActionIntent = (typeof ACCOUNT_ACTION_INTENTS)[number];

export const isAccountActionIntent = (value: unknown): value is AccountActionIntent =>
  ACCOUNT_ACTION_INTENTS.some((i) => i === value);

/** What each action needs (the API checks it again). */
export const ACCOUNT_ACTION_CAPABILITY: Record<AccountActionIntent, StaffCapability> = {
  disable: "users.disable",
  enable: "users.disable",
  resetTwoFactor: "users.disable",
  setRole: "users.setRole",
  setGroupLimit: "users.limits",
  delete: "users.delete",
  deleteRecords: "users.delete",
};

export type AccountActionRequest = {
  intent: AccountActionIntent;
  reason: string;
  role?: string;
  /** The care group limit: null for the default (a blank field); NaN when it isn't a number, which the API refuses. */
  limit?: number | null;
  /** The account's email, as typed to confirm its deletion. */
  confirmEmail?: string;
  /** Whether the entries and todos they added go with the account. */
  records?: boolean;
  /** The word typed to confirm deleting a deleted account's records. */
  confirmWord?: string;
};

/** A typed care group limit as the API takes it: blank is null (the default). */
export const parseGroupLimit = (text: string): number | null => (text.trim() === "" ? null : Number(text));

/** The posted form as an admin action, or null when its intent isn't one. */
export const parseAccountActionForm = (form: FormData): AccountActionRequest | null => {
  const text = (name: string) => formString(form, name).trim();
  const intent = text("intent");
  if (!isAccountActionIntent(intent)) return null;
  return {
    intent,
    reason: text("reason"),
    ...(intent === "setRole" ? { role: text("role") } : {}),
    ...(intent === "setGroupLimit" ? { limit: parseGroupLimit(text("limit")) } : {}),
    ...(intent === "delete"
      ? { confirmEmail: text("confirmEmail"), records: text("records") === "true" }
      : {}),
    ...(intent === "deleteRecords" ? { confirmWord: text("confirmWord") } : {}),
  };
};

/** "1 session", "2 sessions". */
const sessions = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "session" : "sessions"}`;

/** A role's name in a sentence: "an admin", "support", "a member". */
const roleInSentence = (role: string) =>
  role === "admin" ? "an admin" : role === "support" ? "support" : "a member";

/** What the page says after `intent` went through. */
export const accountActionDoneMessage = (
  intent: AccountActionIntent,
  result: {
    revoked?: number;
    role?: string;
    limit?: number;
    override?: number | null;
    records?: DeletedRecords;
  } = {},
) => {
  switch (intent) {
    case "disable":
      return `Disabled. Signed out of ${sessions(result.revoked ?? 0)}.`;
    case "enable":
      return "Re-enabled. They can sign in again.";
    case "resetTwoFactor":
      return `Two-factor is off. Signed out of ${sessions(result.revoked ?? 0)}.`;
    case "setRole":
      return `They're ${roleInSentence(result.role ?? "member")} now.`;
    case "setGroupLimit": {
      const n = result.limit ?? 0;
      const groups = `${n.toLocaleString("en-US")} care ${n === 1 ? "group" : "groups"}`;
      return result.override === null ? `Back to the default: ${groups}.` : `They can start ${groups} now.`;
    }
    case "delete":
      return accountDeletedMessage(result.records ?? null);
    case "deleteRecords":
      return recordsDeletedMessage(result.records ?? { entries: 0, todos: 0, emptied: 0 });
  }
};

export const DISABLE_COPY: ActionCopy = {
  button: "Disable account",
  title: "Disable this account?",
  message:
    "Every session is signed out now, and it can't sign in or sync until it's re-enabled; sync already under way can last up to 15 minutes. Its groups and data stay.",
  confirm: "Disable",
};

export const ENABLE_COPY: ActionCopy = {
  button: "Re-enable account",
  title: "Re-enable this account?",
  message: "It can sign in again with its password, an emailed link or a code. Its groups are as they were.",
  confirm: "Re-enable",
};

export const RESET_TWO_FACTOR_COPY: ActionCopy = {
  button: "Reset two-factor",
  title: "Reset their two-factor?",
  message:
    "Their authenticator app and backup codes stop working, and every session is signed out now. They sign in with their password, an emailed link or a code alone until they turn it on again in settings.",
  confirm: "Reset",
};

export const DELETE_COPY: ActionCopy = {
  button: "Delete account",
  title: "Delete this account?",
  message: "Deleted for good, now. It can't be undone.",
  confirm: "Delete account",
};

export const DELETE_RECORDS_COPY: ActionCopy = {
  button: "Delete their records",
  title: "Delete their records?",
  message: "Deleted for good, now. It can't be undone. It can be run again.",
  confirm: "Delete records",
};

/** What's typed to delete a deleted account's records: no address is left. */
export const DELETE_RECORDS_WORD = "DELETE";

/** Whether `typed` is that word, spaces around it aside. */
export const isDeleteWord = (typed: string) => typed.trim() === DELETE_RECORDS_WORD;

/** The box that takes the person's records too. */
export const DELETE_RECORDS_LABEL = "Also delete the entries and todos they added";

/** What a deletion takes and leaves, and what else to know, one line each. */
export type DeletionTerms = { goes: readonly string[]; stays: readonly string[]; notes: readonly string[] };

/** What deleting someone's records takes: theirs in every group, for every member. */
export const RECORDS_GO = [
  "The entries (notes, events, doses, vitals and symptoms) and todos they added in care groups they shared or left, for every member.",
  "The visits Caretook made for the event series they set up, for every member.",
] as const;

/** What deleting someone's records leaves for the other members. */
export const RECORDS_STAY = [
  "Shared lists: medications, dose times, providers, conditions, allergies, care periods and event series.",
  'A todo of theirs with another member\'s subtask under it, as "Deleted todo" with its words gone. The subtask is untouched.',
] as const;

/** What staff need to know before deleting anyone's records. */
export const RECORDS_NOTES = [
  "These records belong to their care groups, whose owners look after them for the family, and other people there rely on them. If deleting them would hurt a group, tell the person what it would lose, and you may contact the group's owners. If the person still asks, delete them within the 45 days.",
  "Doses they logged go, so a dose that was given can show as due again. Tell the family before you delete.",
  "What other people typed in their notes and todos goes too.",
  "Later occurrences of a repeating todo stay with their words, also the ones this person made.",
  "An event series that stays goes on making visits.",
  "Medication and condition changes stay.",
] as const;

/** What staff read when the person has no records in any group. */
export const NO_RECORDS = "They have no entries or todos to delete in any care group.";

/** What staff read when the counts didn't load: they can still delete. */
export const RECORDS_FAILED = "The counts couldn't be loaded. You can still delete.";

/**
 * What one group would lose. The todos are the most that would go: one with
 * another member's subtask under it stays, emptied.
 */
export const recordsToDeleteText = ({ entries, todos }: { entries: number; todos: number }) =>
  !entries && !todos
    ? "No entries or todos of theirs"
    : `${countText(entries, "entry", "entries")}, ${todos ? "up to " : ""}${countText(todos, "todo", "todos")}`;

/** What deleting a deleted account's records takes and leaves. */
export const DELETE_RECORDS_TERMS: DeletionTerms = {
  goes: RECORDS_GO,
  stays: RECORDS_STAY,
  notes: RECORDS_NOTES,
};

/** What deleting an account takes and leaves, with its person's records or without. */
export const accountDeletionTerms = (records: boolean): DeletionTerms => ({
  goes: [
    "Their account and sign-in.",
    "Care groups only they are in, with all their records.",
    ...(records ? RECORDS_GO : []),
  ],
  stays: records
    ? RECORDS_STAY
    : [
        'In care groups they share or have left: the shared lists, and the entries and todos they added, shown to the other members as added by "Former member".',
      ],
  notes: records ? RECORDS_NOTES : [],
});

/** Whether `typed` is the account's email, spaces around it and capitals aside, as the server compares it. */
export const isAccountEmail = (typed: string, email: string) =>
  typed.trim().toLowerCase() === email.trim().toLowerCase();

/** What staff read when the account is the only owner of shared groups, above the list of them. */
export const LAST_OWNER_MESSAGE =
  "Nothing was deleted. They're the only owner of these care groups, and other people are in them. Make another member an owner on each group's page first:";

/** The groups in the way, when the API refused a deletion because they'd have no owner; else undefined. */
export const lastOwnerGroups = (e: unknown) => {
  const { data } = (e ?? {}) as { data?: { code?: unknown; groups?: { id: string; name: string }[] } };
  return data?.code === "accountDeletionService:lastOwner" ? data.groups : undefined;
};

const ROLE_EFFECT: Record<(typeof ASSIGNABLE_ROLE_NAMES)[number], string> = {
  admin:
    "Admins can do everything in /admin, including disabling accounts, changing staff roles and settings.",
  support:
    "Support can look up accounts and groups and help with sign-in, but can't disable accounts, change staff roles or settings.",
  member: "They lose access to /admin.",
};

/** The staff roles to choose from, in order, with their labels. */
export const ROLE_OPTIONS = ASSIGNABLE_ROLE_NAMES.map((role) => ({
  role,
  label: staffRoleLabel(role) ?? "Member",
}));

/** The confirm for giving an account `role`. */
export const setRoleCopy = (role: string): ActionCopy => {
  const known = ASSIGNABLE_ROLE_NAMES.find((r) => r === role) ?? "member";
  return {
    button: "Change role",
    title: known === "member" ? "Remove their staff role?" : `Make them ${staffRoleLabel(known)}?`,
    message: ROLE_EFFECT[known],
    confirm: known === "member" ? "Remove role" : `Make ${staffRoleLabel(known)}`,
  };
};

/** The confirm for setting an account's care group limit to `limit` (null: the default). */
export const setGroupLimitCopy = (limit: number | null): ActionCopy => ({
  button: "Change limit",
  title:
    limit === null
      ? "Use the default limit?"
      : `Let them start ${limit.toLocaleString("en-US")} care ${limit === 1 ? "group" : "groups"}?`,
  message:
    "It counts the groups they started and still own; groups they were invited to or that staff started don't count. Groups they already have stay.",
  confirm: limit === null ? "Use default" : "Change limit",
});
