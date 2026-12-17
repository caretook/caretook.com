import type { GroupSetupStep } from "~/lib/app-shell/groupSetup";
import type { OfferedNudge, SetupNudgeFacts } from "~/lib/app-shell/setupNudges";

import { frame } from "@caretook/data/i18n";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { dismissToast, toast } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useSetupFacts } from "~/lib/app-shell/gettingStarted.sync";
import { useGroup } from "~/lib/app-shell/group";
import {
  firstUnfinishedStep,
  GROUP_SETUP_STEPS,
  groupSetupSteps,
  setsUpGroup,
} from "~/lib/app-shell/groupSetup";
import { useCachedSettings, useSettingsKnown } from "~/lib/app-shell/me";
import { inviteNudgeState, retireNudge } from "~/lib/app-shell/retireNudge";
import { useInSetupFlow } from "~/lib/app-shell/setupFlow";
import {
  nextSetupNudge,
  nudgeStillApplies,
  SETUP_NUDGE_FOLLOW_UP_MS,
  SETUP_NUDGE_TIMEOUT,
  wantsConnected,
} from "~/lib/app-shell/setupNudges";
import { openQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { textOf } from "~/lib/i18n/text";
import { onDemo } from "~/lib/marketing/noindex";
import { useConnected } from "./useConnected";

// The setup nudges for the group on screen: the group layout
// runs this once. It asks the pure scheduler (`lib/app-shell/setupNudges.ts`)
// on open, when the page becomes visible or focused, when the facts, the
// settings or the page change, and at the time it names; shows the nudge due
// as a toast with Open and Don't ask again; and stores Don't ask again for the
// group through the settings path (pending offline), the next nudge following
// `SETUP_NUDGE_FOLLOW_UP_MS` later. The device's own timing: the last time it
// showed a nudge (local storage) and whether this browser session has shown
// one (session storage). The nudge last shown is kept per group (local
// storage), for the rotation. A shown nudge goes with its group (the layout
// unmounts on a switch), when a setup page opens and once it no longer applies
// (its step done, or retired elsewhere), so its Open never points at the old
// group's setup or Jot, or at work already done. The help nudge names one
// setup step, the first unfinished as it shows; that one is its step. The entry nudge's Open opens
// Jot over the page it's on, in the press itself (a phone's keyboard comes up
// only then); every other Open goes to a page. Leaving the setup pages
// unfinished shows help at once, ahead of any other nudge or tip waiting, or
// on coming back to the group when they were left for a page outside it.

/** Where each nudge's Open goes (`entry`'s opens Jot instead); `step` is help's. */
const OPEN_URLS: Record<Exclude<OfferedNudge, "entry">, (groupId: string, step: GroupSetupStep) => string> = {
  help: (groupId, step) => appUrls.setup(groupId, step),
  invite: (groupId) => appUrls.inviteMember(groupId),
  connect: (groupId) => appUrls.groupSettings(groupId, "assistants"),
  contact: () => appUrls.settings("contact"),
};

/** What a nudge says; `step` is help's, `name` whose care it is. */
const messageOf = (
  nudge: OfferedNudge,
  {
    step,
    name,
    hasOtherMember,
  }: { step: GroupSetupStep; name: string } & Pick<SetupNudgeFacts, "hasOtherMember">,
) => {
  const t = textOf(frame);
  if (nudge === "help") return t(`nudge.help.${step}`, { name });
  if (nudge === "invite") return t("nudge.invite", { name });
  if (nudge === "contact") return t(hasOtherMember ? "nudge.contact" : "nudge.contactAlone");
  return t(`nudge.${nudge}`);
};

/** Under the settings cache's prefix, so signing out (`forgetSettings`) clears it. */
const lastShownKey = (userId: string) => `caretook:settings:${userId}:nudge-shown`;
/** The nudge last shown for the group, under the same prefix. */
const lastNudgeKey = (userId: string, groupId: string) => `caretook:settings:${userId}:nudge-last:${groupId}`;
const sessionKey = (userId: string) => `caretook:setup-nudge-session:${userId}`;

/**
 * This page's own copy of each user's last nudge (ms), set with storage. When
 * storage can't be written (private mode, a full quota), it still spaces the
 * nudges: the session's first counts as shown, and the next waits its slot.
 */
const shownHere = new Map<string, number>();

const readLastShown = (userId: string): number | null => {
  const here = shownHere.get(userId) ?? null;
  try {
    const value = Number(localStorage.getItem(lastShownKey(userId)));
    const stored = Number.isFinite(value) && value > 0 ? value : null;
    return stored === null ? here : Math.max(stored, here ?? 0);
  } catch {
    return here;
  }
};

const readSessionShown = (userId: string) => {
  if (shownHere.has(userId)) return true;
  try {
    return sessionStorage.getItem(sessionKey(userId)) === "1";
  } catch {
    return false;
  }
};

/** This page's own copy of a group's last nudge, only while storage refuses it. */
const lastNudgeHere = new Map<string, string>();

const readLastNudge = (userId: string, groupId: string): string | null => {
  const key = lastNudgeKey(userId, groupId);
  const here = lastNudgeHere.get(key) ?? null;
  try {
    return here ?? localStorage.getItem(key);
  } catch {
    return here;
  }
};

const keepLastNudge = (userId: string, groupId: string, nudge: OfferedNudge) => {
  const key = lastNudgeKey(userId, groupId);
  try {
    localStorage.setItem(key, nudge);
    lastNudgeHere.delete(key);
  } catch {
    lastNudgeHere.set(key, nudge);
  }
};

/** The groups (by user) whose setup pages were open, until the scheduler has looked since: outside the layout, which goes with its group. */
const leftSetupHere = new Set<string>();
const leftSetupKey = (userId: string, groupId: string) => `${userId}:${groupId}`;

/** Remember a nudge shown now: on this page first, then on this device and in this session. */
const markShown = (userId: string, now: number) => {
  shownHere.set(userId, now);
  try {
    localStorage.setItem(lastShownKey(userId), String(now));
    sessionStorage.setItem(sessionKey(userId), "1");
  } catch {
    // No storage: this page's copy spaces the nudges until it reloads.
  }
};

/** Forget this page's copies (tests, which start each one afresh). */
export const forgetShownNudges = () => {
  shownHere.clear();
  lastNudgeHere.clear();
  leftSetupHere.clear();
};

const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const lookNow = () => ({ at: Date.now() });

export function useSetupNudges() {
  const { id: groupId, userId, role, displayName } = useGroup();
  const live = useSetupFacts(groupId, userId);
  const settings = useCachedSettings(userId);
  const known = useSettingsKnown(userId);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Read by the show effect without being its dependency: a page change must not rerun the scheduler.
  const here = useRef(pathname);
  useEffect(() => {
    here.current = pathname;
  }, [pathname]);
  /** Each look at the scheduler, with when it was asked for. */
  const [wake, bump] = useReducer(lookNow, null, lookNow);
  const followUpAt = useRef<number | null>(null);
  /** The nudge this group showed, its step (help's) and its toast, while it may still be on screen. */
  const shownToast = useRef<{
    id: string;
    nudge: OfferedNudge;
    step: GroupSetupStep | null;
    pathname: string;
  } | null>(null);

  /** The connect nudge on screen (its toast's id): its answer is still read, so it goes once connected. */
  const [connectToast, setConnectToast] = useState<string | null>(null);

  // Read each render: another tab may have shown one since, and every wake renders.
  const lastNudge = readLastNudge(userId, groupId);
  const device = live && { ...live.setup, ...live.facts };
  const joinedAt = live?.joinedAt ?? null;
  const timeZone = deviceZone();
  const demo = onDemo();
  const connected = useConnected(
    groupId,
    connectToast !== null ||
      wantsConnected({
        groupId,
        userId,
        role,
        facts: device,
        joinedAt,
        settingsKnown: known,
        settings,
        lastNudge,
        now: wake.at,
        timeZone,
        demo,
      }),
  );
  const facts = useMemo(() => (live ? { ...live.setup, ...live.facts, connected } : null), [live, connected]);
  const setupPage = useInSetupFlow(groupId);

  useEffect(() => {
    document.addEventListener("visibilitychange", bump);
    window.addEventListener("focus", bump);
    return () => {
      document.removeEventListener("visibilitychange", bump);
      window.removeEventListener("focus", bump);
    };
  }, []);

  // Its group's pages gone (another group, or left the group): its nudge goes too.
  useEffect(
    () => () => {
      if (shownToast.current) dismissToast(shownToast.current.id);
      shownToast.current = null;
    },
    [groupId],
  );

  // A setup page open: the nudge pointing there no longer applies.
  useEffect(() => {
    if (!setupPage || !shownToast.current) return;
    dismissToast(shownToast.current.id);
    shownToast.current = null;
  }, [setupPage]);

  // Another page opened (or a sheet over it): the nudge goes, and the scheduler isn't told.
  useEffect(() => {
    const shown = shownToast.current;
    if (!shown || shown.pathname === pathname) return;
    dismissToast(shown.id);
    shownToast.current = null;
  }, [pathname]);

  // Its step done, or retired on another device: the nudge goes too.
  useEffect(() => {
    const shown = shownToast.current;
    if (!shown) return;
    const stepDone = !!facts && groupSetupSteps(facts).some(({ id, done }) => done && id === shown.step);
    const input = {
      groupId,
      userId,
      role,
      facts,
      joinedAt,
      settingsKnown: known,
      settings,
      now: Date.now(),
      timeZone,
      demo,
    };
    if (!stepDone && nudgeStillApplies(shown.nudge, input)) return;
    dismissToast(shown.id);
    shownToast.current = null;
  }, [groupId, userId, role, facts, joinedAt, known, settings, timeZone, demo]);

  useEffect(() => {
    const leftKey = leftSetupKey(userId, groupId);
    if (setupPage) leftSetupHere.add(leftKey);
    if (document.visibilityState === "hidden") return;
    const now = Date.now();
    const plan = nextSetupNudge({
      groupId,
      userId,
      role,
      facts,
      joinedAt,
      settingsKnown: known,
      settings,
      lastNudge,
      onSetupPage: setupPage,
      leftSetup: leftSetupHere.has(leftKey),
      now,
      timeZone,
      demo,
      lastShownAt: readLastShown(userId),
      shownThisSession: readSessionShown(userId),
      followUpAt: followUpAt.current,
    });
    if (!setupPage && facts && known) leftSetupHere.delete(leftKey);
    if (plan.nudge && facts) {
      const nudge = plan.nudge;
      markShown(userId, now);
      keepLastNudge(userId, groupId, nudge);
      followUpAt.current = null;
      const t = textOf(frame);
      const step = firstUnfinishedStep(facts) ?? GROUP_SETUP_STEPS[0];
      // The last one can still be up (held by hover, a newer toast or the device asleep): this one replaces it.
      if (shownToast.current) dismissToast(shownToast.current.id);
      const id = toast({
        message: messageOf(nudge, { step, name: displayName, hasOtherMember: facts.hasOtherMember }),
        timeout: SETUP_NUDGE_TIMEOUT,
        nudge: nudge === "help" ? "first" : true,
        data: { "data-setup-nudge": nudge },
        onClose: () => setConnectToast((up) => (up === id ? null : up)),
        action: {
          label: t("nudge.open"),
          onAction: () => {
            shownToast.current = null;
            if (nudge === "entry") return openQuickEntry();
            // A member's invite message is said once: the form, if it opens, retires it (the setter's ends with someone joining).
            const said = nudge === "invite" && !setsUpGroup({ userId, role, facts });
            void navigate(OPEN_URLS[nudge](groupId, step), { state: said ? inviteNudgeState(userId) : null });
          },
        },
        secondAction: {
          label: t("nudge.never"),
          onAction: () => {
            shownToast.current = null;
            followUpAt.current = Date.now() + SETUP_NUDGE_FOLLOW_UP_MS;
            retireNudge(userId, groupId, nudge);
            bump();
          },
        },
      });
      shownToast.current = { id, nudge, step: nudge === "help" ? step : null, pathname: here.current };
      if (nudge === "connect") setConnectToast(id);
      // Look again, to set the next slot's timer.
      bump();
      return;
    }
    if (plan.nudge || plan.checkAt === null) return;
    // A day at most: a longer wait (a device clock far behind) would overflow the timer and fire at once, over and over.
    const timer = setTimeout(bump, Math.min(Math.max(0, plan.checkAt - now), 24 * 60 * 60_000));
    return () => clearTimeout(timer);
  }, [
    groupId,
    userId,
    role,
    displayName,
    facts,
    joinedAt,
    known,
    settings,
    timeZone,
    demo,
    setupPage,
    lastNudge,
    navigate,
    wake,
  ]);
}
