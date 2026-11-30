import type { GroupSetupFacts } from "./groupSetup";
import type { GroupSetup, SetupNudge } from "@caretook/data/schema";

import { isEasyRole, isGroupRoleName, isLoggerRole } from "@caretook/data/permissions";
import { groupHome } from "../core/urls";
import { groupSetupFinished, setsUpGroup, setupOpened } from "./groupSetup";

// The setup nudges' scheduler: which toast nudge, if any, is
// due now, or when to look again: the setup nudges for the person who sets
// the group up, and by role for everyone else, once they dismissed the welcome.
// Pure: the group layout's `useSetupNudges` feeds it the device's facts, the
// account's setup record and this device's own timing (the last time it
// showed a nudge, in local storage; whether this browser session has shown
// one, in session storage), and shows what it returns.

/** At most one nudge an hour on a device, after the session's first. */
export const SETUP_NUDGE_INTERVAL_MS = 60 * 60_000;
/** After Don't ask again, the next nudge follows this soon. */
export const SETUP_NUDGE_FOLLOW_UP_MS = 30_000;
/** How long a nudge's toast stays unless it's dismissed, used or no longer applies (other toasts: `TOAST_TIMEOUT`). */
export const SETUP_NUDGE_TIMEOUT = 120_000;

/**
 * What the nudges need to know about the group: the setup pages' facts,
 * whether anyone logged an entry, whether anyone else is in it, whether
 * this person has an assistant connected to it (null: unknown), has given
 * contact details in it, and has logged an entry of their own.
 */
export type SetupNudgeFacts = GroupSetupFacts &
  Readonly<{
    hasEntry: boolean;
    hasOtherMember: boolean;
    connected: boolean | null;
    hasContact: boolean;
    hasOwnEntry: boolean;
  }>;

type NudgeStep = Readonly<{ id: SetupNudge; done: (facts: SetupNudgeFacts) => boolean }>;

/**
 * The setter's nudges in the order they're offered, each with when its work is done
 * (by anyone; connect by this person, and while that's unknown).
 */
export const SETUP_NUDGE_ORDER = [
  { id: "help", done: groupSetupFinished },
  { id: "entry", done: (facts) => facts.hasEntry },
  { id: "invite", done: (facts) => facts.hasOtherMember },
  { id: "connect", done: (facts) => facts.connected !== false },
] as const satisfies readonly NudgeStep[];

const MEMBER_CONTACT = { id: "contact", done: (facts) => facts.hasContact } as const satisfies NudgeStep;
const MEMBER_ENTRY = { id: "entry", done: (facts) => facts.hasOwnEntry } as const satisfies NudgeStep;

/** A nudge the scheduler offers (the stored record may list more). */
export type OfferedNudge = (
  typeof SETUP_NUDGE_ORDER | readonly (typeof MEMBER_CONTACT | typeof MEMBER_ENTRY)[]
)[number]["id"];

/**
 * The nudges for a member who didn't set the group up, in order: contact for
 * every regular role, and a first entry of their own for a role that logs. An
 * Easy viewer, no role and one this build doesn't know get none.
 */
export const memberNudgeOrder = (
  role: string | null | undefined,
): readonly (typeof MEMBER_CONTACT | typeof MEMBER_ENTRY)[] => [
  ...(isGroupRoleName(role) && !isEasyRole(role) ? [MEMBER_CONTACT] : []),
  ...(isLoggerRole(role) ? [MEMBER_ENTRY] : []),
];

/** Whether `pathname` is one of the group's setup pages (no nudge shows over them). */
export const onSetupPage = (pathname: string, groupId: string) => {
  const base = `${groupHome(groupId)}/setup`;
  return pathname === base || pathname.startsWith(`${base}/`);
};

