import type { ReactNode } from "react";
import type { UsageData, UsageSummary } from "./usageData";

import { USAGE_REPORT_DAYS, USAGE_SECONDS } from "@caretook/data/domain";
import { ChipGroup, EmptyState, List, ListRow } from "~/components/ui";
import { adminDay } from "../accountDisplay";
import { AdminCard } from "../AdminCard";
import { adminUrls } from "../adminUrls";

// /admin/usage: active people and groups, then by day, by event, by page and
// Jot's funnel. A period with no events says so instead.

const SECONDS_LABELS: Record<(typeof USAGE_SECONDS)[number], string> = {
  under5: "Under 5 seconds",
  under15: "5 to 15 seconds",
  under60: "15 to 60 seconds",
  over60: "Over a minute",
};

const number = (n: number) => n.toLocaleString("en-US");

/** A table whose first column heads its row; the other columns are counts. */
function CountTable({
  id,
  columns,
  rows,
}: {
  /** The heading that names the table. */
  id: string;
  columns: readonly string[];
  rows: readonly { key: string; label: ReactNode; counts: readonly number[] }[];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="table" aria-labelledby={id}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} data-row={row.key}>
              <th scope="row" className="font-normal break-all">
                {row.label}
              </th>
              {row.counts.map((n, i) => (
                <td key={columns[i + 1]}>{number(n)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Jot({ jot }: { jot: UsageSummary["jot"] }) {
  const lines: { key: string; label: string; count: number }[] = [
    { key: "saved", label: "Saved", count: jot.saved },
    { key: "plain", label: "Saved as plain", count: jot.plain },
    { key: "kindChanged", label: "Saved with a kind changed", count: jot.kindChanged },
    { key: "noteFallback", label: "Fell back to a note", count: jot.noteFallback },
    { key: "editOpened", label: "Editor opened", count: jot.editOpened },
    { key: "commands", label: "Commands run", count: jot.commands },
    { key: "abandoned", label: "Abandoned", count: jot.abandoned },
    ...USAGE_SECONDS.map((bucket) => ({
      key: bucket,
      label: `Time to save: ${SECONDS_LABELS[bucket].toLowerCase()}`,
      count: jot.seconds[bucket],
    })),
  ];
  return (
    <List label="Jot counts">
      {lines.map((line) => (
        <ListRow key={line.key} className="flex justify-between gap-4" data-jot={line.key}>
          <span>{line.label}</span>
          <span className="tabular-nums">{number(line.count)}</span>
        </ListRow>
      ))}
    </List>
  );
}

export function UsagePage({ data }: { data: UsageData }) {
  const { days, summary } = data;
  return (
    <div className="flex flex-col gap-4">
      <AdminCard id="usage" level={1} title="Usage">
        <ChipGroup
          label="Period"
          links={USAGE_REPORT_DAYS.map((n) => ({
            id: String(n),
            label: `${n} days`,
            to: adminUrls.usage(`?days=${n}`),
            current: n === days,
          }))}
        />
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          <div data-active="people">
            <dt className="text-muted text-sm">Active people</dt>
            <dd className="text-2xl font-semibold">{number(summary.activePeople)}</dd>
          </div>
          <div data-active="groups">
            <dt className="text-muted text-sm">Active groups</dt>
            <dd className="text-2xl font-semibold">{number(summary.activeGroups)}</dd>
          </div>
        </dl>
        {summary.events.length === 0 && <EmptyState>No usage in the last {days} days.</EmptyState>}
      </AdminCard>
      {summary.events.length > 0 && (
        <>
          <AdminCard id="usage-days" title="By day">
            <CountTable
              id="usage-days"
              columns={["Day", "People", "Groups"]}
              rows={summary.byDay.map((d) => ({
                key: d.day,
                label: adminDay(d.day),
                counts: [d.people, d.groups],
              }))}
            />
          </AdminCard>
          <AdminCard id="usage-events" title="Events">
            <CountTable
              id="usage-events"
              columns={["Name", "Count", "People"]}
              rows={summary.events.map((e) => ({ key: e.name, label: e.name, counts: [e.count, e.people] }))}
            />
          </AdminCard>
          <AdminCard id="usage-pages" title="Pages">
            <CountTable
              id="usage-pages"
              columns={["Screen", "Count", "People"]}
              rows={summary.pages.map((p) => ({
                key: p.screen,
                label: p.screen,
                counts: [p.count, p.people],
              }))}
            />
          </AdminCard>
          <AdminCard id="usage-jot" title="Jot">
            <Jot jot={summary.jot} />
          </AdminCard>
        </>
      )}
    </div>
  );
}
