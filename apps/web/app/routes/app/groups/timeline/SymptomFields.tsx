import type { SymptomDetails } from "@caretook/data/schema";

import { useId, useState } from "react";
import { timelineForms } from "@caretook/data/i18n";
import { TIMELINE_LIMITS } from "@caretook/data/schema";
import { Button, ChoiceGroup, Field } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useSymptomTypes } from "~/lib/timeline/symptomTypes.sync";

/**
 * A symptom's own fields: what it is (required) and how bad, 0 to 10. The
 * name suggests the group's catalog as you type (a native `datalist`, from
 * the local copy), its active names only (an archived one still saves by
 * its exact name); any other name can still be typed.
 */
export function SymptomFields({
  stored,
  nameError,
  resetKey,
}: {
  resetKey: number;
  stored?: SymptomDetails;
  nameError?: string;
}) {
  const { id: groupId } = useGroup();
  const t = useText(timelineForms);
  const catalog = useSymptomTypes(groupId).filter((type) => !type.archived);
  const listId = useId();
  return (
    <div className="space-y-2">
      <Field label={t("fields.symptom")} kind="input" required error={nameError}>
        {(control) => (
          <input
            {...control}
            name="symptomName"
            maxLength={TIMELINE_LIMITS.symptomName}
            defaultValue={stored?.name ?? ""}
            placeholder={t("fields.symptomHint")}
            list={listId}
            autoComplete="off"
          />
        )}
      </Field>
      <datalist id={listId}>
        {catalog.map((type) => (
          <option key={type.id} value={type.name} />
        ))}
      </datalist>
      <Severity key={resetKey} value={stored?.severity} />
    </div>
  );
}

const ratings = Array.from({ length: TIMELINE_LIMITS.severityMax + 1 }, (_, i) => ({
  value: String(i),
  label: String(i),
}));

function Severity({ value }: { value?: number | null }) {
  const t = useText(timelineForms);
  const [rating, setRating] = useState(value == null ? null : String(value));
  return (
    <div className="space-y-1">
      <ChoiceGroup
        name="severity"
        label={t("fields.severity")}
        layout="grid"
        className="severity-scale [&_[role=radiogroup]]:grid-cols-6 max-[360px]:[&_[role=radiogroup]]:grid-cols-4 [&_label]:min-h-11 [&_label]:justify-center"
        options={ratings}
        value={rating}
        onChange={setRating}
      />
      <div className="flex flex-wrap items-center justify-between gap-1">
        <p className="text-muted text-xs">{t("fields.severityHelp")}</p>
        {rating === null ? (
          <span className="text-muted text-sm">{t("fields.notRated")}</span>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => setRating(null)}>
            {t("fields.clearRating")}
          </Button>
        )}
      </div>
    </div>
  );
}
