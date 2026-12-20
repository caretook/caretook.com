import type { GroupSetupFacts } from "./groupSetup";
import type { GroupSetup, SetupNudge } from "@caretook/data/schema";

import { endOfDay } from "@caretook/data/domain";
import { isEasyRole, isGroupRoleName, isLoggerRole, isManagerRole } from "@caretook/data/permissions";
import { groupHome } from "../core/urls";
import { groupSetupFinished, setsUpGroup, setupOpened } from "./groupSetup";
import { inSetupWindow } from "./setupWindow";

// The setup nudges' scheduler: which toast nudge, if any, is
// due now, or when to look again: the setup nudges for the person who sets
// the group up, and by role for everyone else. They rotate: each showing is
// the next one left after the last shown for the group. Entry waits for the
// day after joining. While help to finish setting up is offered, the setter
// gets only it and entry, in turn. On the demo build entry is the only one,
// from the first visit.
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

/** Whether an assistant is connected: known, still being read, or unknown. */
export type Connected = boolean | "reading" | null;

/**
 * What the nudges need to know about the group: the setup pages' facts,
 * whether anyone else is in it, whether
 * this person has an assistant connected to it ("reading": being asked; null:
 * unknown), has given contact details in it, and has logged an entry of their own.
 */
export type SetupNudgeFacts = GroupSetupFacts &
  Readonly<{
    hasOtherMember: boolean;
    connected: Connected;
    hasContact: boolean;
    hasOwnEntry: boolean;
  }>;

type NudgeStep = Readonly<{ id: SetupNudge; done: (facts: SetupNudgeFacts) => boolean }>;

/**
 * The setter's nudges in the order they're offered (all but entry wait while help is), each with when its work is done
 * (by anyone; entry, connect and contact by this person, connect also while it's unknown).
 */
export const SETUP_NUDGE_ORDER = [
  { id: "help", done: groupSetupFinished },
  { id: "entry", done: (facts) => facts.hasOwnEntry },
  { id: "invite", done: (facts) => facts.hasOtherMember },
  { id: "connect", done: (facts) => facts.connected === true || facts.connected === null },
  { id: "contact", done: (facts) => facts.hasContact },
] as const satisfies readonly NudgeStep[];

const MEMBER_CONTACT = { id: "contact", done: (facts) => facts.hasContact } as const satisfies NudgeStep;
/** Only retiring it ends it: someone else is always in their group. */
const MEMBER_INVITE = { id: "invite", done: () => false } as const satisfies NudgeStep;
const MEMBER_ENTRY = { id: "entry", done: (facts) => facts.hasOwnEntry } as const satisfies NudgeStep;

/** A nudge the scheduler offers (the stored record may list more). */
export type OfferedNudge = (typeof SETUP_NUDGE_ORDER | readonly MemberNudge[])[number]["id"];

type MemberNudge = typeof MEMBER_CONTACT | typeof MEMBER_ENTRY | typeof MEMBER_INVITE;

/**
 * The nudges for a member who didn't set the group up, in order: a
 * first entry of their own for a role that logs, then (an owner or admin) inviting, then contact for every regular role. An
 * Easy viewer, no role and one this build doesn't know get none.
 */
export const memberNudgeOrder = (role: string | null | undefined): readonly MemberNudge[] => [
  ...(isLoggerRole(role) ? [MEMBER_ENTRY] : []),
  ...(isManagerRole(role) ? [MEMBER_INVITE] : []),
  ...(isGroupRoleName(role) && !isEasyRole(role) ? [MEMBER_CONTACT] : []),
];

/** Whether `pathname` is one of the group's setup or welcome pages (no nudge shows over them). */
export const onSetupPage = (pathname: string, groupId: string) => {
  const home = groupHome(groupId);
  return [`${home}/setup`, `${home}/welcome`].some(
    (base) => pathname === base || pathname.startsWith(`${base}/`),
  );
};

