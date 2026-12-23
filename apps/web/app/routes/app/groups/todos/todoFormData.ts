import type { RepeatChoice } from "~/lib/appointments/repeatChoice";
import type { TodoInput } from "~/lib/todos/todos.sync";

import { choiceOfRule, choiceRule } from "../../../../lib/appointments/repeatChoice";
import { formString } from "../../../../lib/core/form";
import { parseRule, ruleText } from "@caretook/data/domain";

// The todo sheet's form (pure; web:unit tests it): its field names, and the
// posted form as a write's input. Empty fields mean none.

export const FIELD = {
  title: "title",
  assigneeId: "assigneeId",
  assigneeName: "assigneeName",
  contactId: "contactId",
  /** A name to save as a new person, with the todo assigned to them. */
  newPerson: "newPerson",
  dueOn: "dueOn",
  dueTime: "dueTime",
  providerId: "providerId",
  medicationId: "medicationId",
  repeatRule: "repeatRule",
  /**
   * The notes and events the todo links, repeated hidden
   * fields; the form sends one empty one with the list, so the field
   * present means "these and no others".
   */
  entryIds: "entryIds",
  /** An edited todo's notes and events this sheet linked (B-990), repeated; none sent, none. */
  addEntryIds: "addEntryIds",
  /** An edited todo's notes and events this sheet unlinked (B-990), repeated. */
  removeEntryIds: "removeEntryIds",
} as const;

/** The fields the form shows issues on; anything else is the form's general message. */
export const isFieldIssue = (path: string) => (Object.values(FIELD) as string[]).includes(path);

const value = (form: FormData, name: string) => formString(form, name).trim() || null;

/** The posted ids in the repeated field `name`, once each, empty ones left out. */
const idsOf = (form: FormData, name: string) => [
  ...new Set(form.getAll(name).flatMap((v) => (typeof v === "string" && v.trim() ? [v.trim()] : []))),
];

/**
 * The form as a create or update. A time without a day is kept, so the
 * schema can say so. The assignee (all its fields, so one replaces another)
 * only when the form sent it: a new todo's always does, an edit's when it was
 * changed there. `entryIds` (a new todo's) only when the form sent the
 * list; `addEntryIds` and `removeEntryIds` (an edit's own changes) only
 * when there are some.
 */
export const todoFromForm = (form: FormData): TodoInput => ({
  title: formString(form, FIELD.title),
  // No such field: not changed, so an edit leaves the assignee alone.
  ...(form.has(FIELD.assigneeId) || form.has(FIELD.assigneeName) || form.has(FIELD.contactId)
    ? {
        assigneeId: value(form, FIELD.assigneeId),
        assigneeName: value(form, FIELD.assigneeName),
        contactId: value(form, FIELD.contactId),
      }
    : {}),
  dueOn: value(form, FIELD.dueOn),
  dueTime: value(form, FIELD.dueTime),
  providerId: value(form, FIELD.providerId),
  medicationId: value(form, FIELD.medicationId),
  repeatRule: value(form, FIELD.repeatRule),
  // No field at all: none given, so an edit leaves the links alone.
  ...(form.has(FIELD.entryIds) ? { entryIds: idsOf(form, FIELD.entryIds) } : {}),
  ...(idsOf(form, FIELD.addEntryIds).length ? { addEntryIds: idsOf(form, FIELD.addEntryIds) } : {}),
  ...(idsOf(form, FIELD.removeEntryIds).length ? { removeEntryIds: idsOf(form, FIELD.removeEntryIds) } : {}),
});

/** The name to save as a new person with the todo, or null. */
export const newPersonFromForm = (form: FormData) => value(form, FIELD.newPerson);

// --- The repeat --------------------------------------------------------------

/** The form's repeat: the sheet's choice, the rule it made and the due day it was made for. None: null. */
export type TodoRepeatDraft = { choice: RepeatChoice; rule: string; day: string } | null;

/** An edited todo's repeat as the form starts: its stored rule, as is. */
export const initialRepeat = (
  todo: { repeatRule: string | null; dueOn: string | null } | undefined,
): TodoRepeatDraft =>
  todo?.repeatRule && todo.dueOn
    ? { choice: choiceOfRule(todo.repeatRule, todo.dueOn), rule: todo.repeatRule, day: todo.dueOn }
    : null;

/**
 * A new todo's repeat from a prefill (quick entry's Edit): the
 * rule on its due day, or none without a day or for a rule that doesn't
 * parse (the form then opens with no repeat).
 */
export const prefillRepeat = (
  rule: string | null | undefined,
  day: string | null | undefined,
): TodoRepeatDraft =>
  rule && day && parseRule(rule).ok ? initialRepeat({ repeatRule: rule, dueOn: day }) : null;

/**
 * The repeat after the due day changes: none without a day (Repeat needs
 * one), as it was on the same day, else the choice's rule for the new day
 * (a monthly date or weekday follows the day).
 */
export const repeatOnDay = (draft: TodoRepeatDraft, day: string): TodoRepeatDraft => {
  if (!draft || !day) return null;
  if (draft.day === day) return draft;
  const rule = choiceRule(draft.choice, day);
  return rule ? { choice: draft.choice, rule: ruleText(rule), day } : null;
};
