import type { UnitChoices } from "@caretook/data/schema";
import type { ReactNode } from "react";
import type { LinkedProviderName } from "~/lib/providers/entryProviders";
import type { TimelineEntry } from "~/lib/core/rpc";
import type { NoteBlock } from "~/lib/live-notes/noteRichText";

import { entries, labelWords } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { isConditionChangeDetails } from "@caretook/data/schema";
import { useEffect, useRef, useState } from "react";
import { Highlight, TEXT_CAP } from "~/components/ui";
import { useEntryFileText } from "~/lib/documents/documentText.sync";
import { conditionChangeRow, entrySummary } from "~/lib/timeline/entryDisplay";
import { RichText } from "~/lib/i18n/RichText";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { isLiveEntryKind } from "~/lib/live-notes/liveEntry";
import { withSummary } from "~/lib/providers/entryProviders";
import { chipLabel, withText } from "~/lib/providers/entryProvidersText";
import { medicationEntryText } from "~/lib/medications/medicationEntries";
import { ProviderTypeIcon } from "~/components/providers/ProviderTypeIcon";
import { MedicationHeading } from "./MedicationEntryText";
import { NoteRichText } from "./NoteRichText";
import { SeverityBadge } from "./SeverityBadge";
import type { HighlightRange, ParsedSearch } from "@caretook/data/domain";
import { highlightRanges, notesSnippet, snippetIfHidden } from "@caretook/data/domain";

/** The people line (`peopleLine`, `passPeopleLine`), the same on an entry and on a round. */
export function PeopleLine({ text, ranges }: { text: string; ranges?: readonly HighlightRange[] }) {
  return (
    <p className={`text-muted text-sm break-words ${TEXT_CAP}`} data-people>
      <Highlight text={text} ranges={ranges} />
    </p>
  );
}

/**
 * What an entry says, the same in rows and cards: the kind (for screen
 * readers), then its heading (title or symptom name, with severity; a dose's
 * or change's medication and what happened; a condition change's "Added
 * Type 2 diabetes" and its before → after lines; a deleted one's "Removed
 * medication changed" or "Removed condition changed"), its vital readings, who it was
 * with (linked providers), its people (the timeline's line), a dose's or stop's note, a paper's summary
 * (two lines in a row, as its text), and its text, in that order. The first of those can share a line
 * with `aside` (the card's live dot and time), and `underLead` is the line right
 * under it (a row's time in the entry's own zone); `footer` comes last. Rows clamp
 * the text to two lines (`clamp`, with "More"); cards show all of it, a
 * note's or event's with its formatting when given its `richText`.
 *
 * With `search` (a parsed `?q=`), matched words are marked, and a clamped
 * note's or event's text whose match is past the clamp gets a snippet line
 * around it (`snippetIfHidden`), and a match that is only in the text read from its files gets one from there. A lab report's matched tests come first.
 */
