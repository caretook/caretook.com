import { pageCountService, usageReportService } from "@caretook/data";
import { USAGE_REPORT_DAYS } from "@caretook/data/domain";
import { z } from "zod";
import { unwrap } from "../errors";
import { staffProcedure } from "../procedures";

// `admin.usage.*`: the usage and website reports every staff member reads on
// /admin/usage (`usage.read`). Counts only, never one person's activity; a
// listing, so not audited.

export const usageAdmin = {
  /** People, groups, events, pages and Jot's funnel over the last `days` UTC days. */
  summary: staffProcedure("usage.read")
    .input(z.strictObject({ days: z.literal(USAGE_REPORT_DAYS) }))
    .handler(async ({ context, input }) => unwrap(await usageReportService.summary(context, input))),

  /** Views and arrivals of the public pages over the last `days` UTC days. */
  website: staffProcedure("usage.read")
    .input(z.strictObject({ days: z.literal(USAGE_REPORT_DAYS) }))
    .handler(async ({ context, input }) => unwrap(await pageCountService.summary(context, input))),
};
