/** What a file is kept as: a document is one of the two, whatever else is in it. */
export type FileKind = "labResults" | "paperwork";

/** The fewest results a clear lab report has. */
const CLEAR_REPORT = 3;

/**
 * What a file put into Jot is, by what each reader weighs in it: `labs`, the results read whole (`weighLabs`),
 * `medicines`, how much of a medication list it is (`weighList`), `paper`, how much of a visit's paper
 * (`weighPaper`). A lab report is a very particular document: at least three results, more of them than of
 * medicines, under no heading of a visit's paper. Anything else is Paperwork, a visit report with a few results
 * in it too. The person can read it another way.
 */
export const fileKind = ({
  labs,
  medicines,
  paper,
}: {
  labs: number;
  medicines: number;
  paper: number;
}): FileKind => (labs >= CLEAR_REPORT && labs > medicines && paper === 0 ? "labResults" : "paperwork");
