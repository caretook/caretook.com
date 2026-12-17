import type { Tx } from "../db";
import type { AuditAction, AuditChanges } from "../db/schema";
import type { ProblemReportListInput, ProblemReportStatusInput } from "../domain/admin/problemReportRules";
import type { ServiceContext } from "./types";

import { count, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { SYSTEM_USER } from "../constants";
import { dbMayFail, txOrDb, withTransaction } from "../db";
import { auditChanges, problemReportSchema as report, userSchema } from "../db/schema";
import {
  maskEmail,
  maskName,
  problemReportListZSchema,
  problemReportStatusZSchema,
} from "../domain/admin/problemReportRules";
import { isError, newError } from "../errors";
import * as adminAuditService from "./adminAuditService";
import { invalid } from "./invalid";
import { hasPicture, openReportPicture } from "./problemReportPicture";
import { auditActorId, staffRefusal } from "./staffAccess";

// Problem reports, from the staff's side (`problemReports.handle`): a page of
// them, one opened, its picture opened, and its status. Not a model service:
// the table is the system's only, so the queries are direct, after the
// capability check, and name their columns. A report can show health
// information, so the list never holds its words, and opening a report or its
// picture is audited first, each on its own. An entry names the report's id,
// its sender and statuses, never words. A sender who didn't say they may be
// emailed reaches staff masked (`shownSender`): the full address never leaves
// the server; their account's own page is the audited way to it.

/** Reports per page. */
const PAGE_SIZE = 50;

const notFound = () => newError({ code: "problemReportStaffService:notFound" });

/** A report's sender as read: the account, its address or the one a demo reset kept, and the tick. */
const sender = {
  sender: { id: userSchema.id, name: userSchema.name, email: userSchema.email },
  keptEmail: report.keptEmail,
  mayEmail: report.mayEmail,
};

/**
 * A row's sender as staff see it: the full address only when they may email
 * it; otherwise masked, and so is a name that gives it away.
 */
const shownSender = <
  R extends {
    sender: { id: string; name: string | null; email: string };
    keptEmail: string | null;
    mayEmail: boolean;
  },
>({
  sender: { id, name, email: accountEmail },
  keptEmail,
  mayEmail,
  ...rest
}: R) => {
  const email = keptEmail ?? accountEmail;
  return {
    ...rest,
    mayEmail,
    sender: mayEmail
      ? { id, name, email }
      : { id, name: name === null ? null : maskName(name, email), email: maskEmail(email) },
  };
};

/** One audit entry about a report: its sender as the target, its id, and `changes`. */
const audit = (
  ctx: ServiceContext,
  tx: Tx | undefined,
  action: Extract<AuditAction, `problemReport.${string}`>,
  { id, userId }: { id: string; userId: string },
  changes: AuditChanges = {},
) =>
  adminAuditService.record(tx, {
    actorId: auditActorId(ctx),
    action,
    targetUserId: userId,
    changes: { ...auditChanges(null, { reportId: id }, ["reportId"]), ...changes },
  });

/**
 * Staff: the reports at `status`, newest first, 50 a page, with how many
 * there are. Who sent each and whether it has a picture, never its words.
 */
export const list = async (ctx: ServiceContext, input: ProblemReportListInput) => {
  const refused = staffRefusal(ctx, "problemReports.handle");
  if (refused) return refused;
  const parsed = problemReportListZSchema.safeParse(input);
  if (!parsed.success) return invalid("problemReportStaffService:invalid", parsed.error);
  const { status, page } = parsed.data;
  const db = txOrDb(ctx.tx);
  const rows = await dbMayFail(
    () =>
      db
        .select({
          id: report.id,
          ...sender,
          hasPicture,
          status: report.status,
          createdAt: report.createdAt,
          updatedAt: report.updatedAt,
          closedAt: report.closedAt,
        })
        .from(report)
        .innerJoin(userSchema, eq(userSchema.id, report.userId))
        .where(eq(report.status, status))
        .orderBy(desc(report.createdAt), desc(report.id))
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE),
    "problemReportService:query",
  );
  if (isError(rows)) return rows;
  const total = await dbMayFail(
    () => db.select({ count: count() }).from(report).where(eq(report.status, status)),
    "problemReportService:query",
  );
  if (isError(total)) return total;
  return { count: total[0]?.count ?? 0, page, pageSize: PAGE_SIZE, data: rows.map(shownSender) };
};

