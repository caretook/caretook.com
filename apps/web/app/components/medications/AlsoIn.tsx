import type { MedicationIngredients } from "@caretook/data/schema";
import type { MedicationRow } from "~/lib/medications/medications.sync";

import { medicationText } from "@caretook/data/i18n";
import { firstIngredients, medicationTitle, strengthAfterName } from "@caretook/data/schema";
import { useMemo } from "react";
import { RecordLink } from "~/components/links";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { sectionAccent } from "~/lib/app-shell/sectionAccents";
import { keepUnits } from "~/lib/core/keepUnits";
import { RichText } from "~/lib/i18n/RichText";
import { useDrugNames } from "~/lib/medications/drugNames";
import { medicationsQuery, toMedications } from "~/lib/medications/medications.sync";
import { sharedIngredients } from "~/lib/medications/sharedIngredients";
import { useLiveQuery } from "~/lib/sync";
import { MEDICATION_GLYPH } from "./MedicationIcon";

const NO_ROWS: MedicationRow[] = [];

/**
 * The person's other current medicines that hold an ingredient of this one, a line each: "Also in Tylenol:
 * Acetaminophen". A plain fact, never a warning or advice: no tone, nothing to answer, not announced. Nothing for a
 * stopped medicine, and none is named. `link`: each opens its page; not in a form, where leaving loses what was typed.
 */
export function AlsoIn({
  medication,
  initialRows = NO_ROWS,
  link = false,
  className = "",
}: {
  medication: { id?: string; name: string; ingredients: MedicationIngredients | null; status?: string };
  /** The current medications as the page opens (`medicationsQuery`), so the lines show on the first render. */
  initialRows?: MedicationRow[];
  link?: boolean;
  className?: string;
}) {
  const { id: groupId, easyRole } = useGroup();
  const { sql, params } = medicationsQuery(groupId, { status: "current" });
  const rows = useLiveQuery<MedicationRow>(sql, params, initialRows);
  const current = useMemo(() => toMedications(rows), [rows]);
  const lists = useDrugNames();
  const { id, name, ingredients, status = "current" } = medication;
  const shared = useMemo(
    () => (status === "current" ? sharedIngredients({ id, name, ingredients }, current, lists) : []),
    [id, name, ingredients, status, current, lists],
  );
  if (!shared.length) return null;
  return (
    <ul className={`text-muted space-y-1 text-sm ${className}`.trim()} data-also-in="">
      {shared.map(({ medication: other, ingredients: names }) => {
        const shown = firstIngredients(names);
        const rest = names.length - shown.length;
        // Its ingredients follow, so its title doesn't list them too.
        const title = keepUnits(strengthAfterName(other)?.listed ? other.name : medicationTitle(other));
        return (
          <li key={other.id} className="wrap-break-word" data-also-in-medication={other.id}>
            <RichText
              of={medicationText}
              k="ingredients.alsoIn"
              values={{ medicine: title, ingredients: [...shown, ...(rest ? [`+${rest}`] : [])].join(", ") }}
              parts={{
                medicine: link ? (
                  <RecordLink
                    to={appUrls.medication(groupId, other.id)}
                    icon={MEDICATION_GLYPH}
                    accent={sectionAccent("medications", { easy: easyRole })?.accent}
                  >
                    {title}
                  </RecordLink>
                ) : (
                  <span />
                ),
              }}
            />
          </li>
        );
      })}
    </ul>
  );
}
