import type { ReactNode } from "react";
import type { BookletPage, BookletPageSummary, BookletSheetProps } from "~/lib/booklet/booklet";

import { booklet, ENGLISH, medicationPrint } from "@caretook/data/i18n";
import { useId } from "react";
import { AGAIN, SheetFlow } from "~/components/print/SheetFlow";
import { sheetType } from "~/components/print/sheetType";
import { describedPage } from "~/lib/booklet/booklet";
import { bandsLoad } from "~/lib/booklet/sheetFlow";
import { headHeight, headingOf, itemOf, lineOf, SHEET_MM, typeStep } from "~/lib/booklet/typeStep";
import { useText } from "~/lib/i18n/useText";
import { BookletArticle } from "../BookletArticle";
import { BookletPageHeader, useSheetOwner } from "../BookletPageHeader";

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
  const { name: whose } = useSheetOwner(now);
  const t = useText(booklet);
  const print = useText(medicationPrint);
  const lines = coverLines(pages);
  // The longest stands for all three, side by side.
  const photoText = PHOTO_STEPS.map((id) => t(`cover.photoSteps.${id}`)).reduce((a, b) =>
    b.length > a.length ? b : a,
  );
  const bands = [
    {
      key: "pages",
      width: SHEET_MM.width,
      columns: 3,
      title: headingOf(t("cover.inBooklet")),
      heading: (again: boolean) => {
        const Heading = again ? "p" : "h3";
        const title = t("cover.inBooklet");
        return (
          <Heading
            id={again ? undefined : `${headingId}-pages`}
            className={`border-base-300 border-b text-base font-semibold ${sheetType.heading} ${again ? AGAIN : ""}`}
          >
            {again ? print("list.continued", { title }) : title}
          </Heading>
        );
      },
      items: lines.map((line) =>
        itemOf([lineOf(line.title), lineOf(line.purpose, 9), lineOf(line.marks ?? t("cover.readOnly"), 9)]),
      ),
      wrap: (children: ReactNode) => (
        <section aria-labelledby={`${headingId}-pages`} className="space-y-1" data-cover-pages="">
          {children}
        </section>
      ),
      screen: "",
      render: (from: number, to: number) => (
        <ol className="divide-base-300 divide-y print:divide-y-0">
          {lines.slice(from, to).map((line) => (
            <li
              key={line.id}
              className="break-inside-avoid py-1.5 print:py-0 print:pb-[2.6mm]"
              data-cover-page={line.id}
            >
              <p className="font-semibold" data-cover-field="title">
                {line.title}
              </p>
              <p className={`text-sm ${sheetType.small}`} data-cover-field="purpose">
                {line.purpose}
              </p>
              <p
                className={`text-sm ${sheetType.small} ${line.marks ? "" : "text-base-content/70"}`}
                data-cover-field="marks"
              >
                {line.marks ?? t("cover.readOnly")}
              </p>
            </li>
          ))}
        </ol>
      ),
    },
    {
      key: "photos",
      width: SHEET_MM.width,
      columns: 1,
      items: [itemOf([lineOf(t("cover.photosTitle"), 10.5), lineOf(`${photoText} `.repeat(4), 9)], 8)],
      render: () => (
        <section
          aria-labelledby={`${headingId}-photos`}
          className="break-inside-avoid space-y-1"
          data-cover-photos=""
        >
          <h3
            id={`${headingId}-photos`}
            className={`border-base-300 border-b text-base font-semibold ${sheetType.heading}`}
          >
            {t("cover.photosTitle")}
          </h3>
          <ul
            className={`list-disc space-y-0.5 pl-5 print:grid print:grid-cols-3 print:gap-x-[8mm] print:space-y-0 print:pl-[1.3em] ${sheetType.small}`}
          >
            {PHOTO_STEPS.map((step) => (
              <li key={step} data-cover-photo-step="">
                {t(`cover.photoSteps.${step}`)}
              </li>
            ))}
          </ul>
        </section>
      ),
    },
  ];
  const step = typeStep([[bandsLoad(bands)]]);

  return (
    <BookletArticle
      headingId={headingId}
      step={step}
      className="space-y-4 print:space-y-[4mm]"
      data-booklet-cover=""
    >
      <BookletPageHeader title={t("pages.cover.title")} headingId={headingId} now={now} />
      <SheetFlow
        sides={[bands]}
        step={step}
        top={headHeight(step)}
        title={t("pages.cover.title")}
        whose={whose}
      />
    </BookletArticle>
  );
}

export const page: BookletPage<null> = {
  id: ID,
  order: 0,
  ...describedPage((words) => {
    const t = words.of(booklet);
    return { title: t("pages.cover.title"), purpose: t("pages.cover.purpose"), marks: null };
  }),
  visible: () => true,
  load: () => Promise.resolve(null),
  Sheet: CoverSheet,
};
