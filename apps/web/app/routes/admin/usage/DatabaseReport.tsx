import type { DatabaseCountKind } from "@caretook/data/schema";
import type { ReactNode } from "react";
import type { UsageData } from "./usageData";

import { DATABASE_COUNT_KINDS } from "@caretook/data/schema";
import { Link } from "react-router";
import { EmptyState, LINK } from "~/components/ui";
import { adminDay, adminTime } from "../accountDisplay";
import { AdminCard } from "../AdminCard";
import { adminUrls } from "../adminUrls";
import { CountTable, number } from "./CountTable";

// The database's counts on /admin/usage: accounts made and signed in and
// groups made in the period, each group's items added by kind (names and
// counts only), and every account's created date and last sign-in. Read from
// the tables, so they show whether the usage counts flag is on or not.

const KIND_LABELS: Record<DatabaseCountKind, string> = {
  note: "Notes",
  event: "Events",
  dose: "Doses",
  vital: "Vitals",
  symptom: "Symptoms",
  nutrition: "Food and drink",
  labResults: "Lab results",
  todo: "Todos",
  medication: "Medications",
  provider: "Providers",
  document: "Files",
};

/** A name that links to its admin page when the viewer may open it. */
const named = (label: string, to: string, link: boolean): ReactNode =>
  link ? (
    <Link to={to} className={LINK}>
      {label}
    </Link>
  ) : (
    label
  );

export function DatabaseReport({ days, database, links }: Pick<UsageData, "days" | "database" | "links">) {
  return (
    <>
      <AdminCard id="usage-database" title="Accounts and groups">
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          <div data-database="accountsMade">
            <dt className="text-muted text-sm">Accounts made</dt>
            <dd className="text-2xl font-semibold">{number(database.accountsMade)}</dd>
          </div>
          <div data-database="accountsSignedIn">
            <dt className="text-muted text-sm">Accounts signed in</dt>
            <dd className="text-2xl font-semibold">{number(database.accountsSignedIn)}</dd>
          </div>
          <div data-database="groupsMade">
            <dt className="text-muted text-sm">Groups made</dt>
            <dd className="text-2xl font-semibold">{number(database.groupsMade)}</dd>
          </div>
        </dl>
      </AdminCard>
      <AdminCard id="usage-database-groups" title="Items added by group">
        {database.groups.length === 0 ? (
          <EmptyState>No items added in the last {days} days.</EmptyState>
        ) : (
          <CountTable
            id="usage-database-groups"
            columns={["Group", "Total", ...DATABASE_COUNT_KINDS.map((kind) => KIND_LABELS[kind])]}
            rows={database.groups.map((g) => ({
              key: g.id,
              label: named(g.name, adminUrls.group(g.id), links.groups),
              counts: [g.total, ...DATABASE_COUNT_KINDS.map((kind) => g.items[kind])],
            }))}
          />
        )}
      </AdminCard>
      <AdminCard id="usage-accounts" title="Accounts">
        <p className="text-muted text-sm">
          Every account, the latest signed in first. A sign-in shows while its session lasts: signing out or a
          session's expiry removes it.
        </p>
        <div className="overflow-x-auto">
          <table className="table" aria-labelledby="usage-accounts">
            <thead>
              <tr>
                <th scope="col">Account</th>
                <th scope="col">Made</th>
                <th scope="col">Last sign-in</th>
              </tr>
            </thead>
            <tbody>
              {database.accounts.map((a) => (
                <tr key={a.id} data-row={a.id}>
                  <th scope="row" className="font-normal break-all">
                    {named(a.name ?? a.email, adminUrls.user(a.id), links.users)}
                    {a.name && <div className="text-muted text-sm">{a.email}</div>}
                  </th>
                  <td>{adminDay(a.createdAt)}</td>
                  <td>{a.lastSignInAt ? adminTime(a.lastSignInAt) : "Never"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdminCard>
    </>
  );
}
