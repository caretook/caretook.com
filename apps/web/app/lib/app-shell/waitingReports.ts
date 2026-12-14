import type { ProblemReportSendInput } from "@caretook/data/domain";
import { readItem, writeItem } from "../auth/storedItem";

// Problem reports waiting on the device (`sendReport.ts` sends them): each is
// its own entry in localStorage, named by person and report, so two tabs never
// write over each other. Words and details only, never a picture. One the
// server refused stays, with its code, until the person sends it again or
// discards it; a sign-out, anyone else's sign-in and the kept changes' limit
// delete them all (lib/auth/keptChanges.ts). Light: the layout loads it.

/** A report's words and details: all of it that may wait on the device. */
export type ReportWords = Pick<ProblemReportSendInput, "id" | "message" | "details">;

export type WaitingReport = ReportWords & {
  /** The last try at sending it; 0 before the first. */
  attempt: number;
  /** When it was written (ms). */
  at: number;
  /** The server's refusal code, once refused: it isn't sent again by itself. */
  refused?: string;
};

const PREFIX = "caretook:report-pending:";
const keyOf = (userId: string, id: string) => `${PREFIX}${userId}:${id}`;

const parse = (raw: string | null): WaitingReport | null => {
  try {
    return raw === null ? null : (JSON.parse(raw) as WaitingReport | null);
  } catch {
    return null;
  }
};

/** `userId`'s kept report `id`, or null when it's gone. */
export const readReport = (userId: string, id: string) => parse(readItem(keyOf(userId, id)));

/** `userId`'s kept reports, refused ones too, oldest first. */
export const waitingReports = (userId: string): WaitingReport[] => {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(keyOf(userId, "")))
      .map((key) => parse(localStorage.getItem(key)))
      .filter((report) => report !== null)
      .sort((a, b) => a.at - b.at);
  } catch {
    return [];
  }
};

/** How many reports `userId` would lose by signing out, refused ones too. */
export const waitingReportCount = (userId: string) => waitingReports(userId).length;

/** Keep a report to send, no longer refused if it was; false when storage can't. */
export const keepReport = (userId: string, { id, message, details }: ReportWords): boolean => {
  const { attempt = 0, at = Date.now() } = readReport(userId, id) ?? {};
  const report: WaitingReport = { id, message, details, attempt, at };
  try {
    localStorage.setItem(keyOf(userId, id), JSON.stringify(report));
    return true;
  } catch {
    return false;
  }
};

/** Change a kept report; one that's gone (sent, discarded, signed out) stays gone. */
export const updateReport = (
  userId: string,
  id: string,
  change: Partial<Pick<WaitingReport, "attempt" | "refused">>,
) => {
  const report = readReport(userId, id);
  if (report) writeItem(keyOf(userId, id), JSON.stringify({ ...report, ...change }));
};

/** Delete `userId`'s kept report `id`. */
export const discardReport = (userId: string, id: string) => writeItem(keyOf(userId, id), null);

/** Delete everyone's kept reports from this device (sign-out). */
export const forgetReports = () => {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  } catch {
    // Nothing stored.
  }
};
