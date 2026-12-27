import type { LabKey } from "./labRules";
import type { ScanListTarget, ScanRow } from "./target";

import { readLabReport } from "./labRules";

/** One value as a report prints it, every field its printed text: what the review shows and the form reads. */
export type ScannedLabValue = Partial<Record<LabKey, string>>;

/** How much a text is a lab report: its rows that name a test and give its value, a line only offered as one aside. */
export const weighLabs = (rows: readonly ScanRow<LabKey>[]) =>
  rows.filter(({ doubt, reading: { values } }) => doubt !== "missed" && values.name && values.result).length;

/**
 * A printed or pasted lab report as a scan's target: a value a row, as printed. Nothing is read of the
 * patient, the lab or the doctor.
 */
export const labTarget: ScanListTarget<LabKey, ScannedLabValue> = {
  fields: [
    { key: "name", hint: "The test's name as printed", rulesOnly: true },
    { key: "result", hint: "The value as printed, a number or words such as Negative", rulesOnly: true },
    { key: "unit", hint: "The unit as printed, such as mg/dL", rulesOnly: true },
    { key: "low", hint: "The low end of the printed reference range", rulesOnly: true },
    { key: "high", hint: "The high end of the printed reference range", rulesOnly: true },
    { key: "rangeText", hint: "A reference range printed as words, such as <200", rulesOnly: true },
    { key: "flag", hint: "The printed flag: low, high or abnormal", rulesOnly: true },
    { key: "day", hint: "The day the sample was collected", quiet: true },
    {
      key: "resultIs",
      hint: "The value as a number, by the page's own decimal mark",
      quiet: true,
      rulesOnly: true,
    },
    {
      key: "lowIs",
      hint: "The low end as a number, by the page's own decimal mark",
      quiet: true,
      rulesOnly: true,
    },
    {
      key: "highIs",
      hint: "The high end as a number, by the page's own decimal mark",
      quiet: true,
      rulesOnly: true,
    },
  ],
  rows: "many",
  readRows: readLabReport,
  toDraft: ({ values }) => ({ ...values }),
};
