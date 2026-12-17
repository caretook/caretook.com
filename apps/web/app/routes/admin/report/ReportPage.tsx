import type { ProblemReportStatus } from "@caretook/data/domain";
import type { ReportActionResult, ReportData } from "./reportData";

import { PROBLEM_REPORT_STATUSES } from "@caretook/data/domain";
import { useState } from "react";
import { Link, useFetcher } from "react-router";
import { BackLink, Button, ChoiceGroup, LINK, Message } from "~/components/ui";
import { JPEG_DATA_URL } from "~/lib/documents/documentFile";
import { mailtoHref } from "~/lib/providers/contactActions";
import { adminTime } from "../accountDisplay";
import { AdminCard } from "../AdminCard";
import { adminUrls } from "../adminUrls";
import { REPORT_STATUS_LABEL } from "../reports/reportSearch";
import { pictureOf, statusOf } from "./reportData";

// /admin/reports/:reportId: who sent it and when, and whether they said we
// may email them about it (if not, the server sends the address masked, and
// there is no mailto: their account's page is the way to them), their words as plain text
// with their line breaks, the technical details that went with it, the
// status control, and, when one came, a "Show picture" that asks for it:
// the picture is never part of the page's own load.

const STATUS_OPTIONS = PROBLEM_REPORT_STATUSES.map((value) => ({ value, label: REPORT_STATUS_LABEL[value] }));

export function ReportPage({ report }: { report: ReportData }) {
  const { sender, details } = report;
  return (
    <>
      <BackLink to={adminUrls.reports()} label="All reports" />
      <AdminCard id="report" level={1} title="Problem report" data-report={report.id}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted">From</dt>
          <dd className="break-all">
            <Link to={adminUrls.user(sender.id)} className={LINK}>
              {sender.name || sender.email}
            </Link>{" "}
            (
            {report.mayEmail ? (
              <a href={mailtoHref(sender.email) ?? undefined} className={LINK}>
                {sender.email}
              </a>
            ) : (
              sender.email
            )}
            )
          </dd>
          <dt className="text-muted">Email</dt>
          <dd data-report-may-email={report.mayEmail ? "yes" : "no"}>
            {report.mayEmail ? "Open to an email about this problem" : "Didn't ask to be emailed"}
          </dd>
          <dt className="text-muted">Sent</dt>
          <dd>{adminTime(report.createdAt)}</dd>
        </dl>
        <p className="whitespace-pre-wrap break-words" data-report-message="">
          {report.message}
        </p>
        <StatusControl saved={report.status} />
      </AdminCard>
      <AdminCard id="report-details" titleSize="base" title="Details">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm" data-report-details="">
          <dt className="text-muted">App version</dt>
          <dd>{details.appVersion}</dd>
          <dt className="text-muted">Screen</dt>
          <dd>{details.screen}</dd>
          <dt className="text-muted">Browser</dt>
          <dd>{details.browser ?? "Unknown"}</dd>
          <dt className="text-muted">System</dt>
          <dd>{details.os ?? "Unknown"}</dd>
          <dt className="text-muted">Online</dt>
          <dd>{details.online ? "Yes" : "No"}</dd>
          <dt className="text-muted">Sync</dt>
          <dd>
            {details.sync.state}, {details.sync.waiting} waiting
          </dd>
          <dt className="text-muted">Recent errors</dt>
          <dd className="break-all">{details.errorCodes.length ? details.errorCodes.join(", ") : "None"}</dd>
        </dl>
      </AdminCard>
      {report.hasPicture && <PictureSection />}
    </>
  );
}

/** The report's status, saved as it is picked. */
function StatusControl({ saved }: { saved: ProblemReportStatus }) {
  const fetcher = useFetcher<ReportActionResult>();
  const [answer, setAnswer] = useState(fetcher.data);
  const [status, setStatus] = useState(saved);
  // The last status saved, which a later refusal leaves as it is.
  if (fetcher.data !== answer) {
    setAnswer(fetcher.data);
    setStatus(statusOf(fetcher.data) ?? status);
  }
  const idle = fetcher.state === "idle";
  return (
    <>
      <ChoiceGroup
        label="Status"
        name="status"
        options={STATUS_OPTIONS}
        value={status}
        disabled={!idle}
        onChange={(picked) =>
          void fetcher.submit({ intent: "setStatus", status: picked }, { method: "post" })
        }
      />
      {idle && fetcher.data && !fetcher.data.ok && <Message tone="error">{fetcher.data.error}</Message>}
    </>
  );
}

function PictureSection() {
  const fetcher = useFetcher<ReportActionResult>();
  const data = fetcher.state === "idle" ? fetcher.data : undefined;
  const picture = pictureOf(data);
  return (
    <AdminCard id="report-picture" titleSize="base" title="Picture" data-report-picture="">
      {picture ? (
        <img
          src={`${JPEG_DATA_URL}${picture}`}
          alt="What the sender attached"
          className="rounded-box max-w-full"
        />
      ) : (
        <>
          <p className="text-muted text-sm">
            It may show care information. Opening it is recorded in the audit log.
          </p>
          <div>
            <Button
              busy={fetcher.state !== "idle"}
              busyLabel="Opening…"
              onClick={() => void fetcher.submit({ intent: "picture" }, { method: "post" })}
            >
              Show picture
            </Button>
          </div>
          {data && !data.ok && <Message tone="error">{data.error}</Message>}
        </>
      )}
    </AdminCard>
  );
}
