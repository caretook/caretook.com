import type { ReminderLead } from "@caretook/data/schema";
import type { ApiOutputs } from "../core/rpc";

import { ORPCError } from "@orpc/client";
import { DETAILS_CONSENT_VERSION, hasDetailsConsent, shareLevel } from "@caretook/data/schema";
import { useSyncExternalStore } from "react";
import { redirect } from "react-router";
import { load } from "../core/api";
import { signInUrl } from "../core/redirect";
import { rpc } from "../core/rpc";
import { isNetworkError } from "~/lib/sync/networkError";

// A member's own calendar settings for one group: the
// Calendar & reminders page's reminders and details consent. They live on
// the server only (`calendars.settings.*`), so the last copy is cached per
// user and group on the device, and a change made offline is kept as
// *pending* until the server has it, as `saveSettings` does for the
// account's settings: `saveCalendarSettings` tries at once, and
// `loadCalendarSettings` (the page's loader, which reruns when the
// connection is back) sends what's left before reading the server's copy.
// Sign-out forgets both (`forgetCalendarSettings`); when the server ended the
// session, what's pending is put back for its owner (lib/auth/keptChanges.ts).
// What outlives a forgetting leaves that alone: a change the server did take
// may then be sent again (the last write wins).

export type CalendarSettings = ApiOutputs["calendars"]["settings"]["get"];

/** What a member changes: the parts `calendars.settings.update` takes. */
export type CalendarChange = {
  remindersOn?: boolean;
  reminderLeads?: ReminderLead[];
  doseDueOn?: boolean;
  doseUnmarkedOn?: boolean;
  detailsConsent?: boolean;
  /** The wording's version this device showed when the member turned details on. */
  detailsConsentVersion?: string;
};

/** The change for the Details switch: agreeing names the wording on screen, turning off needs none. */
export const detailsConsentChange = (on: boolean): CalendarChange =>
  on ? { detailsConsent: true, detailsConsentVersion: DETAILS_CONSENT_VERSION } : { detailsConsent: false };

const PREFIX = "caretook:calendar:";
const PENDING_PREFIX = "caretook:calendar-pending:";
const keyOf = (userId: string, groupId: string) => `${userId}:${groupId}`;

const readJson = <T>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

const writeJson = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable: nothing is kept offline.
  }
};

/** A change on top of settings, as the server will make it (consent's time comes from the server). */
export const withChange = (settings: CalendarSettings, change: CalendarChange): CalendarSettings => {
  const next = { ...settings };
  if (change.remindersOn !== undefined) next.remindersOn = change.remindersOn;
  if (change.reminderLeads !== undefined) next.reminderLeads = change.reminderLeads;
  if (change.doseDueOn !== undefined) next.doseDueOn = change.doseDueOn;
  if (change.doseUnmarkedOn !== undefined) next.doseUnmarkedOn = change.doseUnmarkedOn;
  const consentChanges =
    change.detailsConsent !== undefined &&
    (change.detailsConsent !== settings.detailsConsent || settings.detailsConsentStale);
  if (consentChanges) {
    next.detailsConsent = change.detailsConsent ?? false;
    next.detailsConsentAt = null;
    next.detailsConsentVersion = null;
    next.detailsConsentStale = false;
  }
  next.shareLevel = shareLevel({
    memberConsent: next.detailsConsent,
    groupAllowsDetails: next.groupAllowsDetails,
  });
  return next;
};

/** What's left of `pending` once `sent` has reached the server (fields changed again since stay). */
export const leftAfterSending = (pending: CalendarChange, sent: CalendarChange): CalendarChange | null => {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const left: CalendarChange = { ...pending };
  if (same(left.remindersOn, sent.remindersOn)) delete left.remindersOn;
  if (same(left.reminderLeads, sent.reminderLeads)) delete left.reminderLeads;
  if (same(left.doseDueOn, sent.doseDueOn)) delete left.doseDueOn;
  if (same(left.doseUnmarkedOn, sent.doseUnmarkedOn)) delete left.doseUnmarkedOn;
  // The consent and its version are one answer: they go together.
  if (
    sent.detailsConsent !== undefined &&
    same(left.detailsConsent, sent.detailsConsent) &&
    same(left.detailsConsentVersion, sent.detailsConsentVersion)
  ) {
    delete left.detailsConsent;
    delete left.detailsConsentVersion;
  }
  return Object.keys(left).length ? left : null;
};

