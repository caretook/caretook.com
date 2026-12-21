import type { RecipientProfile } from "~/lib/profiles/profile.sync";
import type { BasicsField } from "./basicsFormData";

import { labelWords, profile as profileWords, profilePages } from "@caretook/data/i18n";
import { codeStatus } from "@caretook/data/labels/profiles";
import { BLOOD_TYPES, CODE_STATUSES, RECIPIENT_LIMITS } from "@caretook/data/schema";
import { ChoiceGroup, Field, unfinishedDay } from "~/components/ui";
import { DayField } from "~/components/ui/date";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { bloodTypeLabel } from "~/lib/profiles/recipientDisplay";
import { SheetButtons } from "./SheetButtons";
import { useSheetForm } from "./useSheetForm";

/**
 * The Basics sheet's form: name, preferred name, birthday, code status, blood type,
 * language and pronouns. It posts every field to the sheet's action (online
 * only); a save closes the sheet, and an error shows on its field, which
 * takes focus.
 */
export function BasicsForm({
  profile,
  onDone,
  onCancel,
}: {
  profile: RecipientProfile;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { Form, busy, result, formRef, error } = useSheetForm<BasicsField>(onDone);
  const words = useWords();
  const t = useText(profilePages);
  const notSet = t("basicsForm.notSet");
  const codeStatusOptions = [
    { value: "", label: notSet },
    ...CODE_STATUSES.map((value) => ({ value, label: labelWords({ codeStatus }, value, words) })),
  ];

  return (
    <Form
      method="post"
      noValidate
      className="space-y-1"
      ref={formRef}
      onSubmit={(e) => {
        if (unfinishedDay(e.currentTarget)) e.preventDefault();
      }}
      data-basics-form=""
    >
      <TextInput
        label={t("basicsForm.name")}
        name="name"
        value={profile.name}
        error={error("name")}
        required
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
      <DayField
        label={t("basicsForm.birthday")}
        name="dateOfBirth"
        defaultValue={profile.dateOfBirth}
        error={error("dateOfBirth")}
      />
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
      <div className="grid grid-cols-2 gap-x-3">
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
      </div>

      <SheetButtons busy={busy} result={result} onCancel={onCancel} />
    </Form>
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
  required,
}: {
  label: string;
  name: BasicsField;
  value: string | null;
  error: string | undefined;
  max: number;
  help?: string;
  required?: boolean;
}) {
  return (
    <Field kind="input" label={label} help={help} error={error} required={required}>
      {(control) => (
        <input {...control} name={name} defaultValue={value ?? ""} maxLength={max + 20} autoComplete="off" />
      )}
    </Field>
  );
}
