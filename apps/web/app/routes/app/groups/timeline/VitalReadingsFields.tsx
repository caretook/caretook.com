import type { UnitChoices, VitalReading, VitalType } from "@caretook/data/schema";
import type { FieldIssue } from "~/lib/core/api";

import { timelineForms } from "@caretook/data/i18n";
import { Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { readingsIssue } from "./formIssues";
import { VitalReadingRow } from "./VitalReadingRow";
import { VitalTypeMenu } from "./VitalTypeMenu";

/**
 * The readings of one vitals entry: a block per type, each removable while
 * more than one is left, then "Add another reading" ("Add a reading" while
 * there is none), which only appends. Values show and are typed in the user's
 * units; entryContentFromForm converts them back. `fixed` (easy mode's tile)
 * keeps to the types given: no removing or adding.
 */
export function VitalReadingsFields({
  types,
  onChange,
  initial = [],
  units,
  issues,
  fixed = false,
}: {
  types: VitalType[];
  onChange: (types: VitalType[]) => void;
  /** Stored readings when editing (canonical units). */
  initial?: VitalReading[];
  units: UnitChoices;
  issues: FieldIssue[];
  fixed?: boolean;
}) {
  const t = useText(timelineForms);
  const words = useWords();
  const listIssue = readingsIssue(issues, words);
  return (
    <div className="space-y-2">
      {types.map((type, index) => (
        <VitalReadingRow
          key={type}
          type={type}
          index={index}
          stored={initial.find((r) => r.type === type)}
          units={units}
          issues={issues}
          onRemove={types.length > 1 && !fixed ? () => onChange(types.filter((t) => t !== type)) : undefined}
        />
      ))}

      {listIssue && <Message tone="error">{listIssue}</Message>}

      {!fixed && (
        <VitalTypeMenu
          variant="secondary"
          size="md"
          exclude={types}
          onSelect={(t) => onChange([...types, t])}
        >
          {types.length ? t("vital.addReading") : t("titles.addReading")}
        </VitalTypeMenu>
      )}
    </div>
  );
}
