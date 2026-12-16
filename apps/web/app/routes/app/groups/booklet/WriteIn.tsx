// The booklet's write-in parts, shared by every page meant to be marked by
// hand: the marks line under the header, the tick box, blank lines to write
// on and the medication change rows. Each carries a `data-` hook, so tests
// (and anything reading a photographed sheet back) find the same marks on
// every page.

import type { ReactNode } from "react";

import { booklet, ENGLISH } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";

type DataAttributes = { [key: `data-${string}`]: string };

/**
 * A sheet's table, which can be wider than a phone: on screen it scrolls
 * sideways in its own box rather than the whole page; printed, it's the
 * paper's width as before. Every booklet table sits in one.
 */
export function SheetTable({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto print:overflow-visible">{children}</div>;
}

/** How a page is marked, printed under its header. */
export function MarksLine({ marks }: { marks: string }) {
  return (
    <p className="text-sm" data-booklet-marks="">
      {marks}
    </p>
  );
}

/** An empty square to tick by hand; its `data-` attributes name what it ticks. */
export function TickBox(props: DataAttributes) {
  return (
    <span
      className="border-base-content inline-block size-6 shrink-0 border-2 align-middle"
      aria-hidden="true"
      {...props}
    />
  );
}

/** `count` blank ruled lines to write on. */
export function WriteInLines({ count }: { count: number }) {
  return (
    <div data-booklet-write-lines="" aria-hidden="true">
      {Array.from({ length: count }, (_, n) => (
        <div key={n} className="border-base-content/60 h-9 border-b" data-booklet-write-line="" />
      ))}
    </div>
  );
}

const english = ENGLISH.of(booklet);

/** The kinds of medication change, each a box to tick on a change row (the label is English; a row says it in the language in use). */
export const MED_CHANGE_KINDS = [
  { id: "new", label: english("writeIn.changeKinds.new") },
  { id: "changed", label: english("writeIn.changeKinds.changed") },
  { id: "stopped", label: english("writeIn.changeKinds.stopped") },
] as const;

/** A change row's columns after its boxes, in print order (`key` finds the words, the label is English). */
export const MED_CHANGE_FIELDS = [
  { id: "date", key: "date", label: english("writeIn.date"), className: "w-20" },
  { id: "medicine", key: "medicine", label: english("writeIn.medicine"), className: "" },
  { id: "dose", key: "dose", label: english("writeIn.dose"), className: "" },
  { id: "ordered-by", key: "orderedBy", label: english("writeIn.orderedBy"), className: "w-28" },
  { id: "initials", key: "initials", label: english("writeIn.initials"), className: "w-16" },
] as const;

const CELL = "border-base-content/40 border px-2 py-1 align-middle";
const [DATE, ...AFTER_KINDS] = MED_CHANGE_FIELDS;

/**
 * `count` blank medication change rows under their column heads: the date,
 * a box each for New, Changed and Stopped, then the medicine and strength,
 * dose and when, who ordered it, and initials.
 */
export function MedicationChangeRows({ count }: { count: number }) {
  const t = useText(booklet);
  return (
    <SheetTable>
      <table className="w-full border-collapse text-left" data-med-changes="">
        <thead className="text-base-content/70 text-xs">
          <tr>
            <th className={`${CELL} ${DATE.className}`}>{t(`writeIn.${DATE.key}`)}</th>
            <th className={`${CELL} w-28`}>
              <span className="sr-only">{t("writeIn.change")}</span>
            </th>
            {AFTER_KINDS.map((field) => (
              <th key={field.id} className={`${CELL} ${field.className}`}>
                {t(`writeIn.${field.key}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: count }, (_, n) => (
            <tr key={n} data-med-change-row="">
              <td className={CELL} data-med-change-field={DATE.id} />
              <td className={`${CELL} text-xs`}>
                <span className="flex flex-col gap-1 py-0.5">
                  {MED_CHANGE_KINDS.map((kind) => (
                    <span key={kind.id} className="flex items-center gap-1.5">
                      <TickBox data-med-change-box={kind.id} />
                      <span data-med-change-label={kind.id}>{t(`writeIn.changeKinds.${kind.id}`)}</span>
                    </span>
                  ))}
                </span>
              </td>
              {AFTER_KINDS.map((field) => (
                <td key={field.id} className={CELL} data-med-change-field={field.id} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </SheetTable>
  );
}
