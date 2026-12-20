import type { RecipientProfile } from "~/lib/profiles/profile.sync";
import type { RoutineFieldId } from "~/lib/profiles/recipientDisplay";

import { RECIPIENT_LIMITS } from "@caretook/data/schema";
import { useState } from "react";
import { Field } from "~/components/ui";
import { useWords } from "~/lib/i18n/useWords";
import { ROUTINE_FIELD_IDS, routineFields } from "~/lib/profiles/recipientDisplay";
import { openedField } from "./basicsFormData";
import { SheetButtons } from "./SheetButtons";
import { useSheetForm } from "./useSheetForm";

/**
 * The Daily routine sheet's form: meals, mobility, sleep, likes and dislikes.
 * It posts them with the routine as it opened, so a save sends only what was
 * edited, and what another member changed meanwhile stays.
 */
export function RoutineForm({
  profile,
  onDone,
  onCancel,
}: {
  profile: RecipientProfile;
  onDone: () => void;
  onCancel: () => void;
}) {
  const words = useWords();
  const { Form, busy, result, formRef, error } = useSheetForm<RoutineFieldId>(onDone);
  // Kept as the device's copy changes underneath.
  const [opened] = useState(() => ROUTINE_FIELD_IDS.map((id) => [id, profile[id] ?? ""] as const));
  return (
    <Form method="post" noValidate className="space-y-1" ref={formRef} data-routine-form="">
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
      <SheetButtons busy={busy} result={result} onCancel={onCancel} />
    </Form>
  );
}
