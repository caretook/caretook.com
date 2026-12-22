import type { TimelineView } from "@caretook/data/schema";
import type { TimelineEntry } from "~/lib/core/rpc";

import { timeline } from "@caretook/data/i18n";
import { useId, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  EntryAside,
  ENTRY_COLUMNS,
  AUTHOR_SPAN,
  ENTRY_GRID,
  FilesMark,
  KindFilterLink,
  MedicationHeading,
  PeopleLine,
} from "~/components/entry";
import { Chevron, Collapse, PRESS_OVER, TEXT_CAP } from "~/components/ui";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { medicationEntryText } from "~/lib/medications/medicationEntries";
import { passLogCounts, passLogLabel } from "~/lib/medications/passLogs";
import { SHEET_LINK_STATE } from "./sheet";
import { passLogText } from "@caretook/data/schema";

/**
 * A pass log on the timeline: the doses logged in one round as one row or
 * card ("Morning: 3 given, 1 refused") at its earliest dose's time (beside
 * the text, the author's avatar at the bottom right, as on the entries), its people's
 * line under it, with a toggle that lists each medication, what happened and its files (`FilesMark`). Writers' taps open
 * the pass sheet (`sheetTo`); viewers get the toggle only. The right column
 * is the entries' (`EntryAside`): the shared ⋯ menu at the top right and the
 * author at the bottom right, in both views, with Edit (the pass sheet, writers), Manage tags (every dose at
 * once, for whoever may tag each), Copy link (its day, every role) and
 * Delete (the whole round, `onDelete`, for whoever may change every dose).
 */
export function PassLogItem({
  view,
  passLogId,
  passName,
  doses,
  people,
  occurredAt,
  authorName,
  authorImage,
  authorHidden = false,
  filesOf,
  sheetTo,
  onDelete,
}: {
  view: TimelineView;
  passLogId: string;
  passName: string | null;
  /** Its doses, earliest first (`groupPassLogs`), each with its medication. */
  doses: TimelineEntry[];
  /** The people on its doses, as one line (`passPeopleLine`). */
  people?: string;
  occurredAt: string;
  authorName: string;
  authorImage?: string | null;
  /** No author avatar, and no line left for it (easy mode, or author avatars off). */
  authorHidden?: boolean;
  /** A dose's files, when it has any: how many, and the list they open in. */
  filesOf?: (doseId: string) => { count: number; to: string } | undefined;
  /** The pass sheet's URL, for writers. */
  sheetTo?: string;
  /** Deletes the whole round; omitted for people who can't (viewers): no Delete. */
  onDelete?: () => void;
}) {
  const navigate = useNavigate();
  const t = useText(timeline);
  const words = useWords();
  const format = useFormat();
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const text = passLogText(passName, passLogCounts(doses), words);
  const time = format.time(occurredAt);
  const author = doses[0]!.createdBy;
  const cards = view === "cards";
  const name = passName?.trim();

  const toggle = (
    <button
      type="button"
      className="link-hover text-muted relative z-10 inline-flex cursor-pointer items-center gap-1 text-sm"
      aria-expanded={expanded}
      aria-controls={listId}
      onClick={() => setExpanded((e) => !e)}
      data-pass-log-toggle
    >
      <Chevron open={expanded} />
      {expanded ? t("pass.hide") : t("pass.show", { count: doses.length })}
    </button>
  );
  const list = (
    <Collapse open={expanded} id={listId} data-pass-log-doses="">
      <ul className="mt-1 space-y-1">
        {doses.map((dose) => {
          const parts = medicationEntryText(dose, words);
          const files = filesOf?.(dose.id);
          return (
            <li key={dose.id} data-dose={dose.id}>
              <MedicationHeading
                entry={dose}
                what={parts?.what ?? ""}
                rowOpens={!!sheetTo}
                className="text-sm"
              />
              {parts?.note && <p className={`text-muted text-sm break-words ${TEXT_CAP}`}>{parts.note}</p>}
              {files && <FilesMark {...files} />}
            </li>
          );
        })}
      </ul>
    </Collapse>
  );

  return (
    <li
      className={
        cards
          ? `rounded-box border-base-300 bg-base-100 relative isolate ${ENTRY_GRID} ${ENTRY_COLUMNS.plain} gap-x-3 border p-3 shadow-sm`
          : `relative isolate ${ENTRY_GRID} ${ENTRY_COLUMNS.plain} gap-x-2.5 px-3 py-2.5`
      }
      data-look={cards ? "full" : "condensed"}
      data-pass-log={passLogId}
    >
      {sheetTo && (
        <Link
          to={sheetTo}
          state={SHEET_LINK_STATE}
          preventScrollReset
          className={`${PRESS_OVER} hover:bg-base-content/5 focus-visible:outline-primary absolute inset-0 cursor-pointer rounded-[inherit] focus-visible:-outline-offset-2 focus-visible:outline-2`}
          aria-label={name ? t("pass.edit", { name, time }) : t("pass.editUnnamed", { time })}
        />
      )}
      <KindFilterLink kind="dose" size={cards ? "md" : "sm"} />
      <div className={`min-w-0 flex-1 ${authorHidden ? "" : AUTHOR_SPAN} ${cards ? "space-y-0.5" : ""}`}>
        {/* The time beside the first line, at the text's cap, as on the entries (`EntryBody`). */}
        <div className={`flex items-baseline justify-between gap-2 ${TEXT_CAP}`}>
          <p className="font-semibold break-words" data-pass-log-text>
            {text}
          </p>
          <time dateTime={occurredAt} className="text-muted shrink-0 text-sm whitespace-nowrap tabular-nums">
            {time}
          </time>
        </div>
        {people && <PeopleLine text={people} />}
        {toggle}
        {list}
      </div>
      {/* Its day's link: the earliest dose's, the round's time. */}
      <EntryAside
        entry={doses[0]!}
        label={name ? t("pass.actions", { name, time }) : t("pass.actionsUnnamed", { time })}
        tagging={{
          label: passLogLabel(passName, doses, t, format.time),
          records: doses,
        }}
        onEdit={
          sheetTo
            ? () => void navigate(sheetTo, { state: SHEET_LINK_STATE, preventScrollReset: true })
            : undefined
        }
        onDelete={onDelete}
        author={authorHidden ? undefined : { userId: author, name: authorName, image: authorImage }}
      />
    </li>
  );
}
