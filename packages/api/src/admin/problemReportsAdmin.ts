import { problemReportStaffService } from "@caretook/data";
import { problemReportListZSchema, problemReportStatusZSchema } from "@caretook/data/domain";
import { iso } from "../dto";
import { unwrap } from "../errors";
import { staffProcedure } from "../procedures";

// `admin.problemReports.*`: the problem reports people send from inside the
// app, for Caretook staff (`problemReports.handle`: admin and support). A
// report can show care information, so the list holds who sent each and
// whether it has a picture, never its words, and an address masked unless the
// sender said they may be emailed (`mayEmail`); opening a report and opening its
// picture are each recorded in the audit log by the service.

type Dated = { createdAt: string; updatedAt: string; closedAt: string | null };

const dates = ({ createdAt, updatedAt, closedAt }: Dated) => ({
  createdAt: iso(createdAt),
  updatedAt: iso(updatedAt),
  closedAt: closedAt === null ? null : iso(closedAt),
});

const reportIdZSchema = problemReportStatusZSchema.pick({ id: true });

export const problemReportsAdmin = {
  /** One page of the reports at a status, newest first, and how many there are. */
  list: staffProcedure("problemReports.handle")
    .input(problemReportListZSchema)
    .handler(async ({ context, input }) => {
      const res = unwrap(await problemReportStaffService.list(context, input));
      return {
        count: res.count,
        page: res.page,
        pageSize: res.pageSize,
        reports: res.data.map(({ id, sender, mayEmail, hasPicture, status, ...rest }) => ({
          id,
          sender,
          mayEmail,
          hasPicture,
          status,
          ...dates(rest),
        })),
      };
    }),

  /** One report with its words and details (recorded in the audit log). */
  open: staffProcedure("problemReports.handle")
    .input(reportIdZSchema)
    .handler(async ({ context, input }) => {
      const { id, sender, mayEmail, message, details, hasPicture, status, ...rest } = unwrap(
        await problemReportStaffService.open(context, input.id),
      );
      return { id, sender, mayEmail, message, details, hasPicture, status, ...dates(rest) };
    }),

  /** A report's picture as its JPEG's base64 (recorded in the audit log). */
  picture: staffProcedure("problemReports.handle")
    .input(reportIdZSchema)
    .handler(async ({ context, input }) =>
      unwrap(await problemReportStaffService.picture(context, input.id)),
    ),

  /** Move a report to a status. */
  setStatus: staffProcedure("problemReports.handle")
    .input(problemReportStatusZSchema)
    .handler(async ({ context, input }) => {
      const { id, status, closedAt } = unwrap(await problemReportStaffService.setStatus(context, input));
      return { id, status, closedAt: closedAt === null ? null : iso(closedAt) };
    }),
};
