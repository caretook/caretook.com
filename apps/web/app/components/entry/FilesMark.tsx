import type { DocumentRow } from "~/lib/documents/documents.sync";

import { entrySections } from "@caretook/data/i18n";
import { Paperclip } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router";
import { symptomFilesQuery, toDocuments } from "~/lib/documents/documents.sync";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { SHEET_LINK_STATE } from "~/lib/timeline/timelineSheet";

const NO_ROWS: DocumentRow[] = [];

/**
 * How many files each symptom has, by entry id, live: one query for the whole
 * group, never one per row, counted through `toDocuments` as the list shows them.
 */
export function useSymptomFileCounts(groupId: string) {
  const q = symptomFilesQuery(groupId);
  const rows = useLiveQuery<DocumentRow>(q.sql, q.params, NO_ROWS);
  return useMemo(() => {
    const counts = new Map<string, number>();
    for (const { owner } of toDocuments(rows))
      if (owner && "entryId" in owner) counts.set(owner.entryId, (counts.get(owner.entryId) ?? 0) + 1);
    return counts;
  }, [rows]);
}

/**
 * A symptom's files on the timeline: "2 files", in `OpenTodosMark`'s look. A
 * link to their list sheet (`to`), above the row's stretched open target, so
 * people who can't open the symptom get to its files too.
 */
export function FilesMark({ count, to }: { count: number; to: string }) {
  const t = useText(entrySections);
  return (
    <Link
      to={to}
      state={SHEET_LINK_STATE}
      preventScrollReset
      className="text-muted relative z-10 flex w-fit items-center gap-1 py-1.5 text-xs hover:underline"
      data-files-mark={count}
    >
      <Paperclip className="size-3.5 shrink-0" aria-hidden="true" />
      {t("files.stack", { count })}
    </Link>
  );
}
