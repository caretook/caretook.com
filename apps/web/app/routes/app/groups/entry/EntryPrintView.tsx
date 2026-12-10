import type { LocalDocument } from "~/lib/documents/documents.sync";
import type { NoteBlock } from "~/lib/live-notes/noteRichText";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { entryPage } from "@caretook/data/i18n";
import { NotePhotoLine, NoteRichText } from "~/components/entry/NoteRichText";
import { usePreview } from "~/components/documents";
import { useDocument } from "~/lib/documents/documents.sync";
import { useText, useLanguage } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { chipLabel } from "~/lib/providers/entryProvidersText";
import { shownPlace } from "~/lib/appointments/entryPlace";
import { scheduleText } from "~/lib/appointments/entrySchedule";

/**
 * A note or event on paper: its title, when, where (events), who it was
 * with, and its text. Hidden on screen; in print it's all that shows (the
 * page's controls are `print:hidden`, and so are the app header and tab
 * bar), on the shared print styles.
 */
export function EntryPrintView({
  heading,
  kindLabel,
  entry,
  providers,
  text,
  blocks,
}: {
  heading: string;
  kindLabel: string;
  entry: {
    kind: string;
    occurredAt: string;
    endsAt: string | null;
    allDay: boolean;
    timeZone: string;
    place: string | null;
  };
  providers: LocalProvider[];
  text: string;
  /** The note's formatted blocks; null when the document can't be read (the text stands in). */
  blocks: readonly NoteBlock[] | null;
}) {
  const t = useText(entryPage);
  const words = useWords();
  const language = useLanguage();
  const place = entry.kind === "event" ? shownPlace(entry.place, providers) : null;
  const when = scheduleText({ id: "", ...entry }, new Date(), {}, language);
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
            {t("print.with", { names: providers.map((p) => chipLabel(p, words)).join(", ") })}
          </p>
        )}
      </header>
      {blocks ? (
        <div data-print="text">
          <NoteRichText blocks={blocks} marks={NO_MARKS} photo={(id) => <PrintPhoto id={id} />} />
        </div>
      ) : (
        <PrintText text={text} />
      )}
    </article>
  );
}

const NO_MARKS = () => undefined;

/**
 * A photo in the note on paper: its decrypted preview, full width. Where the
 * file isn't on the device, has no preview or hasn't decrypted yet, the
 * photo-icon line.
 */
function PrintPhoto({ id }: { id: string | null }) {
  const document = useDocument(id ?? "");
  return document ? <PrintPreview document={document} /> : <NotePhotoLine id={id} />;
}

function PrintPreview({ document }: { document: LocalDocument }) {
  const url = usePreview(document);
  return url ? (
    <img
      src={url}
      alt={document.name}
      className="max-w-full break-inside-avoid"
      data-note-photo={document.id}
    />
  ) : (
    <NotePhotoLine id={document.id} />
  );
}

/** The document's text (when its blocks can't be read): a paragraph per line, runs of "• " lines as a list. */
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
