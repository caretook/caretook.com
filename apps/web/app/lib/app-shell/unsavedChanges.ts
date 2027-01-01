import type { Words } from "@caretook/data/i18n";
import type { Computed } from "../sync/deviceRow";
import type { DeviceRow, unsavedChanges } from "../sync/schema";

import { shellPages } from "@caretook/data/i18n";
import { messageText } from "../i18n/errorText";
import { activeWords } from "../i18n/useWords";

// "Changes not saved" (Settings): the records the uploader keeps for changes
// the server refused or set aside (`unsaved_change`, lib/sync/uploader.ts),
// as lines a caretaker can read. A set-aside line (`outcome` `set_aside`) has
// "Try again". Pure: the page's queries are ./unsavedChanges.sync.ts.

type Column = DeviceRow<typeof unsavedChanges>;

/** One `unsaved_change` row, as the device stores it (JSON columns as text). */
export type UnsavedRecord = Computed<{
  id: Column["id"];
  recordedAt: NonNullable<Column["recorded_at"]>;
  tableName: NonNullable<Column["table_name"]>;
  rowId: NonNullable<Column["row_id"]>;
  op: NonNullable<Column["op"]>;
  data: Column["data"];
  code: NonNullable<Column["code"]>;
  issues: Column["issues"];
  outcome: NonNullable<Column["outcome"]>;
  label: Column["label"];
  lineKey: NonNullable<Column["line_key"]>;
  /** The write it was sent in (its local transaction id); null when it went without one. */
  writeId: Column["write_id"];
  /** Its place among the records written with it (a write's op order); null on older records. */
  writeSeq: Column["write_seq"];
}>;

export type Issue = { path: string; message: string };

/**
 * One line on the page: every record for one row (a note's document and its
 * updates together), or every record of one multi-op write (`line_key`
 * `write:<id>`, B-294), newest first.
 */
export type UnsavedLine = {
  key: string;
  /** The records' ids, to dismiss them together. */
  ids: string[];
  /** How many records the line stands for. */
  count: number;
  /** The newest record's time. */
  recordedAt: string;
  /** The newest record's table (a note's update reads as its note); a write's: its first op's. */
  table: string;
  op: string;
  /** Why: the newest record that doesn't only answer `sync:writeRefused` (in a write, the op refused). */
  code: string;
  issues: Issue[];
  outcome: string;
  /** The newest label any of its records has; a write's: its first op's. */
  label: string | null;
};

type Unsaved = (typeof shellPages)["text"]["unsaved"];
type Kind = keyof Unsaved["changed"];
type Reason = Exclude<keyof Unsaved["reason"], "taken" | "takenBySomeone">;

/** What a table's rows are called in the sentences' keys; an unknown table's is "a change". */
const KINDS: Partial<Record<string, Kind>> = {
  timeline_entry: "entry",
  note_document: "note",
  note_update: "note",
  provider: "provider",
  timeline_entry_provider: "entryProvider",
  medication: "medication",
  medication_pass: "medicationTime",
  medication_condition: "medicationCondition",
  recipient_allergy: "allergy",
  recipient_condition: "condition",
  condition_manager: "conditionProvider",
  care_period: "carePeriod",
  care_recipient: "profile",
  todo: "todo",
  appointment_series: "repeatingEvent",
  timeline_entry_todo: "entryTodo",
  tag: "tag",
  record_tag: "recordTag",
  timeline_entry_member: "entryMember",
  timeline_entry_need: "entryNeed",
  group_role: "groupRole",
  appointment_series_role: "seriesRole",
  timeline_entry_event: "entryEvent",
  timeline_entry_medication: "entryMedication",
  printed_sheet: "printedSheet",
  provider_place: "providerPlace",
};

const parseIssues = (issues: string | null): Issue[] => {
  if (!issues) return [];
  try {
    const parsed: unknown = JSON.parse(issues);
    return Array.isArray(parsed)
      ? parsed.filter(
          (i): i is Issue => typeof i === "object" && i !== null && typeof (i as Issue).message === "string",
        )
      : [];
  } catch {
    return [];
  }
};

/** The ordinary causes whose code is the whole cause. */
const REASONS: Partial<Record<string, Reason>> = {
  "sync:failed": "failed",
  "permissions:unauthorized": "unauthorized",
  "todoService:completionOnly": "completionOnly",
  "todoService:badParent": "badParent",
  "todoService:openSubtasks": "openSubtasks",
  "todoService:repeatWithSubtasks": "repeatWithSubtasks",
  "todoService:claimDone": "claimDone",
  "todoService:notClaimed": "notClaimed",
  "sync:readOnlyTable": "readOnlyTable",
};