export function EntryBody({
  entry,
  units,
  clamp = false,
  providers,
  people,
  richText,
  aside,
  underLead,
  footer,
  rowOpens,
  search,
  className = "",
}: {
  entry: TimelineEntry;
  units: UnitChoices;
  clamp?: boolean;
  providers?: readonly LinkedProviderName[];
  /** The people on it, as one line (`peopleLine`): a string, so their words load only where they show. */
  people?: string;
  /** A note's or event's document blocks (`noteRichText`): shown formatted unless clamped. */
  richText?: readonly NoteBlock[] | null;
  aside?: ReactNode;
  /** The line directly under the first one, before the rest. */
  underLead?: ReactNode;
  footer?: ReactNode;
  /** The row opens on tap, so nothing in its text is a link. */
  rowOpens?: boolean;
  /** The search to mark (the timeline's or the search page's `q`, parsed). */
  search?: ParsedSearch;
  className?: string;
}) {
  const t = useText(entries);
  const words = useWords();
  const { heading, severity, readings, summary, body } = entrySummary(entry, units, words, search);
  const medication = medicationEntryText(entry);
  const condition =
    entry.kind === "conditionChange" && isConditionChangeDetails(entry.details)
      ? conditionChangeRow(entry.details, words)
      : null;
  const marks = (text: string) => (search ? highlightRanges(text, search) : undefined);
  const snippet =
    search && clamp && body && isLiveEntryKind(entry.kind) ? snippetIfHidden(body, search) : null;
  const [lead, ...rest] = [
    medication && (
      <MedicationHeading
        key="medication"
        entry={entry}
        what={medication.what}
        standalone={medication.standalone}
        removed={medication.removed}
        rowOpens={rowOpens}
        search={search}
        className={TEXT_CAP}
      />
    ),
    condition && (
      <p
        key="condition"
        className={`font-semibold break-words ${condition.removed ? "text-faint" : ""} ${TEXT_CAP}`}
        data-condition-entry
      >
        <Highlight
          text={condition.heading}
          ranges={condition.removed ? undefined : marks(condition.heading)}
        />
      </p>
    ),
    ...(condition?.lines ?? []).map((line) => (
      <p key={`condition-${line}`} className={`break-words ${TEXT_CAP}`} data-condition-change>
        <Highlight text={line} ranges={marks(line)} />
      </p>
    )),
    heading && (
      <p key="heading" className={`font-semibold break-words ${TEXT_CAP}`}>
        <Highlight text={heading} ranges={marks(heading)} />
        {severity != null && (
          <>
            {" "}
            <SeverityBadge value={severity} />
          </>
        )}
      </p>
    ),
    readings.length > 0 && <Readings key="readings" readings={readings} marks={marks} />,
    providers && providers.length > 0 && <WithLine key="with" providers={providers} marks={marks} />,
    people && <PeopleLine key="people" text={people} ranges={marks(people)} />,
    medication?.note && (
      <p key="note" className={`text-muted break-words ${TEXT_CAP}`} data-medication-note>
        <Highlight text={medication.note} ranges={marks(medication.note)} />
      </p>
    ),
    summary &&
      (clamp ? (
        <ClampedText key="summary" text={summary} ranges={marks(summary)} />
      ) : (
        <FullText key="summary" text={summary} ranges={marks(summary)} />
      )),
    body &&
      (clamp ? (
        <ClampedText key="body" text={body} ranges={marks(body)} />
      ) : richText?.length && isLiveEntryKind(entry.kind) ? (
        <NoteRichText key="body" blocks={richText} marks={marks} className={`break-words ${TEXT_CAP}`} />
      ) : (
        <FullText key="body" text={body} ranges={marks(body)} />
      )),
    snippet && (
      <p key="snippet" className={`text-muted text-sm break-words ${TEXT_CAP}`} data-snippet>
        <Highlight text={snippet.text} ranges={snippet.ranges} />
      </p>
    ),
    search && clamp && (
      <FileSnippet
        key="file-snippet"
        entryId={entry.id}
        search={search}
        shown={[heading, summary, body, people, medication?.what, medication?.note, ...readings].concat(
          condition ? [condition.heading, ...condition.lines] : [],
          providers?.map((p) => p.name) ?? [],
        )}
      />
    ),
  ].filter(Boolean);
  // A reading stays on one line, so where the widest has no room beside `aside`, `aside` takes a line of its
  // own below. Other text wraps beside it.
  const readingsLead = readings.length > 0 && !heading;

  return (
    <div className={`min-w-0 flex-1 ${className}`}>
      <span className="sr-only">
        {t("row.kind", { kind: labelWords({ entryKind }, entry.kind, words) })}{" "}
      </span>
      {aside ? (
        // The text's cap, so on a wide row `aside` (the time) ends where the text's lines may.
        <div
          className={`flex items-baseline justify-between gap-x-2 ${TEXT_CAP} ${readingsLead ? "flex-wrap" : ""}`}
        >
          <div className={`min-w-0 break-words ${readingsLead ? "grow basis-[min-content]" : ""}`}>
            {lead}
          </div>
          <span className="ms-auto flex shrink-0 items-center gap-2">{aside}</span>
        </div>
      ) : (
        lead
      )}
      {underLead}
      {rest}
      {footer}
    </div>
  );
}

