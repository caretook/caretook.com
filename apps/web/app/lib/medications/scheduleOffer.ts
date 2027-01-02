// "These medications were just added from a check" (a bottle's, a list's, a paper's): the page that shows one next
// opens their schedules' strips with them (the Medications list, the setup page, the paper's own page). One save's
// at a time, a newer one's replacing them; the first page that shows any takes them all, and it is over after a minute, when the list's own "Set
// schedule" is what says it. In memory only, never storage, and no more than their ids. Plain module state (no
// React), so the sheet that offers it can close. Pure apart from the clock; web:unit tests it.

import type { MedicationContentInput } from "@caretook/data/schema";
import type { LocalMedication } from "./medications.sync";

import { onForget } from "~/lib/auth/onForget";

/** How long an offer stands: long enough for the check to close onto the page that takes it. */
export const SCHEDULE_OFFER_MS = 60_000;

type ScheduleOffer = { groupId: string; medicationIds: readonly string[]; at: number };

let current: ScheduleOffer | null = null;
const listeners = new Set<() => void>();
const set = (next: ScheduleOffer | null) => {
  if (current === next) return;
  current = next;
  listeners.forEach((listener) => listener());
};
onForget(() => set(null));

/** Offer the strips of the medications one save just added; none of them, and the offer before stands. */
export const offerSchedules = (offer: Pick<ScheduleOffer, "groupId" | "medicationIds">, now = Date.now()) => {
  if (offer.medicationIds.length) set({ ...offer, at: now });
};

/** Of medications just added, those to offer it for: taken now, with no schedule said. */
export const unscheduled = (
  added: readonly { id: string; content: MedicationContentInput | undefined }[],
): string[] =>
  added.flatMap(({ id, content }) =>
    content && (content.status ?? "current") === "current" && content.schedule.type === "unknown" ? [id] : [],
  );

/**
 * A medication's schedule in its own row of a list (`RowSchedule`): `sets`, whether this member may set it there;
 * `unset`, whether it is still to set. The row's button and strip say that, so its summary line leaves it out.
 */
export function rowSchedule(medication: Pick<LocalMedication, "status" | "schedule">, canWrite: boolean) {
  const sets = canWrite && medication.status === "current";
  return { sets, unset: sets && medication.schedule.type === "unknown" };
}

/** Whether an offer stands for this group. */
export const hasScheduleOffer = (groupId: string, now = Date.now()) =>
  !!current && current.groupId === groupId && now - current.at < SCHEDULE_OFFER_MS;

/** The medications offered, taken, where one is among `ids`; else null, and the offer stands until its time is up. */
export function takeScheduleOffer(
  groupId: string,
  ids: readonly string[],
  now = Date.now(),
): readonly string[] | null {
  if (!current) return null;
  if (now - current.at >= SCHEDULE_OFFER_MS) {
    set(null);
    return null;
  }
  const { medicationIds } = current;
  if (!hasScheduleOffer(groupId, now) || !medicationIds.some((id) => ids.includes(id))) return null;
  set(null);
  return medicationIds;
}

export function subscribeScheduleOffer(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The offer as it stands, for `useSyncExternalStore`. */
export const scheduleOfferSnapshot = () => current;
