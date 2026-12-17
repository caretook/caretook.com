import type { ProblemReportMailer } from "@caretook/data";

import { problemReportService } from "@caretook/data";
import { isDemoEnv } from "@caretook/data/deployedEnvs";
import { problemReportSendZSchema } from "@caretook/data/domain";
import { deliverSoon, getSupportEmail, notify } from "@caretook/notifications";
import { unwrap } from "../errors";
import { limitedProcedure } from "../procedures";

// `problemReports.*`: a signed-in person tells the team something broke. The
// team's email holds the report's id only (never its words, details or
// picture); see problemReportService in @caretook/data.

/** Queues `problemReport` to the support address in the report's transaction. */
const problemReportMailer = (): ProblemReportMailer => (report, tx) =>
  notify("problemReport", {
    to: getSupportEmail(),
    data: { reportId: report.id, demo: isDemoEnv(process.env.APP_ENV) },
    idempotencyKey: `problemReport:${report.id}`,
    tx,
  });

export const problemReports = {
  /** Send a report, or send it again (the same id replaces it while it is new): `{ ok: true }`. */
  send: limitedProcedure("problemReport")
    .input(problemReportSendZSchema)
    .handler(async ({ context, input }) => {
      const sent = unwrap(await problemReportService.send(context, input, { mail: problemReportMailer() }));
      deliverSoon(sent.queued);
      return { ok: true } as const;
    }),
};
