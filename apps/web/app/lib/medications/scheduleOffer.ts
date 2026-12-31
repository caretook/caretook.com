// "This medication was just added from a bottle's or box's check": the page that shows it next opens its
// schedule's strip with it (the Medications list, the setup page). One at a time, a newer one replacing it; the
// first page that shows the medication takes it, and it is over after a minute, when the list's own "Set
// schedule" is what says it. In memory only, never storage, and no more than an id. Plain module state (no
// React), so the sheet that offers it can close. Pure apart from the clock; web:unit tests it.

import { onForget } from "~/lib/auth/onForget";

/** How long an offer stands: long enough for the check to close onto the page that takes it. */
export const SCHEDULE_OFFER_MS = 60_000;

type ScheduleOffer = { groupId: string; medicationId: string; at: number };

let current: ScheduleOffer | null = null;
const listeners = new Set<() => void>();
const set = (next: ScheduleOffer | null) => {
  if (current === next) return;
  current = next;
  listeners.forEach((listener) => listener());
};
onForget(() => set(null));

/** Offer the strip of a medication just added. */
export const offerSchedule = (offer: Pick<ScheduleOffer, "groupId" | "medicationId">, now = Date.now()) =>
  set({ ...offer, at: now });

/** Whether an offer stands for this group. */
export const hasScheduleOffer = (groupId: string, now = Date.now()) =>
  !!current && current.groupId === groupId && now - current.at < SCHEDULE_OFFER_MS;

/** The medication offered, taken, where it is one of `ids`; else null, and the offer stands until its time is up. */
export function takeScheduleOffer(groupId: string, ids: readonly string[], now = Date.now()): string | null {
  if (!current) return null;
  if (now - current.at >= SCHEDULE_OFFER_MS) {
    set(null);
    return null;
  }
  if (!hasScheduleOffer(groupId, now) || !ids.includes(current.medicationId)) return null;
  const { medicationId } = current;
  set(null);
  return medicationId;
}

export function subscribeScheduleOffer(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The offer as it stands, for `useSyncExternalStore`. */
export const scheduleOfferSnapshot = () => current;
