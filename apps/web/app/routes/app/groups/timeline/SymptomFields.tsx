import type { ReactNode } from "react";
import type { SymptomDetails } from "@caretook/data/schema";

import { useId, useRef, useState } from "react";
import { timelineForms } from "@caretook/data/i18n";
import { TIMELINE_LIMITS } from "@caretook/data/schema";
import { Button, ChoiceGroup, Field } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useSymptomTypes } from "~/lib/timeline/symptomTypes.sync";

/**
 * A symptom's own fields: what it is (required), `when`, and how bad, 0 to 10. The
 * name suggests the group's catalog as you type (a native `datalist`, from
 * the local copy), its active names only (an archived one still saves by
 * its exact name); any other name can still be typed.
 */
export function SymptomFields({
  stored,
  nameError,
  resetKey,
  when,
}: {
  stored?: SymptomDetails;
  nameError?: string;
  /** Changes after each save that adds: the rating starts over (the form's own reset empties the name). */
  resetKey: number;
  /** The form's When field. */
  when: ReactNode;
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
      {when}
      <Severity key={resetKey} stored={stored?.severity} />
    </div>
  );
}

const RATINGS = Array.from({ length: TIMELINE_LIMITS.severityMax + 1 }, (_, n) => ({
  value: String(n),
  label: String(n),
}));

/**
 * How bad it is: tappable numbers (colored by `severity-scale`, app.css), from
 * the `stored` rating or none. None chosen posts nothing, which saves as not
 * rated. Clearing puts focus on the first number, as its button goes away.
 */
function Severity({ stored }: { stored?: number | null }) {
  const t = useText(timelineForms);
  const [rating, setRating] = useState(stored == null ? null : String(stored));
  const scale = useRef<HTMLDivElement>(null);
  const clear = () => {
    setRating(null);
    scale.current?.querySelector<HTMLInputElement>("input")?.focus();
  };
  return (
    <div ref={scale} className="severity-scale">
      <ChoiceGroup
        name="severity"
        label={t("fields.severity")}
        help={t("fields.severityHelp")}
        layout="scale"
        options={RATINGS}
        value={rating}
        onChange={setRating}
        trailing={
          rating === null ? (
            <span className="text-muted text-xs leading-tight">{t("fields.notRated")}</span>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="px-1"
              aria-label={t("fields.clearRating")}
              onClick={clear}
            >
              {t("fields.clear")}
            </Button>
          )
        }
      />
    </div>
  );
}
