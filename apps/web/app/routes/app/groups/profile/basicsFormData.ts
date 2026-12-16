import type { CareRecipientProfileInput } from "@caretook/data/schema";
import type { ActionResult } from "~/lib/core/api";

import { profilePages } from "@caretook/data/i18n";
import { careRecipientProfileZSchema, RECIPIENT_LIMITS } from "@caretook/data/schema";
import { textOf } from "~/lib/i18n/text";
import { formString } from "../../../../lib/core/form";
import { ROUTINE_FIELD_IDS, type RoutineFieldId } from "../../../../lib/profiles/recipientDisplay";

// The Basics sheet's form (`profile/basics`): what it posts, turned into a
// valid change for `careGroup.updateRecipient`, or an error on each field
// that's wrong. Pure, so web:unit tests it. The server checks the same
// shared schema and stays the authority.

/** The form's fields, in the order the sheet shows them. */
export const BASICS_FIELDS = [
  "name",
  "preferredName",
  "dateOfBirth",
  "place",
  "codeStatus",
  "bloodType",
  "primaryLanguage",
  "pronouns",
  "notes",
  ...ROUTINE_FIELD_IDS,
] as const;
export type BasicsField = (typeof BASICS_FIELDS)[number];
type CoreField = Exclude<BasicsField, RoutineFieldId>;

/** What the form posted: the daily routine's fields only when it sent them. */
export type BasicsValues = Record<CoreField, string> & Partial<Record<RoutineFieldId, string>>;
export type BasicsChange = Required<Pick<CareRecipientProfileInput, CoreField>> &
  Pick<CareRecipientProfileInput, RoutineFieldId>;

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

const isField = (value: string): value is BasicsField => (BASICS_FIELDS as readonly string[]).includes(value);
const isRoutine = (field: string) => (ROUTINE_FIELD_IDS as readonly string[]).includes(field);

/** Empty text (after trimming) is "none": it clears the field. */
const orNull = (value: string) => value.trim() || null;

/** The daily routine's fields that were sent, each empty one as null (cleared); one not sent stays as is. */
const routineSent = (values: BasicsValues): Partial<Record<RoutineFieldId, string | null>> =>
  Object.fromEntries(
    ROUTINE_FIELD_IDS.flatMap((field) => {
      const value = values[field];
      return value === undefined ? [] : [[field, orNull(value)]];
    }),
  );

/**
 * A submitted Basics form. Every field is sent: an empty preferred name,
 * birthday, place, basic, note or routine field clears it; an empty name, a date that isn't one,
 * an unknown code status or blood type, or text over its limit is an error
 * on that field.
 */
export const parseBasics = (values: BasicsValues): ParsedBasics => {
  const parsed = careRecipientProfileZSchema.safeParse({
    name: values.name,
    preferredName: orNull(values.preferredName),
    dateOfBirth: orNull(values.dateOfBirth),
    place: orNull(values.place),
    codeStatus: orNull(values.codeStatus),
    bloodType: orNull(values.bloodType),
    primaryLanguage: orNull(values.primaryLanguage),
    pronouns: orNull(values.pronouns),
    notes: orNull(values.notes),
    ...routineSent(values),
  });
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? "")))].filter(
      isField,
    );
    return {
      ok: false,
      error: textOf(profilePages)("errors.check"),
      issues: fields.map((path) => ({ path, message: fieldMessage(path, values[path] ?? "") })),
    };
  }
  const d = parsed.data;
  return {
    ok: true,
    data: {
      name: d.name ?? "",
      preferredName: d.preferredName ?? null,
      dateOfBirth: d.dateOfBirth ?? null,
      place: d.place ?? null,
      codeStatus: d.codeStatus ?? null,
      bloodType: d.bloodType ?? null,
      primaryLanguage: d.primaryLanguage ?? null,
      pronouns: d.pronouns ?? null,
      notes: d.notes ?? null,
      ...Object.fromEntries(
        ROUTINE_FIELD_IDS.flatMap((field) =>
          values[field] === undefined ? [] : [[field, d[field] ?? null]],
        ),
      ),
    },
  };
};

/**
 * The form's values from a posted form: a missing field is empty, but a
 * missing routine field is left out, so it isn't cleared.
 */
export const basicsValues = (form: FormData): BasicsValues => {
  return Object.fromEntries(
    BASICS_FIELDS.flatMap((field) =>
      form.has(field) || !isRoutine(field) ? [[field, formString(form, field)]] : [],
    ),
  ) as BasicsValues;
};

/** The hidden field holding a routine field's value as the form opened with it. */
export const openedField = (field: RoutineFieldId) => `opened.${field}`;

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
        !opened || !isRoutine(field) || comparable(value) !== comparable(opened[field as RoutineFieldId]),
    ),
  ) as BasicsChange;
