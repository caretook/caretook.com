import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { RecipientProfileRow } from "~/lib/profiles/profile.sync";

import { useId, useMemo } from "react";
import { loadRecipientProfileRows, useRecipientProfile } from "~/lib/profiles/profile.sync";
import { routineLines } from "~/lib/profiles/recipientDisplay";
import { BookletPageHeader } from "../BookletPageHeader";

// The booklet's daily routine page (portrait, read only): each filled field
// of the recipient's routine (meals, mobility, sleep, likes, dislikes) under
// its label, its line breaks kept; with none filled, one line says so. From
// the device's copy, live.

const TITLE = "Daily routine";

/** What the page says when no routine field is filled in. */
export const NOTHING_RECORDED = "Nothing recorded yet.";

function RoutineSheet({ groupId, initial, now }: BookletSheetProps<RecipientProfileRow[]>) {
  const headingId = useId();
  const recipient = useRecipientProfile(groupId, initial);
  const lines = useMemo(() => (recipient ? routineLines(recipient) : []), [recipient]);

  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-4 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={headingId}
      data-booklet-routine=""
    >
      <BookletPageHeader title={TITLE} headingId={headingId} now={now} />
      {lines.length ? (
        <div className="space-y-3">
          {lines.map((line) => (
            <section key={line.id} data-routine={line.id}>
              <h3 className="text-base-content/70 text-sm font-semibold" data-routine-label="">
                {line.label}
              </h3>
              <p className="whitespace-pre-line" data-routine-value="">
                {line.value}
              </p>
            </section>
          ))}
        </div>
      ) : (
        <p className="text-base-content/70" data-routine-empty="">
          {NOTHING_RECORDED}
        </p>
      )}
    </article>
  );
}

export const page: BookletPage<RecipientProfileRow[]> = {
  id: "routine",
  order: 15,
  title: TITLE,
  purpose: "The recipient's meals, getting around, sleep, likes and dislikes, from their profile.",
  marks: null,
  orientation: "portrait",
  visible: () => true,
  load: (db, groupId) => loadRecipientProfileRows(db, groupId),
  Sheet: RoutineSheet,
};
