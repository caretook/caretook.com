import type { MedicationEntry } from "~/lib/medications/medications.sync";
import type { EntryRow, MemberRow } from "~/lib/timeline/timeline.sync";

import { KindIcon } from "~/components/entry";
import { EmptyState, Section, TEXT_CAP } from "~/components/ui";
import { labelWords, medicationPrint } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { keepUnits } from "~/lib/core/keepUnits";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { medicationEntriesQuery, toMedicationEntries } from "~/lib/medications/medications.sync";
import { membersQuery, toMember } from "~/lib/timeline/timeline.sync";
import type { SchedulePass } from "@caretook/data/schema";
import type { Words } from "@caretook/data/i18n";
import { changeText, doseSlotText, doseText, refillBeforeText } from "@caretook/data/schema";

/** What an entry says, and the line under it (the slot and note, the fill before a refill, or the stop note). */
const entryLines = (
  entry: MedicationEntry,
  passes: readonly SchedulePass[],
  words: Words,
): { text: string; extra: string | null } => {
  if (entry.kind === "dose") {
    const extra = [doseSlotText(entry.details, words), entry.details.note?.trim() || null]
      .filter(Boolean)
      .join(" · ");
    return { text: doseText(entry.details, words), extra: extra || null };
  }
  // Under a refill, the fill it replaced; then a stop's note.
  const extra = [
    refillBeforeText(entry.details, words, entry.occurredAt),
    entry.details.stopNote?.trim() || null,
  ]
    .filter(Boolean)
    .join(" · ");
  return { text: changeText(entry.details, passes, words, entry.occurredAt), extra: extra || null };
};

/**
 * The medication's history: its doses and changes, newest first, with who
 * logged each and when. Live: a dose logged on another device shows at once.
 */
export function MedicationHistory({
  groupId,
  medicationId,
  initialRows,
  initialMembers,
  passes,
}: {
  groupId: string;
  medicationId: string;
  initialRows: EntryRow[];
  initialMembers: MemberRow[];
  /** The group's passes, deleted ones too: schedule changes name them. */
  passes: readonly SchedulePass[];
}) {
  const t = useText(medicationPrint);
  const words = useWords();
  const format = useFormat();
  const query = medicationEntriesQuery(medicationId);
  const rows = useLiveQuery<EntryRow>(query.sql, query.params, initialRows);
  const entries = toMedicationEntries(rows);
  const members = membersQuery(groupId);
  const memberRows = useLiveQuery<MemberRow>(members.sql, members.params, initialMembers);
  const nameOf = (id: string) =>
    memberRows.map(toMember).find((m) => m.userId === id)?.name ?? t("page.history.former");

  return (
    <Section title={t("page.history.title")} id="history" data-medication-history="">
      {entries.length === 0 ? (
        <EmptyState>{t("page.history.none")}</EmptyState>
      ) : (
        <ol className="rounded-box border-base-300 bg-base-100 divide-base-300 divide-y overflow-hidden border">
          {entries.map((entry) => {
            const { text, extra } = entryLines(entry, passes, words);
            return (
              <li
                key={entry.id}
                className="flex items-start gap-3 px-3 py-2.5"
                data-entry-id={entry.id}
                data-kind={entry.kind}
              >
                <KindIcon kind={entry.kind} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className={`wrap-break-word ${TEXT_CAP}`}>
                    <span className="sr-only">{labelWords({ entryKind }, entry.kind, words)}: </span>
                    <span data-entry-text>{keepUnits(text)}</span>
                  </p>
                  {extra && (
                    <p className={`text-muted text-sm wrap-break-word ${TEXT_CAP}`}>{keepUnits(extra)}</p>
                  )}
                  <p className="text-muted text-sm">
                    {nameOf(entry.createdBy)} ·{" "}
                    <time dateTime={entry.occurredAt}>
                      {t("page.history.when", {
                        day: format.day(entry.occurredAt),
                        time: format.time(entry.occurredAt),
                      })}
                    </time>
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Section>
  );
}
