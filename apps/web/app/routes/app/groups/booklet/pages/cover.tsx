import type { BookletPage, BookletPageSummary, BookletSheetProps } from "~/lib/booklet/booklet";

import { booklet, ENGLISH } from "@caretook/data/i18n";
import { useId } from "react";
import { describedPage } from "~/lib/booklet/booklet";
import { useText } from "~/lib/i18n/useText";
import { BookletPageHeader } from "../BookletPageHeader";

// The booklet's cover: what's in this printing (each ticked page but the
// cover, in print order, with what it's for and how to mark it, or that it's
// read only), then how to photograph a filled sheet and bring it back. It
// reads only the pages the booklet passes it; nothing from the device.

const ID = "cover";

const english = ENGLISH.of(booklet);

/** What a page with no marks says on the cover, in English. */
export const COVER_READ_ONLY = english("cover.readOnly");

const PHOTO_STEPS = ["flat", "whole", "give"] as const;

/** How to photograph a filled sheet, one step a line, in English. */
export const COVER_PHOTO_STEPS = PHOTO_STEPS.map((step) => english(`cover.photoSteps.${step}`));

/** The cover's lines: every printed page but the cover itself, in print order. */
export const coverLines = (pages: readonly BookletPageSummary[] = []) => pages.filter((p) => p.id !== ID);

function CoverSheet({ now, pages }: BookletSheetProps<null>) {
  const headingId = useId();
  const t = useText(booklet);
  const lines = coverLines(pages);

  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-4 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={headingId}
      data-booklet-cover=""
    >
      <BookletPageHeader title={t("pages.cover.title")} headingId={headingId} now={now} />
      {lines.length > 0 && (
        <section aria-labelledby={`${headingId}-pages`} className="space-y-1" data-cover-pages="">
          <h3 id={`${headingId}-pages`} className="border-base-300 border-b text-base font-semibold">
            {t("cover.inBooklet")}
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
                  {line.marks ?? t("cover.readOnly")}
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
          {t("cover.photosTitle")}
        </h3>
        <ul className="list-disc space-y-0.5 pl-5">
          {PHOTO_STEPS.map((step) => (
            <li key={step} data-cover-photo-step="">
              {t(`cover.photoSteps.${step}`)}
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
  ...describedPage((words) => {
    const t = words.of(booklet);
    return { title: t("pages.cover.title"), purpose: t("pages.cover.purpose"), marks: null };
  }),
  orientation: "portrait",
  visible: () => true,
  load: () => Promise.resolve(null),
  Sheet: CoverSheet,
};
