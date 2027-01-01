/** What staff are told when a guard on staff accounts refuses (`roleChangeRefusal`, `disableRefusal`). */
export const STAFF_REFUSAL_MESSAGES = {
  self: "You can't do that to your own account.",
  lastAdmin: "There must always be at least one admin.",
  unknownRole: "That isn't a staff role.",
  unchanged: "They already have that role.",
  noPasskey: "They need a passkey first: ask them to add one in Account settings, Sign-in.",
} as const;

export type StaffRefusal = keyof typeof STAFF_REFUSAL_MESSAGES;
