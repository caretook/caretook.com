import type { BookletPage, BookletPageSummary, BookletSheetProps } from "~/lib/booklet/booklet";

import { useId } from "react";
import { BookletPageHeader } from "../BookletPageHeader";

// The booklet's cover: what's in this printing (each ticked page but the
// cover, in print order, with what it's for and how to mark it, or that it's
// read only), then how to photograph a filled sheet and bring it back. It
// reads only the pages the booklet passes it; nothing from the device.

const ID = "cover";
const TITLE = "Cover";

/** What a page with no marks says on the cover. */
export const COVER_READ_ONLY = "Read only";

/** How to photograph a filled sheet, one step a line. */
export const COVER_PHOTO_STEPS = [
  "One sheet per photo, laid flat, in good light.",
  "Get the whole page in the frame, with its title and printed date readable.",
  "Give the photos to a Caretook member. Their connected AI adds only what's new.",
] as const;

/** The cover's lines: every printed page but the cover itself, in print order. */
export const coverLines = (pages: readonly BookletPageSummary[] = []) => pages.filter((p) => p.id !== ID);

function CoverSheet({ now, pages }: BookletSheetProps<null>) {
  const headingId = useId();
  const lines = coverLines(pages);

  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-4 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={headingId}
      data-booklet-cover=""
    >
      <BookletPageHeader title={TITLE} headingId={headingId} now={now} />
      {lines.length > 0 && (
        <section aria-labelledby={`${headingId}-pages`} className="space-y-1" data-cover-pages="">
          <h3 id={`${headingId}-pages`} className="border-base-300 border-b text-base font-semibold">
            In this booklet
          </h3>
          <ol className="divide-base-300 divide-y">
            {lines.map((line) => (
              <li key={line.id} className="break-inside-avoid py-1.5" data-cover-page={line.id}>
                <p className="font-semibold" data-cover-field="title">
                  {line.title}
                </p>
                <p className="text-sm" data-cover-field="purpose">
                  {line.purpose}
                </p>
                <p
                  className={`text-sm ${line.marks ? "" : "text-base-content/70"}`.trim()}
                  data-cover-field="marks"
                >
                  {line.marks ?? COVER_READ_ONLY}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
      <section
        aria-labelledby={`${headingId}-photos`}
        className="break-inside-avoid space-y-1"
        data-cover-photos=""
      >
        <h3 id={`${headingId}-photos`} className="border-base-300 border-b text-base font-semibold">
          Bringing sheets back
        </h3>
        <ul className="list-disc space-y-0.5 pl-5">
          {COVER_PHOTO_STEPS.map((step) => (
            <li key={step} data-cover-photo-step="">
              {step}
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}

export const page: BookletPage<null> = {
  id: ID,
  order: 0,
  title: TITLE,
  purpose: "What's in this booklet, how to mark each page, and how to bring filled sheets back.",
  marks: null,
  orientation: "portrait",
  visible: () => true,
  load: () => Promise.resolve(null),
  Sheet: CoverSheet,
};