export type SetupNudgeInput = Readonly<{
  groupId: string;
  userId: string;
  role: string | null | undefined;
  /** The device's facts, or null until it has answered. */
  facts: SetupNudgeFacts | null;
  /** When this person joined the group (the setter: as it was made), or null while unknown. */
  joinedAt: string | null;
  /** Whether the server has answered for the settings on this device (`settingsKnown`). */
  settingsKnown: boolean;
  settings: Readonly<{
    groupSetup: GroupSetup;
    setupDismissed: readonly string[];
    /** Whether your account's contact details hold anything (unset: unknown). */
    hasContactDetails?: boolean;
  }>;
  /** The nudge this device last showed for the group, or null (an id no longer offered counts as none). */
  lastNudge: string | null;
  /** A setup page is open. */
  onSetupPage: boolean;
  /** They have just left the setup pages: help, if still offered, doesn't wait for its slot. */
  leftSetup: boolean;
  now: number;
  /** The device's zone: the day after joining starts in it. */
  timeZone: string;
  /** The demo build (`onDemo`): entry only, and at once (a visitor is trying it out, with nothing to set up). */
  demo?: boolean;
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
  | "groupId"
  | "userId"
  | "role"
  | "facts"
  | "joinedAt"
  | "settingsKnown"
  | "settings"
  | "now"
  | "timeZone"
  | "demo"
>;

const orderFor = (setter: boolean, role: string | null | undefined) =>
  (setter ? SETUP_NUDGE_ORDER : memberNudgeOrder(role)) as readonly (NudgeStep & { id: OfferedNudge })[];

/**
 * When entry can first come up: the start of the calendar day after joining (ms), or null while that's unknown.
 * On the demo, always.
 */
const entryStartsAt = ({
  joinedAt,
  timeZone,
  demo,
}: Pick<EligibilityInput, "joinedAt" | "timeZone" | "demo">) => {
  if (demo) return 0;
  const joined = joinedAt ? Date.parse(joinedAt) : Number.NaN;
  return Number.isFinite(joined) ? endOfDay(joined, timeZone) : null;
};

/**
 * The nudges left whatever the slot and the page, in order: only with known
 * settings, and for the person who sets the group up, once the setup pages
 * were opened (or the old setup card dismissed; the demo never opens them). Entry is left from the day
 * after joining. Help is offered within the setup window, until every step is
 * done or it's retired; while it is, only it and entry are left. On the demo
 * only entry ever is.
 */
const nudgesLeft = (input: EligibilityInput): readonly OfferedNudge[] => {
  const { groupId, settings } = input;
  // Your account's contact details, shared with the group or not, end contact as the group's facts do.
  const facts = input.facts && {
    ...input.facts,
    hasContact: input.facts.hasContact || !!settings.hasContactDetails,
  };
  if (!facts || !input.settingsKnown) return [];
  const setter = setsUpGroup({ userId: input.userId, role: input.role, facts });
  const opened = setupOpened(settings.groupSetup, groupId) || settings.setupDismissed.includes(groupId);
  if (setter && !opened && !input.demo) return [];
  const retired = settings.groupSetup[groupId]?.retired ?? [];
  const entryFrom = entryStartsAt(input);
  const entryStarted = entryFrom !== null && input.now >= entryFrom;
  const left = orderFor(setter, input.role)
    .filter((n) => !retired.includes(n.id) && !n.done(facts) && (n.id !== "entry" || entryStarted))
    .map((n) => n.id);
  if (input.demo) return left.filter((id) => id === "entry");
  const helpOffered = left.includes("help") && inSetupWindow(input.joinedAt, input.now);
  return left.filter((id) => (helpOffered ? id === "help" || id === "entry" : id !== "help"));
};

type RotationInput = EligibilityInput & Pick<SetupNudgeInput, "lastNudge">;

/**
 * The next nudge whatever the slot and the page, or null: the first left after
 * the last shown in this person's order, wrapping. The last shown holds its
 * place when it's done or retired since.
 */
const nextInRotation = (input: RotationInput): OfferedNudge | null => {
  const left = nudgesLeft(input);
  if (!left.length || !input.facts) return null;
  const setter = setsUpGroup({ userId: input.userId, role: input.role, facts: input.facts });
  const ids: readonly string[] = orderFor(setter, input.role).map((n) => n.id);
  const last = input.lastNudge === null ? -1 : ids.indexOf(input.lastNudge);
  return left.find((id) => ids.indexOf(id) > last) ?? left[0] ?? null;
};

/**
 * Whether a nudge on screen still has its reason: its step isn't done, it
 * isn't retired (on another device), and this person still gets it. What isn't
 * known (the facts, the settings, the connection, unknown while it's read
 * again) doesn't end it.
 */
export const nudgeStillApplies = (nudge: OfferedNudge, input: EligibilityInput): boolean => {
  const { facts } = input;
  if (!facts || !input.settingsKnown) return true;
  const connected = facts.connected === true;
  return nudgesLeft({ ...input, facts: { ...facts, connected } }).includes(nudge);
};

/**
 * Whether to ask the server if this person has an assistant connected: only
 * when connect would be next if they hadn't. The answer doesn't change it.
 */
export const wantsConnected = ({
  facts,
  ...input
}: Omit<RotationInput, "facts"> & { facts: Omit<SetupNudgeFacts, "connected"> | null }): boolean =>
  nextInRotation({ ...input, facts: facts && { ...facts, connected: false } }) === "connect";

/**
 * The nudge due now, the next in this person's rotation (`SETUP_NUDGE_ORDER`
 * or `memberNudgeOrder`) that's neither done nor retired for this group, when
 * they may get one (`nextInRotation`) and no setup page is open. The session's first nudge
 * shows at once, and help, if offered, on leaving the setup pages, whoever's turn it is; otherwise one an hour, or a
 * retirement's follow-up. While the next is connect and its answer is being read, the slot waits for it: nothing shows.
 * With none left but an entry whose day hasn't come, it looks again as that day starts.
 */
export const nextSetupNudge = (input: SetupNudgeInput): SetupNudgePlan => {
  const { now } = input;
  if (input.onSetupPage) return NONE;
  if (input.leftSetup && nudgesLeft(input).includes("help")) return { nudge: "help" };
  const due = nextInRotation(input);
  if (!due) {
    const entryFrom = entryStartsAt(input);
    const waits = entryFrom !== null && entryFrom > now && nextInRotation({ ...input, now: entryFrom });
    return waits ? { nudge: null, checkAt: entryFrom } : NONE;
  }
  if (due === "connect" && input.facts?.connected === "reading") return NONE;
  if (!input.shownThisSession) return { nudge: due };
  const slots = [
    input.lastShownAt === null ? now : input.lastShownAt + SETUP_NUDGE_INTERVAL_MS,
    ...(input.followUpAt === null ? [] : [input.followUpAt]),
  ];
  const checkAt = Math.min(...slots);
  return checkAt <= now ? { nudge: due } : { nudge: null, checkAt };
};
