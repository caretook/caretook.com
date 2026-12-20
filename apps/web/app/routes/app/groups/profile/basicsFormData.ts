import type { CareRecipientProfileInput } from "@caretook/data/schema";
import type { ActionResult } from "~/lib/core/api";

import { profilePages } from "@caretook/data/i18n";
import { careRecipientProfileZSchema, RECIPIENT_LIMITS } from "@caretook/data/schema";
import { textOf } from "~/lib/i18n/text";
import { formString } from "../../../../lib/core/form";
import { ROUTINE_FIELD_IDS, type RoutineFieldId } from "../../../../lib/profiles/recipientDisplay";

// The forms of the sheets that save the recipient's own row (`profile/basics`,
// `profile/note`, `profile/routine`): what each posts, turned into a valid
// change for `careGroup.updateRecipient`, or an error on each field that's
// wrong. Each sheet names its group of fields, and only that group's are ever
// read, checked or sent. Pure, so web:unit tests it. The server checks the
// same shared schema and stays the authority.

/** Each sheet's fields, in the order it shows them. */
export const BASICS_GROUPS = {
  basics: ["name", "preferredName", "dateOfBirth", "codeStatus", "bloodType", "primaryLanguage", "pronouns"],
  note: ["notes"],
  routine: ROUTINE_FIELD_IDS,
} as const;
export type BasicsGroup = keyof typeof BASICS_GROUPS;
export type BasicsField = (typeof BASICS_GROUPS)[BasicsGroup][number];

/** What a sheet posted: its own fields. */
export type BasicsValues = Partial<Record<BasicsField, string>>;
export type BasicsChange = Pick<CareRecipientProfileInput, BasicsField>;

type Failure = Extract<ActionResult, { ok: false }>;
export type ParsedBasics = { ok: true; data: BasicsChange } | Failure;

const LIMITS: Partial<Record<BasicsField, number>> = RECIPIENT_LIMITS;

/** What each field's error says (the schema's own messages aren't written for people). */
const fieldMessage = (field: BasicsField, value: string) => {
  const t = textOf(profilePages);
  if (field === "name" && !value.trim()) return t("errors.enterName");
  if (field === "dateOfBirth") return t("errors.validDate");
  if (field === "codeStatus" || field === "bloodType") return t("errors.chooseOption");
  return t("errors.tooLong", { max: LIMITS[field] ?? 120 });
};

/** Empty text (after trimming) is "none": it clears the field. */
const orNull = (value: string) => value.trim() || null;

/**
 * A submitted sheet's fields as a change: an empty one clears it; an empty
 * name, a date that isn't one, an unknown code status or blood type, or text
 * over its limit is an error on that field.
 */
export const parseBasics = (values: BasicsValues, group: BasicsGroup): ParsedBasics => {
  const fields: readonly BasicsField[] = BASICS_GROUPS[group];
  const value = (field: BasicsField) => values[field] ?? "";
  const parsed = careRecipientProfileZSchema.safeParse(
    Object.fromEntries(
      fields.map((field) => [field, field === "name" ? value(field) : orNull(value(field))]),
    ),
  );
  if (!parsed.success) {
    const wrong = new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? "")));
    return {
      ok: false,
      error: textOf(profilePages)("errors.check"),
      issues: fields
        .filter((field) => wrong.has(field))
        .map((path) => ({ path, message: fieldMessage(path, value(path)) })),
    };
  }
  const data = parsed.data;
  return { ok: true, data: Object.fromEntries(fields.map((field) => [field, data[field] ?? null])) };
};

/** A group's values from a posted form: a missing field is empty. */
export const basicsValues = (form: FormData, group: BasicsGroup): BasicsValues =>
  Object.fromEntries(BASICS_GROUPS[group].map((field) => [field, formString(form, field)]));

/** The hidden field holding a field's value as the form opened with it. */
export const openedField = (field: string) => `opened.${field}`;

/**
 * The daily routine as the form opened with it, from its hidden fields, or
 * undefined when the form sent none.
 */
export const routineOpened = (form: FormData): Partial<Record<RoutineFieldId, string | null>> | undefined =>
  ROUTINE_FIELD_IDS.some((field) => form.has(openedField(field)))
    ? Object.fromEntries(
        ROUTINE_FIELD_IDS.map((field) => [field, orNull(formString(form, openedField(field)))]),
      )
    : undefined;

/** Text as compared: line breaks as `\n`, trimmed, none as empty. */
const comparable = (value: string | null | undefined) => (value ?? "").replace(/\r\n?/g, "\n").trim();

/**
 * The change without the routine fields that match what the form opened
 * with, so a save sends only the routine the writer changed and leaves the
 * rest as the server has it, even when another member changed it meanwhile.
 */
export const changedRoutineOnly = (
  change: BasicsChange,
  opened: Partial<Record<RoutineFieldId, string | null>> | undefined,
): BasicsChange =>
  Object.fromEntries(
    Object.entries(change).filter(
      ([field, value]) =>
        !opened || !(field in opened) || comparable(value) !== comparable(opened[field as RoutineFieldId]),
    ),
  );
