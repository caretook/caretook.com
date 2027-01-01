import { accessCodeExistingAccount } from "./templates/accessCodeExistingAccount";
import { appInvite } from "./templates/appInvite";
import { assistantsRequested } from "./templates/assistantsRequested";
import { contactMessage } from "./templates/contactMessage";
import { demoBackLink, demoFirstLink } from "./templates/demoLink";
import { approveEmailChange, confirmNewEmail } from "./templates/emailChange";
import { firstAccountCode } from "./templates/firstAccountCode";
import { groupInvite } from "./templates/groupInvite";
import { joinApproved, joinDeclined, joinRequested } from "./templates/joinRequests";
import { ownerInvite } from "./templates/ownerInvite";
import { passkeyChanged } from "./templates/passkeyChanged";
import { problemReport } from "./templates/problemReport";
import { appointmentReminder, todoDue } from "./templates/reminders";
import { resetPassword } from "./templates/resetPassword";
import { passkeyOnlySignIn } from "./templates/passkeyOnlySignIn";
import { signInEmail } from "./templates/signInEmail";
import { staffGroupChange } from "./templates/staffGroupChange";
import { testMessage } from "./templates/testMessage";
import { twoFactorChanged } from "./templates/twoFactorChanged";
import { verifyEmail } from "./templates/verifyEmail";
import { waitlistInvite } from "./templates/waitlistInvite";

// Every notification Caretook sends, by name. Append new ones at the end.
// Typed as the literal object (never Record<string, …>), so a name picks its
// data type and an unknown name doesn't compile.
export const NOTIFICATIONS = {
  testMessage,
  verifyEmail,
  resetPassword,
  groupInvite,
  joinRequested,
  joinApproved,
  joinDeclined,
  ownerInvite,
  contactMessage,
  accessCodeExistingAccount,
  signInEmail,
  appointmentReminder,
  todoDue,
  assistantsRequested,
  staffGroupChange,
  approveEmailChange,
  confirmNewEmail,
  twoFactorChanged,
  problemReport,
  demoFirstLink,
  demoBackLink,
  firstAccountCode,
  appInvite,
  waitlistInvite,
  passkeyChanged,
  passkeyOnlySignIn,
} as const;

export type Notifications = typeof NOTIFICATIONS;
export type NotificationName = keyof Notifications;
