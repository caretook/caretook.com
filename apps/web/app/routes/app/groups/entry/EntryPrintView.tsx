import type { NoteBlock } from "~/lib/live-notes/noteRichText";
import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { LiveEntry } from "./useLiveEntry";

import { entryMembers, entryPage, entrySections } from "@caretook/data/i18n";
import { isLabResultsDetails, isPaperworkDetails } from "@caretook/data/schema";
import { PrintNote, usePrintPhotos } from "~/components/entry/PrintNote";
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
      <PrintNote text={text} blocks={blocks} photo={photos.photo} />
    </article>
  );
}
