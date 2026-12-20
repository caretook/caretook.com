import type { ActionResult, FieldIssue } from "~/lib/core/api";
import type { LocalAllergy } from "~/lib/medications/allergies.sync";

import { common, labelWords, profilePages } from "@caretook/data/i18n";
import { allergySeverity } from "@caretook/data/labels/allergies";
import { ALLERGY_LIMITS, ALLERGY_SEVERITIES } from "@caretook/data/schema";
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { ChoiceGroup, Field, FormFooter, Message } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { RemoveRow } from "../RemoveRow";
import { reactionSuggestions, substanceSuggestions } from "~/lib/medications/allergySuggestions";
import { ALLERGY_FIELD } from "~/lib/medications/allergyActions";

const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

/**
 * Add an allergy, or edit one: what they're allergic to (required), what
 * it does and how bad it is. Both text fields suggest once you type (the
 * group's own first, then common ones; nothing on focus or for an empty
 * field); any other text is kept as typed. A save calls `onDone`; a refusal shows on its
 * field and takes focus there. Editing, Remove is under Save. The write is
 * local, so it works offline.
 */
export function AllergyForm({
  allergy,
  groupAllergies,
  onDone,
  onCancel,
  onRemove,
}: {
  /** Editing this allergy; omit to add one. */
  allergy?: LocalAllergy;
  /** The allergies on file, whose substances and reactions are suggested first. */
  groupAllergies: readonly LocalAllergy[];
  onDone: () => void;
  onCancel: () => void;
  /** Editing: Remove, under Save. */
  onRemove?: () => void;
}) {
  const t = useText(profilePages);
  const kit = useText(common);
  const words = useWords();
  const severityOptions = ALLERGY_SEVERITIES.map((value) => ({
    value,
    label:
      value === "unknown" ? t("allergies.severityUnknown") : labelWords({ allergySeverity }, value, words),
  }));
  const fetcher = useFetcher<ActionResult>();
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const formRef = useRef<HTMLFormElement>(null);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const issues = result && !result.ok ? result.issues : [];
  const busy = fetcher.state !== "idle";

  const handled = useRef<ActionResult | undefined>(undefined);
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    if (fetcher.data.ok) onDone();
    else formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [fetcher.state, fetcher.data, onDone]);

  const substanceError = issueFor(issues, "substance");
  const reactionError = issueFor(issues, "reaction");
  const general = result && !result.ok && !substanceError && !reactionError ? result.error : undefined;

  return (
    <fetcher.Form
      method="post"
      ref={formRef}
      className="space-y-1"
      noValidate
      onSubmit={submitOnce()}
      data-allergy-form={allergy ? "edit" : "add"}
    >
      <input type="hidden" name={ALLERGY_FIELD.intent} value={allergy ? "update" : "create"} />
      {allergy && <input type="hidden" name={ALLERGY_FIELD.allergyId} value={allergy.id} />}
      <SuggestField
        label={t("allergies.allergicTo")}
        name={ALLERGY_FIELD.substance}
        initial={allergy?.substance ?? ""}
        maxLength={ALLERGY_LIMITS.substance}
        placeholder={t("allergies.allergicToExample")}
        suggest={(typed) => substanceSuggestions(typed, groupAllergies)}
        error={substanceError}
        required
      />
      <SuggestField
        label={t("allergies.reaction")}
        name={ALLERGY_FIELD.reaction}
        initial={allergy?.reaction ?? ""}
        maxLength={ALLERGY_LIMITS.reaction}
        placeholder={t("allergies.reactionExample")}
        suggest={(typed) => reactionSuggestions(typed, groupAllergies)}
        error={reactionError}
      />
      <ChoiceGroup
        label={t("allergies.severity")}
        name={ALLERGY_FIELD.severity}
        options={severityOptions}
        defaultValue={allergy?.severity ?? "unknown"}
        className="pt-1"
      />
      {general && <Message tone="error">{general}</Message>}
      <FormFooter
        submitLabel={allergy ? kit("actions.save") : t("allergies.addAction")}
        busy={busy}
        cancel={{ label: kit("kit.cancel"), onCancel }}
      />
      {onRemove && <RemoveRow label={t("allergies.remove")} disabled={busy} onRemove={onRemove} />}
    </fetcher.Form>
  );
}

/** A free-text field with suggestions once you type; posts `name`. A pick fills it in. */
function SuggestField({
  label,
  name,
  initial,
  maxLength,
  placeholder,
  suggest,
  error,
  required,
}: {
  label: string;
  name: string;
  initial: string;
  maxLength: number;
  placeholder: string;
  suggest: (typed: string) => string[];
  error?: string;
  required?: boolean;
}) {
  const t = useText(profilePages);
  const [text, setText] = useState(initial);
  const options = suggest(text).map((id) => ({ id, label: id }));

  return (
    <Field label={label} error={error} kind="input" required={required}>
      {(control) => (
        <div data-allergy-field={name}>
          <ComboBox
            label={label}
            placeholder={placeholder}
            options={options}
            inputValue={text}
            onInputChange={setText}
            onSelect={setText}
            emptyText={t("allergies.noSuggestions")}
            opensOn="typing"
            control={{ ...control, name, maxLength }}
          />
        </div>
      )}
    </Field>
  );
}
