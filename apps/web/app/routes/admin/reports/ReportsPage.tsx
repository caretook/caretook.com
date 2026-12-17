import type { ReportsData } from "./reportsData";

import { PROBLEM_REPORT_STATUSES } from "@caretook/data/domain";
import { Link } from "react-router";
import { Badge, EmptyState, List, ListRow, navLinkClass } from "~/components/ui";
import { adminDay } from "../accountDisplay";
import { AdminCard } from "../AdminCard";
import { AdminPager } from "../AdminPager";
import { adminUrls } from "../adminUrls";
import { REPORT_STATUS_LABEL, reportsSearch } from "./reportSearch";

// /admin/reports: the reports at one status (a link each, in the address),
// newest first. Each row names the sender (masked unless they said we may
// email them, which a badge says) and the day and says whether a picture
// came with it; the words are on the report's own page.

const reports = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "report" : "reports"}`;

export function ReportsPage({ data }: { data: ReportsData }) {
  const { status, count, page, pages, reports: rows } = data;
  return (
    <AdminCard id="reports" level={1} title="Problem reports">
      <nav aria-label="Report status" className="flex flex-wrap gap-2">
        {PROBLEM_REPORT_STATUSES.map((s) => (
          <Link
            key={s}
            to={adminUrls.reports(reportsSearch(s))}
            aria-current={s === status ? "page" : undefined}
            className={navLinkClass(s === status)}
          >
            {REPORT_STATUS_LABEL[s]}
          </Link>
        ))}
      </nav>
      {count === 0 ? (
        <EmptyState data-reports-empty="">{`No ${REPORT_STATUS_LABEL[status].toLowerCase()} reports.`}</EmptyState>
      ) : (
        <>
          <p className="text-sm" data-report-count={count}>
            {reports(count)}.
          </p>
          <List label="Reports">
            {rows.map((r) => (
              <ListRow key={r.id} to={adminUrls.report(r.id)} data-report={r.id}>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0">
                    <p className="font-medium break-all">{r.sender.name || r.sender.email}</p>
                    {r.sender.name && <p className="text-muted text-xs break-all">{r.sender.email}</p>}
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    {r.mayEmail && <Badge tone="success">Open to an email</Badge>}
                    {r.hasPicture && <Badge tone="info">Has a picture</Badge>}
                    <span>{adminDay(r.createdAt)}</span>
                  </div>
                </div>
              </ListRow>
            ))}
          </List>
        </>
      )}
      <AdminPager
        label="Report pages"
        page={page}
        pages={pages}
        to={(n) => adminUrls.reports(reportsSearch(status, n))}
      />
    </AdminCard>
  );
}
