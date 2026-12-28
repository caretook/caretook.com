import type { ContactHere } from "../providers/scannedContacts";

import { isPlaceType } from "@caretook/data/schema";
import { contactHere } from "../providers/scannedContacts";

// What a paper's check suggests it is linked to: whom it is about, among the group's own contacts, and the visit it
// came from, among the group's events. Suggestions alone: nothing is linked before the person's tap. Pure.

/** How many days before the paper's own day a visit may be the paper's: papers are often printed after. */
const VISIT_DAYS = 7;

/** An event as a paper is matched to it: its day where it took place ("2026-12-21"), and the contacts linked to it. */
export type SuggestedEvent = { id: string; day: string; providerIds: readonly string[] };

/** The first person the paper names (`rows`, in its order) that the group has as a contact, or null. */
export const aboutFor = <Contact extends ContactHere>(
  rows: readonly { values: Partial<Record<"name" | "kind", string>> }[],
  contacts: readonly Contact[],
): Contact | null => {
  for (const { values } of rows) {
    const here = contactHere(values, contacts);
    if (here && !isPlaceType(here.type)) return contacts.find(({ id }) => id === here.id) ?? null;
  }
  return null;
};

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/**
 * The visit a paper of `day` belongs to. An event has no kind of its own, so one counts as a care visit by a contact
 * linked to it: a walking group has none, and is the person's to pick. It is one that day, else the nearest in the seven days before it. Of several as
 * near, one with the paper's own contact (`aboutId`) comes first, and so does one with them among the days before.
 * Null with no day read, or no visit so near.
 */
export const visitFor = <Event extends SuggestedEvent>(
  day: string | null,
  aboutId: string | null,
  events: readonly Event[],
): Event | null => {
  if (!day) return null;
  const near = events
    .filter(({ providerIds }) => providerIds.length > 0)
    .map((event) => ({
      event,
      away: daysBetween(event.day, day),
      theirs: !!aboutId && event.providerIds.includes(aboutId),
    }))
    .filter(({ away }) => away >= 0 && away <= VISIT_DAYS)
    .sort(
      (a, b) =>
        Number(b.away === 0) - Number(a.away === 0) || Number(b.theirs) - Number(a.theirs) || a.away - b.away,
    );
  return near[0]?.event ?? null;
};
