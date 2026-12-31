import type { ContactField, DrugNames, PaperRead, ScanRow, ScanText } from "@caretook/data/domain";
import type { medicationReaders } from "../medications/medicationReaders";
import type { Still } from "../scan/readStill";

import { contactReader } from "../providers/contactReader";
import { fitContacts } from "../providers/scannedContacts";

// What a paper's words say, by the readers of a paper: the same where the screen runs and in a worker.

/** A read paper sorted: its medicines and what else it says, and the people and places it names. */
export type PaperSorted = { read: PaperRead; named: ScanRow<ContactField>[] };

/** What a paper's reader is built from, all of it plain data. */
export type PaperSources = Pick<Parameters<typeof medicationReaders>[0], "passes" | "ask"> & {
  names: Omit<DrugNames, "mayBe">;
};

/** What the worker is sent, and what it answers. */
export type PaperToSort = { still: Pick<Still, "text" | "photo">; sources: PaperSources };

export const paperSorted = (
  { text, photo }: PaperToSort["still"],
  paperOf: (text: ScanText) => PaperRead,
): PaperSorted => ({
  // A photo's rows were seen, not typed: the paper's reader weighs them so.
  read: paperOf(photo ? { ...text, seen: true } : text),
  named: fitContacts(contactReader.target.readRows(text) as ScanRow<ContactField>[]),
});
