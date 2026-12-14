import type { ProblemReportSendInput } from "@caretook/data/domain";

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

/** What came of one try: `later` may go through next time; `blocked`, nothing else gets through now either. */
type Try = "sent" | "refused" | "later" | "blocked";

/** One try at `report`, its entry on the device (if it is `kept`) settled by the answer. Holds the report's lock. */
const trySend = async (
  userId: string,
  { id, message, details, picture }: Report,
  kept: boolean,
): Promise<Try> => {
  if (!navigator.onLine) return "blocked";
  const attempt = nextAttempt(userId, id);
  try {
    await rpc.problemReports.send(
      { id, attempt, message, details, picture },
      {
        context: { forUser: userId },
        signal: AbortSignal.timeout(picture === undefined ? WORDS_ANSWER_MS : PICTURE_ANSWER_MS),
      },
    );
    discardReport(userId, id);
    return "sent";
  } catch (error) {
    const refused = refusalCode(error);
    if (refused === null) return isNetworkError(error) || asksToWait(error) ? "blocked" : "later";
    console.warn(`Problem report ${id} was refused (${refused})`);
    if (kept) updateReport(userId, id, { refused });
    return "refused";
  }
};

/** One report's sends take turns across tabs: a run and the sheet never send it at once. */
const inReportsTurn = <T>(id: string, work: () => Promise<T>) => oneAtATime(`caretook-report:${id}`, work);

/** Send `userId`'s report, kept on the device first unless it has a picture. Never rejects for a failed send. */
export const sendReport = async (userId: string, report: Report): Promise<SendOutcome> => {
  const kept = report.picture === undefined && keepReport(userId, report);
  const outcome = await inReportsTurn(report.id, () => trySend(userId, report, kept));
  if (outcome === "sent" || outcome === "refused") return outcome;
  return kept ? "waiting" : "unreachable";
};

/** One pass over `userId`'s waiting reports; it stops when nothing gets through. */
const sendEach = async (userId: string) => {
  for (const { id } of waitingReports(userId)) {
    const outcome = await inReportsTurn(id, async () => {
      // Read again: sent, discarded or wiped while this waited its turn.
      const report = readReport(userId, id);
      return report && report.refused === undefined ? trySend(userId, report, true) : null;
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
