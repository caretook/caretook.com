import type { RecipientProfile } from "~/lib/profiles/profile.sync";

import { profilePages } from "@caretook/data/i18n";
import { RECIPIENT_LIMITS } from "@caretook/data/schema";
import { Field } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { SheetButtons } from "./SheetButtons";
import { useSheetForm } from "./useSheetForm";

/** The Note for helpers sheet's form: the note alone, saved online; empty clears it. */
export function NoteForm({
  profile,
  onDone,
  onCancel,
}: {
  profile: RecipientProfile;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useText(profilePages);
  const { Form, busy, result, formRef, error } = useSheetForm<"notes">(onDone);
  return (
    <Form method="post" noValidate className="space-y-1" ref={formRef} data-note-form="">
      {/* The sheet's title already says it. */}
      <Field
        kind="textarea"
        label={t("sections.note")}
        labelHidden
        help={t("basicsForm.noteHelp")}
        error={error("notes")}
      >
        {(control) => (
          <textarea
            {...control}
            name="notes"
            rows={6}
            defaultValue={profile.notes ?? ""}
            maxLength={RECIPIENT_LIMITS.notes + 20}
          />
        )}
      </Field>
      <SheetButtons busy={busy} result={result} onCancel={onCancel} />
    </Form>
  );
}