export type SetupNudgeInput = Readonly<{
  groupId: string;
  userId: string;
  role: string | null | undefined;
  /** The device's facts, or null until it has answered. */
  facts: SetupNudgeFacts | null;
  /** Whether the server has answered for the settings on this device (`settingsKnown`). */
  settingsKnown: boolean;
  settings: Readonly<{ groupSetup: GroupSetup; setupDismissed: readonly string[] }>;
  /** A setup page is open. */
  onSetupPage: boolean;
  now: number;
  /** When this device last showed a nudge (ms), or null. */
  lastShownAt: number | null;
  /** This browser session has shown a nudge. */
  shownThisSession: boolean;
  /** After a Don't ask again: when the next nudge may follow (ms), or null. */
  followUpAt: number | null;
}>;

/** The nudge to show now, or none and when to look again (null: only when something changes). */
export type SetupNudgePlan = { nudge: OfferedNudge } | { nudge: null; checkAt: number | null };

const NONE: SetupNudgePlan = { nudge: null, checkAt: null };

type EligibilityInput = Pick<
  SetupNudgeInput,
  "groupId" | "userId" | "role" | "facts" | "settingsKnown" | "settings"
>;

/**
 * The nudges left whatever the time and the page, in order: only with known
 * settings; for the person who sets the group up, once the setup pages were
 * opened (or the old setup card dismissed), and for another member, once they
 * dismissed the welcome.
 */
const nudgesLeft = (input: EligibilityInput): readonly OfferedNudge[] => {
  const { groupId, facts, settings } = input;
  if (!facts || !input.settingsKnown) return [];
  const setter = setsUpGroup({ userId: input.userId, role: input.role, facts });
  const dismissed = settings.setupDismissed.includes(groupId);
  if (!dismissed && !(setter && setupOpened(settings.groupSetup, groupId))) return [];
  const retired = settings.groupSetup[groupId]?.retired ?? [];
  const order: readonly (NudgeStep & { id: OfferedNudge })[] = setter
    ? SETUP_NUDGE_ORDER
    : memberNudgeOrder(input.role);
  return order.filter((n) => !retired.includes(n.id) && !n.done(facts)).map((n) => n.id);
};

/** The next nudge whatever the time and the page, or null. */
const nextInOrder = (input: EligibilityInput): OfferedNudge | null => nudgesLeft(input)[0] ?? null;

/**
 * Whether a nudge on screen still has its reason: its step isn't done, it
 * isn't retired (on another device), and this person still gets it. What isn't
 * known (the facts, the settings, the connection, unknown while it's read
 * again) doesn't end it.
 */
export const nudgeStillApplies = (nudge: OfferedNudge, input: EligibilityInput): boolean => {
  const { facts } = input;
  if (!facts || !input.settingsKnown) return true;
  return nudgesLeft({ ...input, facts: { ...facts, connected: facts.connected ?? false } }).includes(nudge);
};

/**
 * Whether to ask the server if this person has an assistant connected: only
 * when connect would be next if they hadn't. The answer doesn't change it.
 */
export const wantsConnected = ({
  facts,
  ...input
}: Omit<EligibilityInput, "facts"> & { facts: Omit<SetupNudgeFacts, "connected"> | null }): boolean =>
  nextInOrder({ ...input, facts: facts && { ...facts, connected: false } }) === "connect";

/**
 * The nudge due now, the first in this person's order (`SETUP_NUDGE_ORDER`
 * or `memberNudgeOrder`) that's neither done nor retired for this group, when
 * they may get one (`nextInOrder`) and no setup page is open. The session's first nudge
 * shows at once; after that one an hour, or a retirement's follow-up.
 */
export const nextSetupNudge = (input: SetupNudgeInput): SetupNudgePlan => {
  const { now } = input;
  const due = input.onSetupPage ? null : nextInOrder(input);
  if (!due) return NONE;
  if (!input.shownThisSession) return { nudge: due };
  const slots = [
    input.lastShownAt === null ? now : input.lastShownAt + SETUP_NUDGE_INTERVAL_MS,
    ...(input.followUpAt === null ? [] : [input.followUpAt]),
  ];
  const checkAt = Math.min(...slots);
  return checkAt <= now ? { nudge: due } : { nudge: null, checkAt };
};
