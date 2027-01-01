import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { RecipientProfileRow } from "~/lib/profiles/profile.sync";

import { booklet, ENGLISH, medicationPrint, profile } from "@caretook/data/i18n";
import { useId, useMemo } from "react";
import { AGAIN, SheetFlow } from "~/components/print/SheetFlow";
import { sheetType } from "~/components/print/sheetType";
import { describedPage } from "~/lib/booklet/booklet";
import { bandsLoad, textPieces } from "~/lib/booklet/sheetFlow";
import { headHeight, headingOf, itemOf, lineOf, SHEET_MM, typeStep } from "~/lib/booklet/typeStep";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { loadRecipientProfileRows, useRecipientProfile } from "~/lib/profiles/profile.sync";
import { routineLines } from "~/lib/profiles/recipientDisplay";
import { BookletArticle } from "../BookletArticle";
import { BookletPageHeader, useSheetOwner } from "../BookletPageHeader";

// The booklet's daily routine page (read only): each filled field
// of the recipient's routine (meals, mobility, sleep, likes, dislikes) under
// its label, its line breaks kept; with none filled, one line says so. From
// the device's copy, live.

/** What the page says when no routine field is filled in, in English. */
export const NOTHING_RECORDED = ENGLISH.of(booklet)("routine.nothingRecorded");

/** The letters past which a field may be parted: about half a column. */
const LONG_FIELD = 700;

function RoutineSheet({ groupId, initial, now }: BookletSheetProps<RecipientProfileRow[]>) {
  const headingId = useId();
  const { name: whose } = useSheetOwner(now);
  const t = useText(booklet);
  const profileText = useText(profile);
  const print = useText(medicationPrint);
  const words = useWords();
  const recipient = useRecipientProfile(groupId, initial);
  const lines = useMemo(() => (recipient ? routineLines(recipient, words) : []), [recipient, words]);
  // A long field may go over to the next column between two of its lines.
  const rows = lines.flatMap((line) => {
    const pieces = line.value.length > LONG_FIELD ? textPieces(line.value) : [line.value];
    return [
      { line, text: null, load: headingOf(line.label) },
      ...pieces.map((text, i) => ({
        line,
        text,
        load: itemOf([lineOf(text)], i === pieces.length - 1 ? 4 : 0),
      })),
    ];
  });
  const bands = [
    {
      key: "routine",
      width: SHEET_MM.width,
      columns: 3,
      items: rows.map((row) => row.load),
      under: (item: number) => {
        const heading = rows.findIndex((row) => row.line === rows[item]?.line);
        return heading < item ? heading : undefined;
      },
      screen: "space-y-3",
      render: (from: number, to: number, again?: number) => {
        const column = rows.slice(from, to);
        return (
          <div className="space-y-3 print:space-y-0">
            {lines
              .filter((line) => column.some((row) => row.line === line))
              .map((line) => (
                <section key={line.id} className="print:pb-[4mm]" data-routine={line.id}>
                  {column.some((row) => row.line === line && row.text === null) && (
                    <h3
                      className={`text-base-content/70 print:text-base-content text-sm font-semibold ${sheetType.heading}`}
                      data-routine-label=""
                    >
                      {line.label}
                    </h3>
                  )}
                  {again !== undefined && rows[again]?.line === line && (
                    <p className={`${sheetType.heading} ${AGAIN}`}>
                      {print("list.continued", { title: line.label })}
                    </p>
                  )}
                  <p className="whitespace-pre-line" data-routine-value="">
                    {column
                      .filter((row) => row.line === line && row.text !== null)
                      .map((row) => row.text)
                      .join("\n")}
                  </p>
                </section>
              ))}
          </div>
        );
      },
    },
  ];
  const step = typeStep([[bandsLoad(bands)]]);

  return (
    <BookletArticle
      headingId={headingId}
      step={step}
      className="space-y-4 print:space-y-[4mm]"
      data-booklet-routine=""
    >
      <BookletPageHeader title={profileText("routine.title")} headingId={headingId} now={now} />
      {lines.length ? (
        <SheetFlow
          sides={[bands]}
          step={step}
          top={headHeight(step)}
          title={profileText("routine.title")}
          whose={whose}
        />
      ) : (
        <p className="text-base-content/70" data-routine-empty="">
          {t("routine.nothingRecorded")}
        </p>
      )}
    </BookletArticle>
  );
}

export const page: BookletPage<RecipientProfileRow[]> = {
  id: "routine",
  order: 15,
  ...describedPage((words) => {
    return {
      title: words.of(profile)("routine.title"),
      purpose: words.of(booklet)("pages.routine.purpose"),
      marks: null,
    };
  }),
  visible: () => true,
  load: (db, groupId) => loadRecipientProfileRows(db, groupId),
  Sheet: RoutineSheet,
};
