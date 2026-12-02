import type { ActionResult } from "~/lib/core/api";
import type { RecipientProfile } from "~/lib/profiles/profile.sync";
import type { BasicsField } from "./basicsFormData";

import { useEffect, useRef, useState } from "react";
import { Link, useFetcher } from "react-router";
import { profile as profileWords } from "@caretook/data/i18n";
import { BLOOD_TYPES, CODE_STATUSES, RECIPIENT_LIMITS } from "@caretook/data/schema";
import { ChoiceGroup, Field, LINK } from "~/components/ui";
import { careGroupUrls } from "~/lib/care-groups/urls";
import { useWords } from "~/lib/i18n/useWords";
import {
  bloodTypeLabel,
  CODE_STATUS_LABELS,
  ROUTINE_FIELD_IDS,
  routineFields,
} from "~/lib/profiles/recipientDisplay";
import { groupSettingsAccess, timeZoneLabel } from "../settings/groupSettings";
import { openedField } from "./basicsFormData";
import { SheetButtons } from "./SheetButtons";

const NOT_SET = "Not set";

const CODE_STATUS_OPTIONS = [
  { value: "", label: NOT_SET },
  ...CODE_STATUSES.map((value) => ({ value, label: CODE_STATUS_LABELS[value] })),
];

/**
 * The Basics sheet's form: name, preferred name, birthday, code status, blood
 * type, language, pronouns, the note for helpers and the daily routine. It posts every field to
 * the sheet's action (online only), with the routine as it opened, so only edited routine fields are saved; a save closes the sheet, and an error
 * shows on its field, which takes focus.
 */
export function BasicsForm({
  profile,
  role,
  onDone,
  onCancel,
}: {
  profile: RecipientProfile;
  role: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
  const formRef = useRef<HTMLFormElement>(null);
  const words = useWords();
  // The routine as the fields opened with it, kept as the copy changes underneath, so a save sends only what was edited.
  const [opened] = useState(() => ROUTINE_FIELD_IDS.map((id) => [id, profile[id] ?? ""] as const));

  useEffect(() => {
    if (!result) return;
    if (result.ok) onDone();
    else formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [result, onDone]);

  const error = (field: BasicsField) =>
    result && !result.ok ? result.issues.find((issue) => issue.path === field)?.message : undefined;

  return (
    <fetcher.Form method="post" noValidate className="space-y-1" ref={formRef} data-basics-form="">
      <TextInput
        label="Name"
        name="name"
        value={profile.name}
        error={error("name")}
        max={RECIPIENT_LIMITS.name}
      />
      <TextInput
        label="Preferred name"
        name="preferredName"
        value={profile.preferredName}
        error={error("preferredName")}
        max={RECIPIENT_LIMITS.preferredName}
        help="What everyone calls them. Shown in place of the name."
      />
      <Field kind="input" label="Birthday" error={error("dateOfBirth")}>
        {(control) => (
          <input {...control} name="dateOfBirth" type="date" defaultValue={profile.dateOfBirth ?? ""} />
        )}
      </Field>
      <ChoiceGroup
        label="Code status"
        name="codeStatus"
        options={CODE_STATUS_OPTIONS}
        defaultValue={profile.codeStatus ?? ""}
        error={error("codeStatus")}
      />
      <Field kind="select" label="Blood type" error={error("bloodType")}>
        {(control) => (
          <select {...control} name="bloodType" defaultValue={profile.bloodType ?? ""}>
            <option value="">{NOT_SET}</option>
            {BLOOD_TYPES.map((type) => (
              <option key={type} value={type}>
                {bloodTypeLabel(type)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <TextInput
        label="Primary language"
        name="primaryLanguage"
        value={profile.primaryLanguage}
        error={error("primaryLanguage")}
        max={RECIPIENT_LIMITS.primaryLanguage}
      />
      <TextInput
        label="Pronouns"
        name="pronouns"
        value={profile.pronouns}
        error={error("pronouns")}
        max={RECIPIENT_LIMITS.pronouns}
      />
      <Field
        kind="textarea"
        label="Note for helpers"
        help="What anyone helping should know, such as “hard of hearing on the left; uses a walker”."
        error={error("notes")}
      >
        {(control) => (
          <textarea
            {...control}
            name="notes"
            rows={4}
            defaultValue={profile.notes ?? ""}
            maxLength={RECIPIENT_LIMITS.notes + 20}
          />
        )}
      </Field>

      <fieldset className="pt-2" data-routine-fields="">
        <legend className="font-medium">{words.of(profileWords)("routine.title")}</legend>
        {routineFields(words).map(({ id, label }) => (
          <Field key={id} kind="textarea" label={label} error={error(id)}>
            {(control) => (
              <textarea
                {...control}
                name={id}
                rows={2}
                defaultValue={profile[id] ?? ""}
                maxLength={RECIPIENT_LIMITS[id] + 20}
              />
            )}
          </Field>
        ))}
        {opened.map(([id, value]) => (
          <input key={id} type="hidden" name={openedField(id)} value={value} />
        ))}
      </fieldset>

      <TimeZoneLine groupId={profile.groupId} groupRole={role} timeZone={profile.timeZone} />

      <SheetButtons busy={busy} result={result} onCancel={onCancel} />
    </fetcher.Form>
  );
}

/**
 * A text input with its own error. Uncontrolled: what's typed stays through a
 * refused save. `maxLength` is a little over the limit, so a pasted long text
 * gets the field's message rather than being cut short silently.
 */
function TextInput({
  label,
  name,
  value,
  error,
  max,
  help,
}: {
  label: string;
  name: BasicsField;
  value: string | null;
  error: string | undefined;
  max: number;
  help?: string;
}) {
  return (
    <Field kind="input" label={label} help={help} error={error}>
      {(control) => (
        <input {...control} name={name} defaultValue={value ?? ""} maxLength={max + 20} autoComplete="off" />
      )}
    </Field>
  );
}

/**
 * Where the time zone is: it lives in group settings, not on this sheet. Those
 * who can edit it get a link there; others see the zone alone.
 */
export function TimeZoneLine({
  groupId,
  groupRole,
  timeZone,
}: {
  groupId: string;
  groupRole: string | null;
  timeZone: string | null;
}) {
  const canChange = groupSettingsAccess(groupId, groupRole).editRecipient;
  if (!timeZone && !canChange) return null;
  return (
    <p className="text-muted text-sm" data-time-zone-line="">
      Time zone: {timeZone ? timeZoneLabel(timeZone) : "Not set"}
      {canChange && (
        <>
          {" · "}
          <Link to={careGroupUrls.groupSettings(groupId, "details")} className={LINK}>
            Change in group settings
          </Link>
        </>
      )}
    </p>
  );
}
