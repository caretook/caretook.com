import type { PaperField, PaperRead, ScanRow } from "@caretook/data/domain";
import type { MedicationRow } from "../medications/medications.sync";
import type { PagesRead } from "../scan/scanFound";
import type { ReviewRow } from "../scan/reviewRows";
import type { SyncDb } from "../sync";
import type { DeviceRow, timelineEntries } from "../sync/schema";
import type { TagRow } from "../tags/tags.sync";
import type { PaperStill } from "./readPaper";
import type { PaperAct, PaperMedication, PaperRow } from "./paperRows";

import { medicationsQuery, toMedications } from "../medications/medications.sync";
import { pagesOf } from "../scan/readStill";
import { tagsQuery } from "../tags/tags.sync";
import { readRows } from "../timeline/timeline.sync";
import { paperActs } from "./paperRows";

// A paper on its way into its check: what was read of it, and what the group has at that moment. The check's
// own field `which` (the medication a row means, where several current ones share its name) is no value of the
// paper: it is the person's pick.

/** A check row's fields: the paper's, and the person's pick of a medication. */
export type CheckField = PaperField | "which";
export type CheckValues = Partial<Record<CheckField, string>>;

/** A paper as its check takes it. `read`: null where no file gave words (the paper is kept all the same). */
export type PaperChecked = {
  files: readonly File[];
  read: PaperRead | null;
  pages?: PagesRead;
  /** Photos kept without being read (the website reads none), and files that gave no words. */
  unread: number;
  failed: number;
  /** The group's medications, stopped ones too. */
  medications: readonly (PaperMedication & { title: string })[];
  /** When each medication already has a given dose. */
  given: Readonly<Record<string, readonly string[]>>;
  tags: readonly { id: string; name: string }[];
};

/** The medication a dose's details name, however the device holds them (as text, or read already). */
const medicationOf = (details: unknown): string | null => {
  try {
    const held: unknown = typeof details === "string" ? JSON.parse(details) : details;
    const id = (held as { medicationId?: unknown } | null)?.medicationId;
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
};

/** What the group has now, beside what was read of a paper's `files`. */
export async function paperChecked(
  db: SyncDb,
  groupId: string,
  files: readonly File[],
  { still, unread, failed }: PaperStill,
  paperOf: (text: NonNullable<PaperStill["still"]>["text"]) => PaperRead,
): Promise<PaperChecked> {
  const [medications, doses, tags] = await Promise.all([
    readRows<MedicationRow>(db, medicationsQuery(groupId)),
    // Every given dose of the group's: its medication is in its details.
    readRows<DeviceRow<typeof timelineEntries, "occurred_at" | "details">>(db, {
      sql: `SELECT occurred_at, details FROM timeline_entry
            WHERE group_id = ? AND kind = 'dose' AND deleted_at IS NULL
              AND json_extract(details, '$.status') = 'given'`,
      params: [groupId],
    }),
    readRows<TagRow>(db, tagsQuery(groupId)),
  ]);
  const given: Record<string, string[]> = {};
  for (const { occurred_at: at, details } of doses) {
    const id = medicationOf(details);
    if (id && at) (given[id] ??= []).push(new Date(at).toISOString());
  }
  const pages = still ? pagesOf(still.text) : undefined;
  return {
    files,
    read: still ? paperOf(still.photo ? { ...still.text, seen: true } : still.text) : null,
    ...(pages && { pages }),
    unread,
    failed,
    medications: toMedications(medications).map(({ id, name, strength, directions, status }) => ({
      id,
      name,
      strength,
      directions,
      status,
      title: [name, strength].filter(Boolean).join(" "),
    })),
    given,
    tags: tags.map(({ id, name }) => ({ id, name: name ?? "" })),
  };
}

const asPaperRow = ({ values, source }: { values: CheckValues; source: string }): PaperRow => ({
  values,
  source,
});

/** The medication each row's `which` picks, by the row's place. */
const picksOf = (rows: readonly { values: CheckValues }[]) =>
  new Map(rows.flatMap(({ values }, at) => (values.which ? [[at, values.which] as const] : [])));

/** Every row's act as the rows stand (`paperActs`), their picks taken. */
export const actsOf = (
  rows: readonly { values: CheckValues; source: string }[],
  medications: readonly PaperMedication[],
): PaperAct[] => paperActs(rows.map(asPaperRow), medications, picksOf(rows));

/** A home row's act by itself: what the group has decides it, no other row does. */
export const homeAct = (values: CheckValues, medications: readonly PaperMedication[]): PaperAct | null =>
  values.part === "given"
    ? null
    : (paperActs([{ values, source: "" }], medications, picksOf([{ values }]))[0] ?? null);

/** An act that changes what the group has, or can't yet say which of it: never the app's to tick. */
export const actsOnGroup = (act: PaperAct | null) =>
  act?.act === "stop" || act?.act === "change" || act?.act === "pick";

/**
 * The paper's rows as the check opens with them. A row that would stop or change a medication of the group's
 * is in doubt by the row (unticked, counted as needing a look, passed over by "Tick all"); one whose name
 * several current medications share waits for the person's pick (`which`).
 */
export function checkRows(
  found: readonly ScanRow<PaperField>[],
  medications: readonly PaperMedication[],
): ScanRow<CheckField>[] {
  return found.map((row): ScanRow<CheckField> => {
    const act = homeAct(row.reading.values, medications);
    if (!actsOnGroup(act)) return row;
    if (act?.act === "pick")
      return {
        ...row,
        reading: { ...row.reading, unsure: [...row.reading.unsure, "which"] },
        doubt: row.doubt ?? "unsure",
        ...(!row.doubt && { byField: true as const }),
      };
    // Not by a field: nothing typed answers it, only the person's own tick or their look (Done).
    const { byField: _, ...rest } = row;
    return { ...rest, doubt: "unsure" };
  });
}

/** What a ticked row is saved by: its place among the rows, its act and its values. */
export const tickedOf = <Row extends Pick<ReviewRow<CheckField>, "id" | "values" | "unsure" | "source">>(
  ticked: readonly Row[],
  all: readonly Row[],
  medications: readonly PaperMedication[],
) => {
  const acts = actsOf(all, medications);
  return ticked.flatMap((row) => {
    const at = all.findIndex((one) => one.id === row.id);
    const act = acts[at];
    return act ? [{ key: at, act, row }] : [];
  });
};
