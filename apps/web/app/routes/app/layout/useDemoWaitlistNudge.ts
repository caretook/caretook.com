import type { Language } from "@caretook/data/language";

import { frame } from "@caretook/data/i18n";
import { useCallback, useEffect, useRef } from "react";
import { dismissToast, toast } from "~/components/ui";
import { SETUP_NUDGE_TIMEOUT } from "~/lib/app-shell/setupNudges";
import { readItem, writeItem } from "~/lib/auth/storedItem";
import { textOf } from "~/lib/i18n/text";
import { joinedInApp, tickedAtStart } from "~/lib/marketing/demoWaitlistRecord";
import { DEMO_WAITLIST_TEXT } from "./demoWaitlistText";

// The demo's one Join the waitlist nudge, for a visitor who sticks around: a
// toast once they have used the app for `NUDGE_AFTER_MS`, added up on this
// device per account, across pages, reloads and visits. Its own timing, not the
// setup nudges' rotation (`useSetupNudges`): that counts from a showing, by the
// group, and this counts use, anywhere in /app.

/** How much use of the app brings the nudge. */
export const NUDGE_AFTER_MS = 10 * 60_000;
/** With no tap, key or scroll for this long, the count pauses until the next. */
export const IDLE_AFTER_MS = 60_000;
const TICK_MS = 1_000;

/** What counts as use. Not `scroll`: a page's own scrolling fires it too. */
const USE_EVENTS = ["pointerdown", "keydown", "input", "wheel", "touchmove"] as const;

/** The account's record: the ms of use so far, then `DONE` once the nudge has been answered or has timed out. */
const recordKey = (userId: string) => `caretook:demo-waitlist-nudge:${userId}`;
const DONE = "done";

/** Where the nudge waits: another toast is up (the Jot nudge, an Undo), a sheet or dialog is open, or a setup or welcome page. */
const LAYER = 'dialog[open], [role="dialog"]';
const mustWait = () =>
  !!document.querySelector(`[data-toast], ${LAYER}`) || /\/(setup|welcome)(\/|$)/.test(location.pathname);

/**
 * Call `onUse` about once a second while the app is in use, with the ms of use
 * since the last call: the page visible, and something pressed, typed or
 * scrolled within `IDLE_AFTER_MS`. Returns the cleanup.
 */
function watchUse(onUse: (ms: number) => void) {
  let timer: number | undefined;
  let lastUse = 0;
  let countedTo = 0;
  const stop = () => {
    window.clearInterval(timer);
    timer = undefined;
  };
  const count = () => {
    const now = Date.now();
    // Only up to the pause: the timer may run late (a busy page, a device asleep).
    const until = Math.min(now, lastUse + IDLE_AFTER_MS);
    const ms = Math.max(0, until - countedTo);
    countedTo = now;
    if (until < now) stop();
    onUse(ms);
  };
  const used = () => {
    if (document.visibilityState === "hidden") return;
    const now = Date.now();
    // The timer can be late to see the pause: what came before this press is counted first.
    if (timer !== undefined && now - lastUse > IDLE_AFTER_MS) count();
    lastUse = now;
    if (timer !== undefined) return;
    countedTo = now;
    timer = window.setInterval(count, TICK_MS);
  };
  const hidden = () => {
    if (document.visibilityState !== "hidden" || timer === undefined) return;
    count();
    stop();
  };
  const listening = { capture: true, passive: true };
  for (const type of USE_EVENTS) window.addEventListener(type, used, listening);
  document.addEventListener("visibilitychange", hidden);
  return () => {
    stop();
    for (const type of USE_EVENTS) window.removeEventListener(type, used, listening);
    document.removeEventListener("visibilitychange", hidden);
  };
}

/**
 * Run the nudge for this account. It shows once: used, dismissed, refused
 * (Don't ask again) or timed out, it's gone for good on this device, and it
 * never shows to someone who joined. A sheet or dialog opened while it's up
 * only sends it back to wait. `onJoin` (stable) opens the waitlist dialog. Returns `end`,
 * for the dialog opened another way: a nudge on screen has then done its work.
 */
export function useDemoWaitlistNudge({
  userId,
  joined,
  language,
  onJoin,
}: {
  userId: string;
  joined: boolean;
  language: Language;
  onJoin: () => void;
}) {
  const endShown = useRef<(() => void) | null>(null);
  useEffect(() => {
    const key = recordKey(userId);
    // Read each time: another tab may have ended it since.
    const over = () => readItem(key) === DONE || joinedInApp(userId) || tickedAtStart();
    if (joined || over()) return;
    /** This page's own total, for when storage keeps nothing. */
    let total = 0;
    let shown: string | null = null;

    const takeDown = () => {
      const id = shown;
      // First, so its `onClose` doesn't count as the visitor's answer.
      shown = null;
      if (id !== null) dismissToast(id);
    };
    const end = () => {
      stopWatching();
      writeItem(key, DONE);
      takeDown();
    };
    const show = () => {
      const words = DEMO_WAITLIST_TEXT[language];
      const id = toast({
        message: words.nudge,
        timeout: SETUP_NUDGE_TIMEOUT,
        nudge: true,
        data: { "data-demo-waitlist-nudge": "" },
        onClose: () => {
          if (shown === id) end();
        },
        action: {
          label: words.join,
          onAction: () => {
            end();
            onJoin();
          },
        },
        secondAction: { label: textOf(frame)("nudge.never"), onAction: end },
      });
      shown = id;
    };

    const stopWatching = watchUse((ms) => {
      if (over()) {
        stopWatching();
        return takeDown();
      }
      if (shown !== null) {
        if (document.querySelector(LAYER)) takeDown();
        return;
      }
      if (total < NUDGE_AFTER_MS) {
        total = Math.max(total, Number(readItem(key)) || 0) + ms;
        writeItem(key, String(total));
      }
      if (total >= NUDGE_AFTER_MS && document.visibilityState !== "hidden" && !mustWait()) show();
    });
    endShown.current = () => {
      if (shown !== null) end();
    };
    return () => {
      endShown.current = null;
      stopWatching();
      takeDown();
    };
  }, [userId, joined, language, onJoin]);
  return useCallback(() => endShown.current?.(), []);
}