/** Why the server said no, for an ordinary cause; null for a code this page doesn't know. */
const reasonFor = (code: string, hasIssues: boolean): Reason | null => {
  const known = REASONS[code];
  if (known) return known;
  if (code.endsWith(":notFound")) return "notFound";
  if (code.endsWith(":immutable")) return "immutable";
  if (code.endsWith(":invalid")) return hasIssues ? "invalidBecause" : "invalid";
  return null;
};

/** The server's messages, in the words' language where the catalog knows them. */
const messages = (issues: Issue[], words: Words) =>
  issues.map((i) => messageText(i.message, words.language).replace(/\.$/, "")).join("; ");

/** Whether someone else already holds what a change asked for (`entryMemberService:taken`). */
const isTaken = (code: string) => code.endsWith(":taken");

/** "Alex Doe already has this": the holder is the server's issue with path `holder`, "Someone" without one. */
export const takenReason = (issues: readonly Issue[], words: Words = activeWords()) => {
  const t = words.of(shellPages);
  const holder = issues.find((i) => i.path === "holder")?.message.trim();
  return holder ? t("unsaved.reason.taken", { holder }) : t("unsaved.reason.takenBySomeone");
};

/** "Your change to the medication “Lisinopril” wasn't saved", or "… the medication …" without a label. */
const lead = (table: string, op: string, label: string | null, words: Words) => {
  const t = words.of(shellPages);
  const kind = KINDS[table];
  if (!kind) return t("unsaved.unknown");
  const did = op === "PUT" ? "added" : op === "DELETE" ? "removed" : "changed";
  return label ? t(`unsaved.named.${did}.${kind}`, { label }) : t(`unsaved.${did}.${kind}`);
};

/**
 * The sentence for a refused change: "Your change to the medication
 * “Lisinopril” wasn't saved: you can't edit in this group any more". A code
 * the page doesn't know names only the kind of thing and shows the server's
 * issue messages, if any.
 */
export const unsavedSentence = (
  r: {
    table: string;
    op: string;
    code: string;
    issues: Issue[];
    label: string | null;
  },
  words: Words = activeWords(),
): string => {
  const t = words.of(shellPages);
  const what = lead(r.table, r.op, r.label, words);
  if (isTaken(r.code)) return t("unsaved.because", { what, reason: takenReason(r.issues, words) });
  const problems = messages(r.issues, words);
  const known = reasonFor(r.code, r.issues.length > 0);
  const reason = known ? t(`unsaved.reason.${known}`, { problems }) : problems || t("unsaved.reason.refused");
  return t("unsaved.because", { what, reason });
};

/** Whether a line can be sent again: its newest record was set aside (a server fault), not refused. */
export const canTryAgain = (line: Pick<UnsavedLine, "outcome">) => line.outcome === "set_aside";

/** A multi-op write's line (the uploader's `write:<id>`); any other line is one row's. */
const isWriteLine = (key: string) => key.startsWith("write:");

/** Oldest first, a write's ops in their order: one recording shares one `recorded_at`. */
export const inWriteOrder = <R extends Pick<UnsavedRecord, "recordedAt" | "writeSeq" | "id">>(
  records: readonly R[],
): R[] =>
  [...records].sort((a, b) =>
    a.recordedAt !== b.recordedAt
      ? a.recordedAt < b.recordedAt
        ? -1
        : 1
      : (a.writeSeq ?? 0) - (b.writeSeq ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

/** The table a line reads as: a note's update is its note. */
const tableOf = (record: UnsavedRecord) =>
  record.tableName === "note_update" ? "note_document" : record.tableName;

/**
 * The records as the page's lines, newest first: one line per `lineKey`, with
 * a count. A write's line reads as its first op (its kind, label and op) and
 * gives the reason of the op the server refused, not the `sync:writeRefused`
 * its other ops answer.
 */
export const unsavedLines = (records: readonly UnsavedRecord[]): UnsavedLine[] => {
  const byKey = new Map<string, UnsavedRecord[]>();
  for (const record of inWriteOrder(records).reverse()) {
    const list = byKey.get(record.lineKey);
    if (list) list.push(record);
    else byKey.set(record.lineKey, [record]);
  }
  return [...byKey.entries()].map(([key, list]) => {
    const newest = list[0]!;
    const why = list.find((r) => r.code !== "sync:writeRefused") ?? newest;
    const write = isWriteLine(key) ? list.at(-1)! : null;
    return {
      key,
      ids: list.map((r) => r.id),
      count: list.length,
      recordedAt: newest.recordedAt,
      table: tableOf(write ?? newest),
      op: write ? write.op : list.length > 1 ? "PATCH" : newest.op,
      code: why.code,
      issues: parseIssues(why.issues),
      outcome: why.outcome,
      label: write ? write.label : (list.find((r) => r.label)?.label ?? null),
    };
  });
};