/** The words around a match that is only in the text read from the entry's files, where nothing `shown` has it. */
function FileSnippet({
  entryId,
  search,
  shown,
}: {
  entryId: string;
  search: ParsedSearch;
  shown: readonly (string | null | undefined)[];
}) {
  const snippet = notesSnippet(shown, useEntryFileText(entryId), search);
  return (
    snippet && (
      <p className={`text-muted text-sm break-words ${TEXT_CAP}`} data-snippet="file">
        <Highlight text={snippet.text} ranges={snippet.ranges} />
      </p>
    )
  );
}

type Marks = (text: string) => HighlightRange[] | undefined;

/**
 * Vital readings (or a nutrition entry's line) as a wrapping list: each stays on one line, and one wider than
 * the whole list wraps, its number kept with its unit.
 */
function Readings({ readings, marks }: { readings: string[]; marks: Marks }) {
  return (
    <ul className="flex flex-wrap gap-x-3 font-semibold tabular-nums">
      {readings.map((r) => (
        <li key={r} className="w-max max-w-full">
          <Highlight text={keepUnits(r)} ranges={marks(r)} />
        </li>
      ))}
    </ul>
  );
}

/**
 * "with Dr. A, Dr. B +1": up to two names, each after its type icon when
 * it has a `type` (the Planner's), a removed provider greyed
 * "Removed contact". Text only (no links), so a tap still reaches the row's open
 * target; screen readers get the sentence ("… and 1 more").
 */
function WithLine({ providers, marks }: { providers: readonly LinkedProviderName[]; marks: Marks }) {
  const words = useWords();
  const { names, more } = withSummary(providers);
  const shown = names.map((p, i) => {
    const label = chipLabel(p, words);
    // The comma is in the name's own box, so it stays on its last word's line however the name wraps.
    const name = (
      <span>
        <span data-with-name={p.id} className={p.deletedAt ? "text-faint" : undefined}>
          <Highlight text={label} ranges={marks(label)} />
        </span>
        {i < names.length - 1 && ","}
      </span>
    );
    return (
      <span key={p.id}>
        {i > 0 && " "}
        {p.type ? (
          <span className="inline-flex items-center gap-1 align-bottom">
            <ProviderTypeIcon
              type={p.type}
              removed={!!p.deletedAt}
              primary={p.primary}
              decorative
              className="size-5"
            />
            {name}
          </span>
        ) : (
          name
        )}
      </span>
    );
  });
  return (
    <p className={`text-muted text-sm break-words ${TEXT_CAP}`} data-with>
      <span className="sr-only">{withText(providers, undefined, words)}</span>
      <span aria-hidden="true">
        <RichText of={entries} k="row.with" parts={{ names: <span>{shown}</span> }} />
        {more > 0 && <span data-with-more> +{more}</span>}
      </span>
    </p>
  );
}

function FullText({ text, ranges }: { text: string; ranges?: HighlightRange[] }) {
  return (
    <p className={`break-words whitespace-pre-wrap ${TEXT_CAP}`}>
      <Highlight text={text} ranges={ranges} />
    </p>
  );
}

/** Text clamped to two lines, with a "More" toggle only when it overflows. */
function ClampedText({ text, ranges }: { text: string; ranges?: HighlightRange[] }) {
  const t = useText(entries);
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text]);

  return (
    <>
      <p
        ref={ref}
        className={`break-words whitespace-pre-wrap ${TEXT_CAP} ${expanded ? "" : "line-clamp-2"}`}
      >
        <Highlight text={text} ranges={ranges} />
      </p>
      {(overflows || expanded) && (
        <button
          type="button"
          className="link link-hover text-muted relative z-10 me-2 text-sm"
          aria-expanded={expanded}
          onClick={() => setExpanded((e) => !e)}
        >
          {t(expanded ? "row.less" : "row.more")}
        </button>
      )}
    </>
  );
}
