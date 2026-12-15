import type { VitalAverageRow, WindowAverage } from "~/lib/profiles/vitalAverages";

import { profilePages } from "@caretook/data/i18n";
import { Section } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { AVERAGE_WINDOWS } from "~/lib/profiles/vitalAverages";

// Recent vital averages (B-100), read-only, for every member: the core types'
// averages and reading counts over the last 7 and 30 days, from
// `useVitalAverages`. The route leaves it out when there's nothing to show.

function WindowCell({ window, unit }: { window: WindowAverage; unit: string }) {
  const t = useText(profilePages);
  if (!window.value)
    return (
      <td className="text-faint" data-window={window.days}>
        <span aria-hidden="true">—</span>
        <span className="sr-only">{t("vitals.none")}</span>
      </td>
    );
  return (
    <td data-window={window.days}>
      <span className="font-semibold tabular-nums">{window.value}</span>
      {unit && <span className="text-muted text-sm">{unit === "%" ? unit : ` ${unit}`}</span>}
      <span className="text-muted block text-xs">{t("vitals.readings", { count: window.count })}</span>
    </td>
  );
}

export function VitalAveragesSection({ rows }: { rows: VitalAverageRow[] }) {
  const t = useText(profilePages);
  const windows = rows[0]?.windows ?? [];
  return (
    <Section id="vital-averages" title={t("sections.vitals")}>
      <table className="table-sm table">
        <caption className="sr-only">
          {t("vitals.caption", { first: AVERAGE_WINDOWS[0], second: AVERAGE_WINDOWS[1] })}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t("vitals.vital")}</th>
            {windows.map((w) => (
              <th key={w.days} scope="col">
                {t("vitals.last", { days: w.days })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.type} data-vital={row.type}>
              <th scope="row" className="font-medium">
                {row.label}
              </th>
              {row.windows.map((w) => (
                <WindowCell key={w.days} window={w} unit={row.unit} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}