/** `change` without its consent, or null when nothing else is in it. */
const withoutConsent = (change: CalendarChange): CalendarChange | null => {
  const { detailsConsent: _consent, detailsConsentVersion: _version, ...rest } = change;
  return Object.keys(rest).length ? rest : null;
};

/**
 * A pending "on" counts only for the wording this app shows now. One saved for
 * an older wording, or before versions were sent, loses its consent (the
 * member agrees again); the rest of the change stands.
 */
export const withoutOutdatedConsent = (change: CalendarChange): CalendarChange | null =>
  change.detailsConsent && change.detailsConsentVersion !== DETAILS_CONSENT_VERSION
    ? withoutConsent(change)
    : change;

/** A later change on top of what's pending; turning off drops the version of an earlier "on". */
const mergedChange = (pending: CalendarChange | null, change: CalendarChange): CalendarChange => {
  const merged = { ...pending, ...change };
  if (merged.detailsConsent === false) delete merged.detailsConsentVersion;
  return merged;
};

/**
 * A copy cached before the wording changed still says "on": it reads as the
 * server now would, so the card is the same offline.
 */
export const withCurrentConsent = (cached: CalendarSettings): CalendarSettings => {
  const { detailsConsent, detailsConsentAt: consentAt, detailsConsentVersion: consentVersion } = cached;
  if (!detailsConsent || !consentVersion || hasDetailsConsent({ consentAt, consentVersion })) return cached;
  return { ...cached, detailsConsent: false, detailsConsentStale: true, shareLevel: "generic" };
};

type DoseSwitches = "doseDueOn" | "doseUnmarkedOn";
/** A cached copy: one from before the dose switches has neither. */
type CachedSettings = Omit<CalendarSettings, DoseSwitches> & Partial<Pick<CalendarSettings, DoseSwitches>>;

const readCache = (key: string) => {
  const cached = readJson<CachedSettings>(PREFIX + key);
  return cached && withCurrentConsent({ doseDueOn: false, doseUnmarkedOn: false, ...cached });
};
const readPending = (key: string) => {
  const stored = readJson<CalendarChange>(PENDING_PREFIX + key);
  if (!stored) return null;
  const kept = withoutOutdatedConsent(stored);
  if (kept !== stored) writeJson(PENDING_PREFIX + key, kept);
  return kept;
};

const clearPending = (key: string, sent: CalendarChange) => {
  const pending = readPending(key);
  if (pending) writeJson(PENDING_PREFIX + key, leftAfterSending(pending, sent));
};

/** The settings this device knows now: the cached copy with pending changes on top, or null. */
export const knownCalendarSettings = (userId: string, groupId: string): CalendarSettings | null => {
  const key = keyOf(userId, groupId);
  const cached = readCache(key);
  if (!cached) return null;
  const pending = readPending(key);
  return pending ? withChange(cached, pending) : cached;
};

/** What each user and group's settings were when last published, and who's listening. */
const published = new Map<string, { json: string; settings: CalendarSettings | null }>();
const listeners = new Set<() => void>();

