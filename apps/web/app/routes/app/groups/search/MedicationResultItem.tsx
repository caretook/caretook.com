import type { NamedTag } from "./loadSearch";
import type { LocalMedication } from "~/lib/medications/medications.sync";
import type { SchedulePass } from "@caretook/data/schema";

import { MedicationCard } from "~/components/medications";
import { Badge, Highlight, STATUS_TONE } from "~/components/ui";
import type { ParsedSearch } from "@caretook/data/domain";
import { highlightRanges, notesSnippet } from "@caretook/data/domain";
import { labelWords } from "@caretook/data/i18n";
import { medicationStatus } from "@caretook/data/labels/medications";
import { medicationCardText, medicationSummaryLine, medicationTitle } from "@caretook/data/schema";
import { keepUnits } from "~/lib/core/keepUnits";
import { useWords } from "~/lib/i18n/useWords";
import { QuickTags } from "~/components/tags";
import { ROW_CHIPS } from "~/lib/tags/tagPicker";
import { NotesSnippet } from "./resultParts";

/**
 * A medication as a result, as its `MedicationCard`: name and strength
 * (matches marked), dose and schedule; a stopped one is muted and marked
 * with how. A match only in its notes shows a line from them. It opens the
 * medication's page (`onOpen`: its read-only sheet, the easy roles).
 */
export function MedicationResultItem({
  medication,
  passes,
  notes,
  search,
  onOpen,
  tags,
}: {
  medication: LocalMedication;
  /** Its tags, live (`SearchResults`' one query per kind), the ones the text names first. */
  tags: readonly NamedTag[];
  /** Chips only, whoever's looking (the easy roles, as on the Planner). */
  /** The group's passes, deleted ones too: the schedule reads by pass name. */
  passes: readonly SchedulePass[];
  notes?: string;
  search: ParsedSearch;
  /** Opens its read-only sheet instead of its page (the easy roles). */
  onOpen?: () => void;
}) {
  const words = useWords();
  const stopped = medication.status !== "current";
  const title = medicationTitle(medication);
  const summary = medicationSummaryLine(medication, passes, words);
  const said = medicationCardText(medication, words);
  // By what the card shows: a match in a strength only its page shows still gets its line from the notes.
  const snippet = notesSnippet([said.name, said.within ?? "", summary], notes, search);
  /** Marked from the plain text (a typed space matches), drawn with units kept (the same length). */
  const marked = (text: string) => (
    <Highlight text={keepUnits(text)} ranges={highlightRanges(text, search)} />
  );
  return (
    <MedicationCard
      medication={medication}
      groupId={medication.groupId}
      stopped={stopped}
      mark={marked}
      open={onOpen}
      badge={
        stopped && (
          <Badge tone={STATUS_TONE.past} className="shrink-0" data-marker="">
            {labelWords({ medicationStatus }, medication.status, words)}
          </Badge>
        )
      }
      data-result="medication"
      data-result-id={medication.id}
      data-medication-id={medication.id}
      data-stopped={stopped ? "" : undefined}
    >
      <p className="text-muted text-sm" data-medication-summary>
        {marked(summary)}
      </p>
      <NotesSnippet snippet={snippet} />
      <QuickTags
        target="medication"
        recordId={medication.id}
        label={title}
        createdBy={medication.createdBy}
        max={ROW_CHIPS}
        tags={tags}
        readOnly
        className="mt-1"
      />
    </MedicationCard>
  );
}
