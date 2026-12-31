// The shared Undo of an edit: after a record's save, "Saved: <name>" with an
// Undo that writes back only the fields the save changed, at the values they
// had before it, through the kind's own save (`write`), so its checks,
// permissions and history apply. Last write wins: a field changed by someone
// since is overwritten, one the save didn't change is left alone. Saves to the
// same record join one action while its toast is up; its Undo puts back the
// values before the first. A save that changed nothing records nothing.

import type { RecentAction, UndoResult } from "./recentActions";

import { frame } from "@caretook/data/i18n";
import { USER_KEY } from "../auth/keptMark";
import { readItem } from "../auth/storedItem";
import { feltSave } from "../core/savedTap";
import { textOf } from "../i18n/text";
import { recentActionsClears, recordAction } from "./recentActions";

type Fields = Record<string, unknown>;

/** What an edit's action keeps: the changed fields at their values before the first save. */
export type EditUndoData = { prior: Fields };

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T/;

/**
 * A value as a save stores it, for comparing: blank text and null alike, a
 * time by its instant (a Date or an ISO string), arrays and objects by value
 * (an object's keys in any order).
 */
const normalized = (value: unknown): unknown => {
  if (value === undefined || value === null || value === "") return null;
  if (value instanceof Date) return { time: value.getTime() };
  if (typeof value === "string" && ISO_DATE_TIME.test(value)) {
    const time = Date.parse(value);
    return Number.isNaN(time) ? value : { time };
  }
  if (Array.isArray(value)) return value.map(normalized);
  if (typeof value === "object")
    return Object.fromEntries(
      Object.entries(value as Fields)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, normalized(v)]),
    );
  return value;
};

/** Whether two field values are the same once stored. */
export const sameValue = (a: unknown, b: unknown) =>
  JSON.stringify(normalized(a)) === JSON.stringify(normalized(b));

/** The fields `after` sets (undefined is unset) that differ from `before`, at their values in `before`. */
export const changedPrior = (before: Fields, after: Fields): Fields =>
  Object.fromEntries(
    Object.entries(after)
      .filter(([key, value]) => value !== undefined && !sameValue(before[key], value))
      .map(([key]) => [key, before[key] ?? null]),
  );

/** The signed-in user this device has cached (session.ts's, read lightly), or null. */
const deviceUserId = (): string | null => {
  try {
    const id = (JSON.parse(readItem(USER_KEY) ?? "null") as { id?: unknown } | null)?.id;
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
};

/**
 * For an online save made as `forUser`, taken before its call: whether, once
 * it answers, its Undo may still be recorded. False when someone else holds
 * the device by then, or the recent actions were cleared since (a sign-out,
 * or the local copy opened for another user: `forgetUserData`), so an
 * account switch while the call was out never shows the last account's
 * "Saved: <name>".
 */
export const editUndoGuard = (forUser: string) => {
  const clears = recentActionsClears();
  return () => recentActionsClears() === clears && deviceUserId() === forUser;
};

export type RecordEditInput<P extends Fields> = {
  groupId: string;
  /** The record's name as saved, for "Saved: <name>". */
  name: string;
  /** The record's table and id: saves to it join one action. */
  key: string;
  /** The record as it was loaded, before the save: the fields `after` names, as stored. */
  before: Fields;
  /** The values the save wrote (its patch). */
  after: P;
  /** The kind's own save, given the changed fields at their prior values. */
  write: (prior: Partial<P>) => Promise<{ ok: boolean }>;
  /** The screen shows the Undo itself (a line in Jot): no toast, and this save joins no other's action. */
  quiet?: boolean;
  /** What the save left undone, said after it. */
  note?: string;
};

/**
 * Record an edit just saved on this device: "Saved: <name>", whose Undo
 * writes back the changed fields' prior values with `write`; felt in the
 * phone apps (`feltSave`) unless `quiet`. A failed write
 * (the record deleted since) fails the Undo with the store's error. Null,
 * and nothing recorded, when the save changed nothing.
 */
export function recordEdit<P extends Fields>({
  groupId,
  name,
  key,
  before,
  after,
  write,
  quiet,
  note,
}: RecordEditInput<P>): RecentAction<EditUndoData> | null {
  const prior = changedPrior(before, after);
  if (!Object.keys(prior).length) return null;
  if (!quiet) feltSave("edit");
  const label = [textOf(frame)("saved", { name }), note].filter(Boolean).join(" · ");
  const undoTo = (fields: Fields) => async (): Promise<UndoResult> => {
    const result = await write(fields as Partial<P>);
    return result.ok ? { ok: true } : { ok: false, error: textOf(frame)("undoFailed") };
  };
  return recordAction<EditUndoData>({
    groupId,
    label,
    data: { prior },
    undo: undoTo(prior),
    toastData: { "data-edit-undo": key },
    // A screen that shows this Undo itself has one action a save: no toast, and none joined to another's.
    ...(quiet && { quiet: true }),
    join: quiet
      ? undefined
      : {
          key: `edit:${key}`,
          // The earlier save's prior wins for a field both changed; the rest add up.
          merge: (previous) => {
            const merged = { ...prior, ...previous.data?.prior };
            return { label, data: { prior: merged }, undo: undoTo(merged) };
          },
        },
  });
}
