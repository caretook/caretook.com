// Links in tool answers to what a write made, on our own origin. The paths
// are the app's (apps/web `appUrls`: `entry`, `editSheet`, `passSheet`,
// `todo`, `profile`, `provider`, `medication`, `periods`, `period`), which this package can't
// import; links.test.ts keeps them equal.

import { canHaveNoteDocument } from "@caretook/data";

const groupPath = (groupId: string) => `/app/groups/${encodeURIComponent(groupId)}`;

/** Where a member checks an entry: the page of one with a note document, or an event; else its edit sheet. */
export const entryPath = (groupId: string, entry: { id: string; kind: string }) =>
  canHaveNoteDocument(entry.kind) || entry.kind === "event"
    ? `${groupPath(groupId)}/entries/${encodeURIComponent(entry.id)}`
    : `${groupPath(groupId)}/timeline/${encodeURIComponent(entry.id)}/edit`;

/** One round of a pass's doses (Given all), as the pass sheet shows it. */
export const passLogPath = (groupId: string, passLogId: string) =>
  `${groupPath(groupId)}/timeline/pass/${encodeURIComponent(passLogId)}/edit`;

/** The group's timeline. */
export const timelinePath = (groupId: string) => `${groupPath(groupId)}/timeline`;

/** A todo's page. */
export const todoPath = (groupId: string, todoId: string) =>
  `${groupPath(groupId)}/todos/${encodeURIComponent(todoId)}`;

/** The care recipient's profile page (where a condition's conditions card is). */
export const profilePath = (groupId: string) => `${groupPath(groupId)}/profile`;

/** The recipient's emergency sheet (the profile's emergency order and outside contacts). */
export const emergencySheetPath = (groupId: string) => `${profilePath(groupId)}/emergency`;

/** The group's provider directory. */
export const providersPath = (groupId: string) => `${groupPath(groupId)}/providers`;

/** A provider's page. */
export const providerPath = (groupId: string, providerId: string) =>
  `${groupPath(groupId)}/providers/${encodeURIComponent(providerId)}`;

/** A medication's page. */
export const medicationPath = (groupId: string, medicationId: string) =>
  `${groupPath(groupId)}/medications/${encodeURIComponent(medicationId)}`;

/** The group's Med times page. */
export const medTimesPath = (groupId: string) => `${groupPath(groupId)}/medications/passes`;

/** The group's care periods page. */
export const periodsPath = (groupId: string) => `${groupPath(groupId)}/periods`;

/** A care period's page. */
export const periodPath = (groupId: string, periodId: string) =>
  `${groupPath(groupId)}/periods/${encodeURIComponent(periodId)}`;

/** `path` on `origin` (a bare path when there's none). */
export const linkTo = (origin: string | undefined, path: string) => `${origin ?? ""}${path}`;