/**
 * Staff: one report, its words and details included, and whether it has a
 * picture. Records `problemReport.view`, awaited, so the entry exists before
 * the answer (a failed write fails the read).
 */
export const open = async (ctx: ServiceContext, id: string) => {
  const refused = staffRefusal(ctx, "problemReports.handle");
  if (refused) return refused;
  if (!z.uuid().safeParse(id).success) return notFound();
  const rows = await dbMayFail(
    () =>
      txOrDb(ctx.tx)
        .select({
          id: report.id,
          ...sender,
          message: report.message,
          details: report.details,
          hasPicture,
          status: report.status,
          createdAt: report.createdAt,
          updatedAt: report.updatedAt,
          closedAt: report.closedAt,
        })
        .from(report)
        .innerJoin(userSchema, eq(userSchema.id, report.userId))
        .where(eq(report.id, id)),
    "problemReportService:query",
  );
  if (isError(rows)) return rows;
  const [found] = rows;
  if (!found) return notFound();
  const audited = await audit(ctx, undefined, "problemReport.view", {
    id: found.id,
    userId: found.sender.id,
  });
  return isError(audited) ? audited : shownSender(found);
};

/**
 * Staff: a report's picture, as its JPEG's base64. Records
 * `problemReport.viewPicture`, awaited, as `open` does its own.
 */
export const picture = async (ctx: ServiceContext, id: string) => {
  const refused = staffRefusal(ctx, "problemReports.handle");
  if (refused) return refused;
  if (!z.uuid().safeParse(id).success) return notFound();
  const rows = await dbMayFail(
    () =>
      txOrDb(ctx.tx)
        .select({ id: report.id, userId: report.userId, pictureSealed: report.pictureSealed })
        .from(report)
        .where(eq(report.id, id)),
    "problemReportService:query",
  );
  if (isError(rows)) return rows;
  const [found] = rows;
  if (!found) return notFound();
  if (found.pictureSealed === null) return newError({ code: "problemReportStaffService:noPicture" });
  // Sealed for the id as Postgres keeps it, which may not be how `id` is written.
  const jpeg = openReportPicture(found.pictureSealed, found.id);
  if (!jpeg) return newError({ code: "problemReportService:pictureUnavailable" });
  const audited = await audit(ctx, undefined, "problemReport.viewPicture", found);
  return isError(audited) ? audited : { picture: jpeg };
};

/**
 * Staff: move a report to `status`. Done sets its closing date, which starts
 * its keep time; anything else clears it. Records `problemReport.setStatus`
 * in the same transaction; the status it already has changes and records
 * nothing, and keeps the closing date.
 */
export const setStatus = async (ctx: ServiceContext, input: ProblemReportStatusInput) => {
  const refused = staffRefusal(ctx, "problemReports.handle");
  if (refused) return refused;
  const parsed = problemReportStatusZSchema.safeParse(input);
  if (!parsed.success) return invalid("problemReportStaffService:invalid", parsed.error);
  const { id, status } = parsed.data;
  return withTransaction(async (tx) => {
    const columns = { id: report.id, status: report.status, closedAt: report.closedAt };
    // Locked, so the status recorded as before is the one replaced.
    const rows = await dbMayFail(
      () =>
        tx
          .select({ ...columns, userId: report.userId })
          .from(report)
          .where(eq(report.id, id))
          .for("update"),
      "problemReportService:query",
    );
    if (isError(rows)) return rows;
    const [before] = rows;
    if (!before) return notFound();
    if (before.status === status) return { id: before.id, status, closedAt: before.closedAt };

    const updated = await dbMayFail(
      () =>
        tx
          .update(report)
          .set({
            status,
            closedAt: status === "done" ? sql`now()` : null,
            updatedBy: ctx.authUser?.id ?? SYSTEM_USER.id,
          })
          .where(eq(report.id, id))
          .returning(columns),
      "problemReportService:query",
    );
    if (isError(updated)) return updated;
    const [after] = updated;
    if (!after) return notFound();
    const recorded = await audit(
      ctx,
      tx,
      "problemReport.setStatus",
      before,
      auditChanges(before, after, ["status"]),
    );
    return isError(recorded) ? recorded : after;
  }, ctx);
};
