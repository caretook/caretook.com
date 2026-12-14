import type { ReportActionResult, ReportData } from "./reportData";

import { PROBLEM_REPORT_STATUSES } from "@caretook/data/domain";
import { Link, useFetcher } from "react-router";
import { BackLink, Button, LINK, Message } from "~/components/ui";
import { adminTime } from "../accountDisplay";
import { AdminCard } from "../AdminCard";
import { adminUrls } from "../adminUrls";
import { REPORT_STATUS_LABEL } from "../reports/reportSearch";
import { pictureOf, statusOf } from "./reportData";

// /admin/reports/:reportId: who sent it and when, their words as plain text
// with their line breaks, the technical details that went with it, the
// status control, and, when one came, a "Show picture" that asks for it:
// the picture is never part of the page's own load.

/** The fetchers' names, so the picture and the status each keep their own answer. */
const PICTURE_FETCHER = "report-picture";
const STATUS_FETCHER = "report-status";

export function ReportPage({ report }: { report: ReportData }) {
  const status = useFetcher<ReportActionResult>({ key: STATUS_FETCHER });
  const shown = statusOf(status.data) ?? report.status;
  const { sender, details } = report;
  return (
    <>
      <BackLink to={adminUrls.reports()} label="All reports" />
      <AdminCard id="report" level={1} title="Problem report" data-report={report.id}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted">From</dt>
          <dd className="break-all">
            <Link to={adminUrls.user(sender.id)} className={LINK}>
              {sender.name}
            </Link>{" "}
            (
            <a href={`mailto:${sender.email}`} className={LINK}>
              {sender.email}
            </a>
            )
          </dd>
          <dt className="text-muted">Sent</dt>
          <dd>{adminTime(report.createdAt)}</dd>
          <dt className="text-muted">Status</dt>
          <dd data-report-status={shown}>{REPORT_STATUS_LABEL[shown]}</dd>
        </dl>
        <p className="whitespace-pre-wrap break-words" data-report-message="">
          {report.message}
        </p>
        <div role="group" aria-label="Status" className="flex flex-wrap gap-2">
          {PROBLEM_REPORT_STATUSES.map((s) => (
            <Button
              key={s}
              size="sm"
              pressed={s === shown}
              disabled={status.state !== "idle"}
              onClick={() => void status.submit({ intent: "setStatus", status: s }, { method: "post" })}
            >
              {REPORT_STATUS_LABEL[s]}
            </Button>
          ))}
        </div>
        {status.state === "idle" && status.data && !status.data.ok && (
          <Message tone="error">{status.data.error}</Message>
        )}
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

function PictureSection() {
  const fetcher = useFetcher<ReportActionResult>({ key: PICTURE_FETCHER });
  const data = fetcher.state === "idle" ? fetcher.data : undefined;
  const picture = pictureOf(data);
  return (
    <AdminCard id="report-picture" titleSize="base" title="Picture" data-report-picture="">
      {picture ? (
        <img
          src={`data:image/jpeg;base64,${picture}`}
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
