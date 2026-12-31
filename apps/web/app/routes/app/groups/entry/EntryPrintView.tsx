import type { DocumentRow, LocalDocument } from "~/lib/documents/documents.sync";
import type { NoteBlock } from "~/lib/live-notes/noteRichText";
import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { LiveEntry } from "./useLiveEntry";

import { entryMembers, entryPage, entrySections, profilePages } from "@caretook/data/i18n";
import { isLabResultsDetails, isPaperworkDetails } from "@caretook/data/schema";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePreviewState } from "~/components/documents";
import { NotePhotoLine, NoteRichText } from "~/components/entry/NoteRichText";
import { ownerFilesQuery, toDocuments } from "~/lib/documents/documents.sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { useText, useLanguage } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { contactRow } from "~/lib/providers/contactRow";
import { chipLabel } from "~/lib/providers/entryProvidersText";
import { shownPlace } from "~/lib/appointments/entryPlace";
import { scheduleText } from "~/lib/appointments/entrySchedule";
import { LabResultList } from "./EntryLabResults";
import { usePrintOnOpen } from "./useEntryPrint";

/**
 * A note, event, lab results or paperwork on paper: its title, when, where (events), its
 * linked contacts (`contactRow`), a report's values, a paper's summary, and its text, formatted, each photo as its preview in place. Hidden
 * on screen; in print it's all that shows (the page's controls are
 * `print:hidden`, and so are the app header and tab bar), on the shared
 * print styles. A page opened to print prints once its photos have settled.
 */
export function EntryPrintView({
  heading,
  kindLabel,
  entry,
  providers,
  text,
  blocks,
  print,
}: {
  heading: string;
  kindLabel: string;
  entry: {
    id: string;
    kind: string;
    occurredAt: string;
    endsAt: string | null;
    allDay: boolean;
    timeZone: string;
    place: string | null;
    details: LiveEntry["entry"]["details"];
  };
  providers: LocalProvider[];
  text: string;
  /** The note's formatted blocks; null when the document can't be read (then `text` prints). */
  blocks: readonly NoteBlock[] | null;
  /** The page's `usePrint`, for a page opened to print. */
  print: () => void;
}) {
  const t = useText(entryPage);
  const sections = useText(entrySections);
  const members = useText(entryMembers);
  const photos = usePrintPhotos(entry.id, blocks);
  usePrintOnOpen(photos.settled, print);
  const words = useWords();
  const language = useLanguage();
  const place = entry.kind === "event" ? shownPlace(entry.place, providers) : null;
  const when = scheduleText(entry, new Date(), {}, language);
  return (
    <article className="hidden space-y-3 print:block" data-print-entry="">
      <header className="space-y-1">
        <h2 className="text-2xl font-semibold" data-print="title">
          {heading}
        </h2>
        <p data-print="time">{t("print.when", { kind: kindLabel, when })}</p>
        {place && (
          <p data-print="place">
            {place.from
              ? t("print.placeFrom", { place: place.text, provider: place.from })
              : t("print.place", { place: place.text })}
          </p>
        )}
        {providers.length > 0 && (
          <p data-print="with">
            {t("print.contacts", {
              label: members(`sections.${contactRow(entry.kind)}`),
              names: providers.map((p) => chipLabel(p, words)).join(", "),
            })}
          </p>
        )}
      </header>
      {entry.kind === "labResults" && isLabResultsDetails(entry.details) && (
        <section data-print="results">
          <h3 className="font-semibold">{sections("labResults.title")}</h3>
          <LabResultList details={entry.details} />
        </section>
      )}
      {entry.kind === "paperwork" && isPaperworkDetails(entry.details) && (
        <section data-print="summary">
          <h3 className="font-semibold">{sections("summary.title")}</h3>
          <p className="whitespace-pre-wrap">{entry.details.summary}</p>
        </section>
      )}
      {blocks ? (
        <div data-print="text">
          <NoteRichText blocks={blocks} marks={NO_MARKS} photo={photos.photo} />
        </div>
      ) : (
        <PrintText text={text} />
      )}
    </article>
  );
}

const NO_MARKS = () => undefined;
const NO_ROWS: DocumentRow[] = [];

const photoIds = (blocks: readonly NoteBlock[] | null): string[] =>
  (blocks ?? []).flatMap((block) => {
    if (block.kind === "photo") return block.id ? [block.id] : [];
    return "children" in block ? photoIds(block.children) : [];
  });

/**
 * The note's photos on paper, from the entry's own files only (a photo
 * copied into another note doesn't print there), and whether they have all
 * settled: the entry's files are read, and each photo there has drawn its
 * preview or is known to have none. A photo with no file, or a picture
 * marked disturbing (paper has no Show), prints as its photo-icon line and
 * is settled at once.
 */
function usePrintPhotos(entryId: string, blocks: readonly NoteBlock[] | null) {
  const query = ownerFilesQuery({ entryId });
  const { rows, fresh } = useLiveRows<DocumentRow>(query.sql, query.params, NO_ROWS);
  const files = useMemo(() => new Map(toDocuments(rows).map((d) => [d.id, d])), [rows]);
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());
  const onSettled = useCallback(
    (id: string) => setDone((ids) => (ids.has(id) ? ids : new Set(ids).add(id))),
    [],
  );
  const settled =
    fresh &&
    photoIds(blocks).every((id) => {
      const file = files.get(id);
      return !file || !!file.disturbingReason || done.has(id);
    });
  const photo = useCallback(
    (id: string | null) => {
      const file = id ? files.get(id) : undefined;
      return file && !file.disturbingReason ? (
        <PrintPhoto document={file} onSettled={onSettled} />
      ) : (
        <NotePhotoLine id={id} />
      );
    },
    [files, onSettled],
  );
  return { settled, photo };
}

/** A photo's decrypted preview on its own line, no wider than the page; the photo-icon line when it has none or can't be read. */
function PrintPhoto({ document, onSettled }: { document: LocalDocument; onSettled: (id: string) => void }) {
  const t = useText(profilePages);
  const { url, settled } = usePreviewState(document);
  const { id } = document;
  useEffect(() => {
    if (settled && !url) onSettled(id);
  }, [settled, url, id, onSettled]);
  if (!url) return <NotePhotoLine id={id} />;
  return (
    <img
      src={url}
      alt={t("documents.preview", { name: document.name })}
      className="max-w-full break-inside-avoid"
      data-note-photo={id}
      onLoad={() => onSettled(id)}
      onError={() => onSettled(id)}
    />
  );
}

/** The document's text, when its blocks can't be read: a paragraph per line, runs of "• " lines as a list. */
function PrintText({ text }: { text: string }) {
  const blocks: { key: number; para?: string; bullets?: string[] }[] = [];
  for (const [i, line] of text.split("\n").entries()) {
    const last = blocks.at(-1);
    if (line.startsWith("• ")) {
      if (last?.bullets) last.bullets.push(line.slice(2));
      else blocks.push({ key: i, bullets: [line.slice(2)] });
    } else if (line.startsWith("  ") && last?.bullets) {
      last.bullets[last.bullets.length - 1] += `\n${line.trim()}`;
    } else blocks.push({ key: i, para: line });
  }
  return (
    <div className="space-y-2 whitespace-pre-wrap" data-print="text">
      {blocks.map((b) =>
        b.bullets ? (
          <ul key={b.key} className="list-disc ps-6">
            {b.bullets.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        ) : (
          <p key={b.key} className="min-h-[1em]">
            {b.para}
          </p>
        ),
      )}
    </div>
  );
}
