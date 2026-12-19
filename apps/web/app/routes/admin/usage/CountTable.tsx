import type { ReactNode } from "react";

export const number = (n: number) => n.toLocaleString("en-US");

/** A table whose first column heads its row; the other columns are counts. */
export function CountTable({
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
