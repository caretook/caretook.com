import { foldHead } from "./pageColumns";

// The words a lab report labels its fields with: one table, by what they label. A label only helps: a
// column or a line is known by what is in it. Every wording is as `foldHead` folds it (lower case, no accents,
// marks made spaces). Data and its lookups, no rule.

/** What a label's words name. `otherDate`: a date that is never the day the sample was taken. */
export type LabWordKind = "taken" | "otherDate" | "name" | "result" | "previous" | "unit" | "range" | "flag";

export const LAB_WORDS: Readonly<Record<LabWordKind, readonly string[]>> = {
  taken: [
    "collected",
    "date collected",
    "collection date",
    "collected on",
    "collection date time",
    "date of collection",
    "specimen collected",
    "sample collected",
    "drawn",
    "date drawn",
    "draw date",
    "taken",
    "sample taken",
    "obtained",
    "date obtained",
    "collect date",
    "specimen date",
    "sample date",
    "test date",
    "date of test",
  ],
  otherDate: [
    "reported",
    "date reported",
    "report date",
    "resulted",
    "result date",
    "released",
    "finalized",
    "received",
    "date received",
    "ordered",
    "order date",
    "printed",
    "date of birth",
    "dob",
  ],
  name: [
    "test",
    "tests",
    "test name",
    "name",
    "analyte",
    "component",
    "description",
    "procedure",
    "lab test",
    "parameter",
  ],
  result: [
    "result",
    "results",
    "value",
    "your value",
    "your result",
    "result value",
    "observed value",
    "current result",
  ],
  previous: [
    "previous",
    "previous result",
    "prior",
    "prior result",
    "last result",
    "last value",
    "earlier result",
  ],
  unit: ["units", "unit", "uom", "units of measure"],
  range: [
    "reference range",
    "ref range",
    "reference interval",
    "normal range",
    "standard range",
    "expected range",
    "reference",
    "range",
    "normal",
    "expected",
    "reference values",
    "normal values",
    "limits",
    "target range",
    "goal",
  ],
  flag: ["flag", "flags", "abnormal", "abn", "indicator", "alert", "out of range"],
};

const KIND_OF = new Map<string, LabWordKind>(
  (Object.entries(LAB_WORDS) as [LabWordKind, readonly string[]][]).flatMap(([kind, words]) =>
    words.map((word) => [word, kind] as const),
  ),
);

/** What a label's words name, whole; nothing for words the table doesn't hold. */
export const labWordKind = (text: string): LabWordKind | undefined => KIND_OF.get(foldHead(text));
