import type { ProblemReportSendInput } from "@caretook/data/domain";

import { ORPCError } from "@orpc/client";
import { asksToWait, oneAtATime, refusalCode } from "../core/outboxRules";
import { rpc } from "../core/rpc";
import { isNetworkError } from "../sync/networkError";
import { discardReport, keepReport, readReport, updateReport, waitingReports } from "./waitingReports";

// Sending problem reports. One without a picture is kept on the device first
// (`waitingReports.ts`), so a lost connection, a closed app or a server fault
// never loses its words: it goes when the app next opens or comes back online.
// One with a picture is never kept. What waits and what is over: the outboxes'
// shared rule (`outboxRules.ts`). Logs name the report's id, never its words,
// details or picture.

/** A report as the sheet hands it over: its `attempt` is counted here. */
export type Report = Omit<ProblemReportSendInput, "attempt">;

/**
 * - `sent`: the server has it.
 * - `waiting`: kept on the device; it goes by itself later.
 * - `unreachable`: not sent now and not kept (it has a picture, or storage
 *   refused it): the caller still holds it, to try again with the same id.
 * - `refused`: the server won't take it as it is. Kept, without a picture.
 */
export type SendOutcome = "sent" | "waiting" | "unreachable" | "refused";

/** How long a send may go unanswered, so one lost on the way never holds up the next: words, and with a picture. */
const WORDS_ANSWER_MS = 20_000;
const PICTURE_ANSWER_MS = 120_000;

/** Each report's last try from this page: a picture's tries have no entry on the device to count them. */
const tries = new Map<string, number>();

/** The report's next try: higher than any before it, so the server keeps the latest. Raised before each send. */
const nextAttempt = (userId: string, id: string) => {
  const attempt = Math.max(readReport(userId, id)?.attempt ?? 0, tries.get(id) ?? 0) + 1;
  tries.set(id, attempt);
  updateReport(userId, id, { attempt });
  return attempt;
};

/** A failed try for the log: its code and status, or its name. Never its message or data, which may quote the report. */
const faultOf = (error: unknown) => {
  if (error instanceof ORPCError) return `${String(error.code)}, ${error.status}`;
  return error instanceof Error ? error.name : "unknown";
};

/** What came of one try: `later` may go through next time; `blocked`, nothing else gets through now either. */
type Try = "sent" | "refused" | "later" | "blocked";

/**
 * One try at `report`. The answer settles its entry on the device, unless that
 * is no longer `version`: newer words kept meanwhile have their own turn.
 * Holds the report's lock.
 */
const trySend = async (
  userId: string,
  { id, message, details, picture, mayEmail }: Report,
  kept: boolean,
  version: string | undefined,
): Promise<Try> => {
  const unchanged = () => readReport(userId, id)?.version === version;
  if (!navigator.onLine) return "blocked";
  const attempt = nextAttempt(userId, id);
  try {
    await rpc.problemReports.send(
      { id, attempt, message, details, picture, mayEmail },
      {
        context: { forUser: userId },
        signal: AbortSignal.timeout(picture === undefined ? WORDS_ANSWER_MS : PICTURE_ANSWER_MS),
      },
    );
    if (unchanged()) discardReport(userId, id);
    return "sent";
  } catch (error) {
    const refused = refusalCode(error);
    if (refused === null) {
      console.warn(`Problem report ${id} wasn't sent (${faultOf(error)})`);
      return isNetworkError(error) || asksToWait(error) ? "blocked" : "later";
    }
    console.warn(`Problem report ${id} was refused (${refused})`);
    if (kept && unchanged()) updateReport(userId, id, { refused });
    return "refused";
  }
};

/** One report's sends take turns across tabs: a run and the sheet never send it at once. */
const inReportsTurn = <T>(id: string, work: () => Promise<T>) => oneAtATime(`caretook-report:${id}`, work);

/** Send `userId`'s report, kept on the device first unless it has a picture. Never rejects for a failed send. */
export const sendReport = async (userId: string, report: Report): Promise<SendOutcome> => {
  const { id, picture } = report;
  // Before its turn, so closing the app meanwhile loses nothing; with the last
  // try, so a picture sent before and now removed is replaced later too.
  const kept = picture === undefined && keepReport(userId, report, tries.get(id) ?? 0);
  const version = readReport(userId, id)?.version;
  return inReportsTurn(id, async () => {
    const outcome = await trySend(userId, report, kept, version);
    if (outcome === "sent" || outcome === "refused") return outcome;
    // Read again: a sign-out may have deleted it, or a run sent it or had it refused.
    const entry = readReport(userId, id);
    return kept && entry && entry.refused === undefined ? "waiting" : "unreachable";
  });
};

/** One pass over `userId`'s waiting reports; it stops when nothing gets through. */
const sendEach = async (userId: string) => {
  for (const { id } of waitingReports(userId)) {
    const outcome = await inReportsTurn(id, async () => {
      // Read again: sent, discarded or wiped while this waited its turn.
      const report = readReport(userId, id);
      return report && report.refused === undefined ? trySend(userId, report, true, report.version) : null;
    });
    if (outcome === "blocked") return;
  }
};

/**
 * Send each of `userId`'s waiting reports once, oldest first, one run at a
 * time across this device's tabs. Refused ones stay where they are.
 */
export const sendWaiting = (userId: string): Promise<void> =>
  oneAtATime("caretook-reports", () => sendEach(userId));
