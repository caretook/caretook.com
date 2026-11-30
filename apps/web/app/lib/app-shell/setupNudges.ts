import type { GroupSetupFacts } from "./groupSetup";
import type { GroupSetup, SetupNudge } from "@caretook/data/schema";

import { groupHome } from "../core/urls";
import { groupSetupFinished, setsUpGroup, setupOpened } from "./groupSetup";

// The setup nudges' scheduler: which toast nudge, if any, is
// due now for the person who sets the group up, or when to look again.
// Pure: the group layout's `useSetupNudges` feeds it the device's facts, the
// account's setup record and this device's own timing (the last time it
// showed a nudge, in local storage; whether this browser session has shown
// one, in session storage), and shows what it returns.

/** At most one nudge an hour on a device, after the session's first. */
export const SETUP_NUDGE_INTERVAL_MS = 60 * 60_000;
/** After Don't ask again, the next nudge follows this soon. */
export const SETUP_NUDGE_FOLLOW_UP_MS = 30_000;
/** How long a nudge's toast stays (two buttons take longer to read than a done action's). */
export const SETUP_NUDGE_TIMEOUT = 15_000;

/**
 * What the nudges need to know about the group: the setup pages' facts,
 * whether anyone logged an entry, whether anyone else is in it, and whether
 * this person has an assistant connected to it (null: unknown).
 */
export type SetupNudgeFacts = GroupSetupFacts &
  Readonly<{ hasEntry: boolean; hasOtherMember: boolean; connected: boolean | null }>;

/**
 * The nudges in the order they're offered, each with when its work is done
 * (by anyone; connect by this person, and while that's unknown).
 */
export const SETUP_NUDGE_ORDER = [
  { id: "help", done: groupSetupFinished },
  { id: "entry", done: (facts) => facts.hasEntry },
  { id: "invite", done: (facts) => facts.hasOtherMember },
  { id: "connect", done: (facts) => facts.connected !== false },
] as const satisfies readonly { id: SetupNudge; done: (facts: SetupNudgeFacts) => boolean }[];

/** A nudge the scheduler offers (the stored record may list more). */
export type OfferedNudge = (typeof SETUP_NUDGE_ORDER)[number]["id"];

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
 * The next nudge whatever the time and the page, or null: only for the person
 * who sets the group up, with known settings, once the setup pages were
 * opened (or the old setup card dismissed).
 */
const nextInOrder = (input: EligibilityInput): OfferedNudge | null => {
  const { groupId, facts, settings } = input;
  if (!facts || !input.settingsKnown) return null;
  if (!setsUpGroup({ userId: input.userId, role: input.role, facts })) return null;
  if (!setupOpened(settings.groupSetup, groupId) && !settings.setupDismissed.includes(groupId)) return null;
  const retired = settings.groupSetup[groupId]?.retired ?? [];
  return SETUP_NUDGE_ORDER.find((n) => !retired.includes(n.id) && !n.done(facts))?.id ?? null;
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
 * The nudge due now, the first in `SETUP_NUDGE_ORDER` that's neither done
 * nor retired for this group. Only for the person who sets the group up,
 * with known settings, once the setup pages were opened (or the old setup
 * card dismissed), and never over a setup page. The session's first nudge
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
