import type { Words } from "@caretook/data/i18n";
import type { GoogleCalendarStatus } from "@caretook/data/schema";

import { connections } from "@caretook/data/i18n";
import { formatDayFirst } from "~/lib/core/format";
import { activeWords } from "~/lib/i18n/useWords";

// The Google Calendar card's pure parts:
// whether the card is there, what it shows, and its wording. The server
// decides; Connect leaves for Google through the web-only
// `/api/google/connect`, so the native app has no card.

/** Google connects through web-only routes: no card on the native target. */
export const showsGoogleCard = (target: string | undefined) => target !== "native";

/**
 * Where Connect (and Reconnect) goes: a plain link, a full page load (it ends
 * at Google). It names the user the card was shown to: the route refuses it
 * once someone else is signed in.
 */
export const googleConnectHref = (groupId: string, userId: string) =>
  `/api/google/connect?groupId=${encodeURIComponent(groupId)}&forUser=${encodeURIComponent(userId)}`;

export type GoogleOutcome = { tone: "success" | "error" | "info"; text: string };

const OUTCOMES = {
  connected: "success",
  expired: "error",
  denied: "error",
  unavailable: "info",
  otherAccount: "error",
  failed: "error",
} as const;

/** What the callback came back with (`?google=`), said once on the page; none for a code it doesn't know. */
export const googleOutcome = (code: string, words: Words = activeWords()): GoogleOutcome | undefined => {
  if (!Object.hasOwn(OUTCOMES, code)) return undefined;
  const known = code as keyof typeof OUTCOMES;
  const t = words.of(connections);
  return {
    tone: OUTCOMES[known],
    text: known === "unavailable" ? t("calendar.google.unavailable") : t(`calendar.google.outcome.${known}`),
  };
};

export type GoogleCardView =
  | { kind: "offline" }
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "unavailable" }
  | { kind: "connect" }
  | {
      kind: "connected";
      calendarName: string;
      lastSynced: string | null;
      error: string | null;
      /** A refused token: Connect again, which keeps the calendar. */
      reconnect: boolean;
    };

/** "19 Nov, 9:05" in the viewer's zone. */
export const syncedText = (iso: string, timeZone?: string, words: Words = activeWords()) =>
  formatDayFirst(iso, "moment", timeZone, words.language);

/** The words for a sync error code; the card's "couldn't load" line for one this build doesn't know. */
const googleErrorText = (code: string, words: Words) => {
  const t = words.of(connections);
  if (code === "revoked") return t("calendar.google.error.revoked");
  if (code === "calendarGone") return t("calendar.google.error.calendarGone");
  return t("calendar.google.loadFailed");
};

/** What the card shows, from the connection and how its status load went. */
export const googleCardView = ({
  online,
  status,
  failed,
  timeZone,
  words = activeWords(),
}: {
  online: boolean;
  status: GoogleCalendarStatus | null;
  failed: boolean;
  timeZone?: string;
  words?: Words;
}): GoogleCardView => {
  if (!online) return { kind: "offline" };
  if (failed) return { kind: "failed" };
  if (!status) return { kind: "loading" };
  if (!status.connected) return status.configured ? { kind: "connect" } : { kind: "unavailable" };
  return {
    kind: "connected",
    calendarName: status.calendarName,
    lastSynced: status.lastPushedAt ? syncedText(status.lastPushedAt, timeZone, words) : null,
    error: status.error ? googleErrorText(status.error, words) : null,
    reconnect: status.error === "revoked" && status.configured,
  };
};
