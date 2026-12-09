import type { TimelineEntryKind, VitalType } from "@caretook/data/schema";

import { labelWords, timelineForms } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { CHOICE_BUTTON } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { VitalTypeMenu } from "./VitalTypeMenu";

// The menu button's down arrow, a symbol.
const CARET = "▾";

/**
 * A new entry's kind: Symptom, or Vitals (a menu that also picks the first
 * reading). Notes and events are written in their own editor, not here.
 * Posts `kind`.
 */
export function EntryKindPicker({
  kind,
  onSymptom,
  onVital,
}: {
  kind: TimelineEntryKind;
  onSymptom: () => void;
  onVital: (type: VitalType) => void;
}) {
  const t = useText(timelineForms);
  const words = useWords();
  return (
    <fieldset className="fieldset">
      <legend className="fieldset-legend">{t("kind.legend")}</legend>
      <div className="join">
        <input
          type="radio"
          name="kind"
          value="symptom"
          aria-label={labelWords({ entryKind }, "symptom", words)}
          checked={kind === "symptom"}
          onChange={onSymptom}
          className={CHOICE_BUTTON}
        />
        <VitalTypeMenu
          variant={kind === "vital" ? "primary" : "secondary"}
          size="sm"
          className="join-item"
          onSelect={onVital}
        >
          {labelWords({ entryKind }, "vital", words)} <span aria-hidden="true">{CARET}</span>
        </VitalTypeMenu>
      </div>
      {kind === "vital" && <input type="hidden" name="kind" value="vital" />}
    </fieldset>
  );
}
