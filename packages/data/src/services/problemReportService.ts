import type { Tx } from "../db";
import type { ProblemReportSendInput } from "../domain/admin/problemReportRules";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { asc, eq, sql } from "drizzle-orm";
import { dbMayFail, txOrDb, withTransaction } from "../db";
import { problemReportSchema as report } from "../db/schema";
import { PROBLEM_PICTURE_MAX_BYTES, problemReportSendZSchema } from "../domain/admin/problemReportRules";
import { isError, newError } from "../errors";
import { isSystemUser, rejectError } from "../permissions";
import { linkSubkey } from "../utils/linkToken";
import { sealWith } from "../utils/seal";
import { invalid } from "./invalid";

// Problem reports, from the person's side: sending one, and their own for
// "Download my data". Not a model service: the table is the system's only, so
// the queries are direct and name their columns. Nothing here logs or returns
// a report's words, but `own` to its sender.

/**
 * Queues the team's email for a report in `tx`; returns the outbox row's id.
 * It is handed the report's id only, so the email can hold nothing else.
 */
export type ProblemReportMailer = (report: { id: string }, tx: Tx) => Promise<{ id: string } | AppError>;

/** The signed-in person asking, or the refusal: the system sends and owns no reports. */
const personOf = ({ authUser }: ServiceContext) =>
  authUser && !isSystemUser(authUser) ? authUser : rejectError(authUser);

const isJpeg = (bytes: Buffer) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

/**
 * `picture` (a JPEG's base64) sealed for report `id`, or why it's refused:
 * too large, not a JPEG, or no key here (never stored open).
 */
const sealPicture = (picture: string, id: string) => {
  const bytes = Buffer.from(picture, "base64");
  if (bytes.length > PROBLEM_PICTURE_MAX_BYTES)
    return newError({ code: "problemReportService:pictureTooLarge" });
  if (!isJpeg(bytes))
    return invalid("problemReportService:invalid", [{ path: ["picture"], message: "Not a JPEG" }]);
  const key = linkSubkey("problem-report-picture");
  if (!key) return newError({ code: "problemReportService:pictureUnavailable" });
  return sealWith(key, picture, id);
};

/**
 * The signed-in person sends a report: stored, and the team's email queued,
 * in one transaction. A later try at the same report (a lost answer) replaces
 * what was stored while it is still new, so a picture removed since is gone,
 * and queues nothing. A try that isn't later (held up on the way), or any once
 * staff have moved it on, changes nothing. All answer as sent. An id another
 * person used is refused. Call `deliverSoon(queued)` after it returns (the
 * transaction has committed).
 */
export const send = async (
  ctx: ServiceContext,
  input: ProblemReportSendInput,
  { mail }: { mail: ProblemReportMailer },
) => {
  const person = personOf(ctx);
  if (isError(person)) return person;
  const parsed = problemReportSendZSchema.safeParse(input);
  if (!parsed.success) return invalid("problemReportService:invalid", parsed.error);
  const { id, attempt, message, details, picture } = parsed.data;
  const pictureSealed = picture === undefined ? null : sealPicture(picture, id);
  if (isError(pictureSealed)) return pictureSealed;
  const content = { attempt, message, details, pictureSealed, updatedBy: person.id };

  return withTransaction(async (tx): Promise<{ id: string; queued: string[] } | AppError> => {
    const inserted = await dbMayFail(
      () =>
        tx
          .insert(report)
          .values({ id, userId: person.id, ...content, createdBy: person.id })
          .onConflictDoNothing({ target: report.id })
          .returning({ id: report.id }),
      "problemReportService:query",
    );
    if (isError(inserted)) return inserted;
    if (inserted.length) {
      const queued = await mail({ id }, tx);
      return isError(queued) ? queued : { id, queued: [queued.id] };
    }

    // Locked, so neither staff nor another try can change it between this read and the write.
    const stored = await dbMayFail(
      () =>
        tx
          .select({ userId: report.userId, status: report.status, attempt: report.attempt })
          .from(report)
          .where(eq(report.id, id))
          .for("update"),
      "problemReportService:query",
    );
    if (isError(stored)) return stored;
    if (stored[0]?.userId !== person.id)
      return invalid("problemReportService:invalid", [{ path: ["id"], message: "Already used" }]);
    if (stored[0].status === "new" && attempt > stored[0].attempt) {
      const replaced = await dbMayFail(
        () => tx.update(report).set(content).where(eq(report.id, id)),
        "problemReportService:query",
      );
      if (isError(replaced)) return replaced;
    }
    return { id, queued: [] };
  }, ctx);
};

/** The signed-in person's own reports, oldest first: whether each has a picture, never the picture. */
export const own = async (ctx: ServiceContext) => {
  const person = personOf(ctx);
  if (isError(person)) return person;
  return dbMayFail(
    () =>
      txOrDb(ctx.tx)
        .select({
          id: report.id,
          message: report.message,
          details: report.details,
          hasPicture: sql<boolean>`${report.pictureSealed} IS NOT NULL`,
          status: report.status,
          createdAt: report.createdAt,
          updatedAt: report.updatedAt,
          closedAt: report.closedAt,
        })
        .from(report)
        .where(eq(report.userId, person.id))
        .orderBy(asc(report.createdAt), asc(report.id)),
    "problemReportService:query",
  );
};
