import type { DocumentRow } from "~/lib/documents/documents.sync";

import { entrySections } from "@caretook/data/i18n";
import { Paperclip } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router";
import { rowFilesQuery, toDocuments } from "~/lib/documents/documents.sync";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { SHEET_LINK_STATE } from "~/lib/timeline/timelineSheet";

const NO_ROWS: DocumentRow[] = [];

/**
 * How many files each symptom, vital, dose and paper has, by entry id, live: one query for the whole
 * group, never one per row, counted through `toDocuments` as the list shows them.
 */
export function useEntryFileCounts(groupId: string) {
  const q = rowFilesQuery(groupId);
  const rows = useLiveQuery<DocumentRow>(q.sql, q.params, NO_ROWS);
  return useMemo(() => {
    const counts = new Map<string, number>();
    for (const { owner } of toDocuments(rows))
      if (owner && "entryId" in owner) counts.set(owner.entryId, (counts.get(owner.entryId) ?? 0) + 1);
    return counts;
  }, [rows]);
}

/**
 * A symptom's, vital's or dose's files on the timeline: "2 files", in `OpenTodosMark`'s look. A
 * link to their list sheet (`to`), above the row's stretched open target, so
 * people who can't open the entry get to its files too. With none (a round's
 * sheet offers the way to add one) it says "Files". `describedBy` is the id of
 * what they are the files of, where the link's place doesn't say.
 *
 * A paper's files are on its page, which its row opens: with no `to` the mark is the count alone, no link.
 */
export function FilesMark({ count, to, describedBy }: { count: number; to?: string; describedBy?: string }) {
  const t = useText(entrySections);
  if (!to)
    return (
      <p className="text-muted flex w-fit items-center gap-1 py-1.5 text-xs" data-files-mark={count}>
        <Paperclip className="size-3.5 shrink-0" aria-hidden="true" />
        {t("files.stack", { count })}
      </p>
    );
  return (
    <Link
      to={to}
      state={SHEET_LINK_STATE}
      preventScrollReset
      className="text-muted relative z-10 flex w-fit items-center gap-1 py-1.5 text-xs hover:underline"
      aria-describedby={describedBy}
      data-files-mark={count}
    >
      <Paperclip className="size-3.5 shrink-0" aria-hidden="true" />
      {count ? t("files.stack", { count }) : t("files.title")}
    </Link>
  );
}
