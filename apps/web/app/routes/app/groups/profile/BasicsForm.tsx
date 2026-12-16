import type { ActionResult } from "~/lib/core/api";
import type { RecipientProfile } from "~/lib/profiles/profile.sync";
import type { BasicsField } from "./basicsFormData";

import { useEffect, useRef, useState } from "react";
import { Link, useFetcher } from "react-router";
import { labelWords, profile as profileWords, profilePages } from "@caretook/data/i18n";
import { codeStatus } from "@caretook/data/labels/profiles";
import { BLOOD_TYPES, CODE_STATUSES, RECIPIENT_LIMITS } from "@caretook/data/schema";
import { ChoiceGroup, Field, LINK } from "~/components/ui";
import { careGroupUrls } from "~/lib/care-groups/urls";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { bloodTypeLabel, ROUTINE_FIELD_IDS, routineFields } from "~/lib/profiles/recipientDisplay";
import { groupSettingsAccess, timeZoneLabel } from "../settings/groupSettings";
import { openedField } from "./basicsFormData";
import { SheetButtons } from "./SheetButtons";

/**
 * The Basics sheet's form: name, preferred name, birthday, place ("City, State") above
 * where the time zone is set, code status, blood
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
  const t = useText(profilePages);
  const notSet = t("basicsForm.notSet");
  const codeStatusOptions = [
    { value: "", label: notSet },
    ...CODE_STATUSES.map((value) => ({ value, label: labelWords({ codeStatus }, value, words) })),
  ];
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
        label={t("basicsForm.name")}
        name="name"
        value={profile.name}
        error={error("name")}
        max={RECIPIENT_LIMITS.name}
      />
      <TextInput
        label={t("basicsForm.preferredName")}
        name="preferredName"
        value={profile.preferredName}
        error={error("preferredName")}
        max={RECIPIENT_LIMITS.preferredName}
        help={t("basicsForm.preferredNameHelp")}
      />
      <Field kind="input" label={t("basicsForm.birthday")} error={error("dateOfBirth")}>
        {(control) => (
          <input {...control} name="dateOfBirth" type="date" defaultValue={profile.dateOfBirth ?? ""} />
        )}
      </Field>
      <TextInput
        label={t("basicsForm.place")}
        name="place"
        value={profile.place}
        error={error("place")}
        max={RECIPIENT_LIMITS.place}
        help={t("basicsForm.placeHelp")}
      />
      <TimeZoneLine groupId={profile.groupId} groupRole={role} timeZone={profile.timeZone} />
      <ChoiceGroup
        label={words.of(profileWords)("basics.codeStatus")}
        name="codeStatus"
        options={codeStatusOptions}
        defaultValue={profile.codeStatus ?? ""}
        error={error("codeStatus")}
      />
      <Field kind="select" label={words.of(profileWords)("basics.bloodType")} error={error("bloodType")}>
        {(control) => (
          <select {...control} name="bloodType" defaultValue={profile.bloodType ?? ""}>
            <option value="">{notSet}</option>
            {BLOOD_TYPES.map((type) => (
              <option key={type} value={type}>
                {bloodTypeLabel(type)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <TextInput
        label={words.of(profileWords)("basics.primaryLanguage")}
        name="primaryLanguage"
        value={profile.primaryLanguage}
        error={error("primaryLanguage")}
        max={RECIPIENT_LIMITS.primaryLanguage}
      />
      <TextInput
        label={words.of(profileWords)("basics.pronouns")}
        name="pronouns"
        value={profile.pronouns}
        error={error("pronouns")}
        max={RECIPIENT_LIMITS.pronouns}
      />
      <Field
        kind="textarea"
        label={t("basicsForm.note")}
        help={t("basicsForm.noteHelp")}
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
  const t = useText(profilePages);
  const canChange = groupSettingsAccess(groupId, groupRole).editRecipient;
  if (!timeZone && !canChange) return null;
  return (
    <p className="text-muted text-sm" data-time-zone-line="">
      {t("basicsForm.timeZone", { zone: timeZone ? timeZoneLabel(timeZone) : t("basicsForm.notSet") })}
      {canChange && (
        <>
          {" · "}
          <Link to={careGroupUrls.groupSettings(groupId, "details")} className={LINK}>
            {t("basicsForm.changeZone")}
          </Link>
        </>
      )}
    </p>
  );
}
