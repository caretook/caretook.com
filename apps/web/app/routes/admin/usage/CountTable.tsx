import type { ReactNode } from "react";

import { List, ListRow } from "~/components/ui";

export const number = (n: number) => n.toLocaleString("en-US");

type Row = { key: string; label: ReactNode; cells: readonly ReactNode[] };

/**
 * A table of /admin/usage whose first column heads its row. A `stack` table
 * is too wide for a phone (each group's twelve counts, each account's dates):
 * while its card is narrower than 42rem it shows as a `List` instead, a row
 * each, its label whole on top and each other column as "name value" under it,
 * so nothing sits off to the right and names break only between words. The
 * table stays in the page, hidden, for the wider card.
 */
export function UsageTable({
  id,
  columns,
  rows,
  stack,
}: {
  /** The heading that names the table. */
  id: string;
  columns: readonly string[];
  rows: readonly Row[];
  /** The list's name (the card's title), for a table too wide for a phone. */
  stack?: string;
}) {
  const table = (
    <div className={`overflow-x-auto ${stack ? "hidden @2xl:block" : ""}`.trim()}>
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
              <th scope="row" className="font-normal wrap-break-word">
                {row.label}
              </th>
              {row.cells.map((cell, i) => (
                <td key={columns[i + 1]}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  if (!stack) return table;
  return (
    <div className="@container">
      <div className="@2xl:hidden">
        <List label={stack}>
          {rows.map((row) => (
            <ListRow key={row.key} className="space-y-1" data-row={row.key}>
              <div className="wrap-break-word">{row.label}</div>
              <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {row.cells.map((cell, i) => (
                  <div key={columns[i + 1]} className="flex gap-1">
                    <dt className="text-muted">{columns[i + 1]}</dt>
                    <dd>{cell}</dd>
                  </div>
                ))}
              </dl>
            </ListRow>
          ))}
        </List>
      </div>
      {table}
    </div>
  );
}

/** A `UsageTable` whose columns after the first are counts. */
export function CountTable({
  rows,
  ...table
}: {
  id: string;
  columns: readonly string[];
  rows: readonly { key: string; label: ReactNode; counts: readonly number[] }[];
  stack?: string;
}) {
  return (
    <UsageTable {...table} rows={rows.map(({ counts, ...row }) => ({ ...row, cells: counts.map(number) }))} />
  );
}