const publish = (userId: string, groupId: string) => {
  const key = keyOf(userId, groupId);
  const settings = knownCalendarSettings(userId, groupId);
  const json = JSON.stringify(settings);
  const last = published.get(key);
  if (last?.json === json) return last.settings;
  published.set(key, { json, settings });
  for (const listener of listeners) listener();
  return settings;
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The settings, live: `initial` (the loader's) until a save or load on this device publishes newer ones. */
export const useCalendarSettings = (
  userId: string,
  groupId: string,
  initial: CalendarSettings | null,
): CalendarSettings | null =>
  useSyncExternalStore(
    subscribe,
    () => {
      const known = published.get(keyOf(userId, groupId));
      return known ? known.settings : initial;
    },
    () => initial,
  );

/** A lost session: keep what's pending for after the next sign-in. */
const isSignedOut = (e: unknown) => e instanceof ORPCError && e.code === "UNAUTHORIZED";
/** The server has a newer wording than the one this device showed. */
export const isConsentOutdated = (e: unknown) =>
  e instanceof ORPCError &&
  (e.data as { code?: string } | undefined)?.code === "calendarSettingService:consentOutdated";

const cache = (userId: string, groupId: string, settings: CalendarSettings) => {
  writeJson(PREFIX + keyOf(userId, groupId), settings);
  return publish(userId, groupId);
};

/** How many times `forgetCalendarSettings` has run: what outlives one neither sends, stores nor reads anything more. */
let forgotten = 0;

/**
 * Change some settings: marked pending at once (and shown, when there's a
 * cached copy), then sent. Resolves `"saved"` when the server has them, or
 * `"pending"` offline or when the session is lost (the page's next online,
 * signed-in load sends them). A refused change (details the owners
 * forbid, say) is dropped and rejects with the API's error.
 */
export const saveCalendarSettings = async (
  userId: string,
  groupId: string,
  change: CalendarChange,
): Promise<"saved" | "pending"> => {
  const since = forgotten;
  const key = keyOf(userId, groupId);
  writeJson(PENDING_PREFIX + key, mergedChange(readPending(key), change));
  publish(userId, groupId);
  try {
    const saved = await rpc.calendars.settings.update(
      { groupId, ...change },
      { context: { forUser: userId } },
    );
    if (since === forgotten) {
      clearPending(key, change);
      cache(userId, groupId, saved);
    }
    return "saved";
  } catch (e) {
    if (isNetworkError(e) || isSignedOut(e)) return "pending";
    if (since === forgotten) {
      clearPending(key, change);
      publish(userId, groupId);
    }
    throw e;
  }
};

/**
 * Send what's pending. A consent to a wording the server has moved past is
 * dropped, and the rest of the change is still sent. Forgotten meanwhile, it
 * changes nothing more.
 */
const sendPending = async (userId: string, groupId: string, pending: CalendarChange): Promise<void> => {
  const key = keyOf(userId, groupId);
  const since = forgotten;
  try {
    await rpc.calendars.settings.update({ groupId, ...pending }, { context: { forUser: userId } });
    if (since === forgotten) clearPending(key, pending);
  } catch (e) {
    if (since !== forgotten && e instanceof ORPCError && !isSignedOut(e)) return;
    if (!isConsentOutdated(e)) throw e;
    clearPending(key, {
      detailsConsent: pending.detailsConsent,
      detailsConsentVersion: pending.detailsConsentVersion,
    });
    const rest = withoutConsent(pending);
    if (rest) await sendPending(userId, groupId, rest);
  }
};

export type LoadedCalendarSettings = { online: boolean; settings: CalendarSettings | null };

/**
 * The page's settings: what's pending is sent first, then the server's copy
 * is read and cached. Without a connection, the device's copy (cached with
 * pending on top), or null when it has none. A lost session goes to sign-in,
 * and a group the member isn't in is a 404 (`load`). Forgotten
 * meanwhile, it answers with nothing.
 */
export const loadCalendarSettings = async (
  request: Request,
  userId: string,
  groupId: string,
): Promise<LoadedCalendarSettings> => {
  const key = keyOf(userId, groupId);
  const since = forgotten;
  const offline = () => ({
    online: false,
    settings: since === forgotten ? publish(userId, groupId) : null,
  });
  const pending = readPending(key);
  if (pending) {
    try {
      await sendPending(userId, groupId, pending);
    } catch (e) {
      if (isNetworkError(e)) return offline();
      if (isSignedOut(e)) throw redirect(signInUrl(request));
      if (!(e instanceof ORPCError)) throw e;
      // Refused (details forbidden since, say): drop it and use the server's copy.
      clearPending(key, pending);
    }
    if (since !== forgotten) return offline();
  }
  try {
    const settings = await load(
      request,
      rpc.calendars.settings.get({ groupId }, { context: { forUser: userId } }),
    );
    if (since !== forgotten) return offline();
    return { online: true, settings: cache(userId, groupId, settings) };
  } catch (e) {
    if (isNetworkError(e)) return offline();
    throw e;
  }
};

/** Forget every cached copy and pending change on this device (sign-out). */
export const forgetCalendarSettings = () => {
  forgotten++;
  published.clear();
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(PREFIX) || key.startsWith(PENDING_PREFIX)) localStorage.removeItem(key);
  } catch {
    // Nothing cached.
  }
};
