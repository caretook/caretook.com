import type { LocalMedication } from "~/lib/medications/medications.sync";

import { setup } from "@caretook/data/i18n";
import { Link } from "react-router";
import { LINK, TITLE_SUB } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useMedicationLinkState } from "~/lib/medications/medicationOrigin";
import { medicationTitle } from "@caretook/data/schema";

/**
 * A condition's current medications: the live ones the
 * medication form says are for it, each a link to its page. Left out when
 * there are none.
 */
export function ConditionMedications({
  groupId,
  medications,
}: {
  groupId: string;
  medications: readonly LocalMedication[];
}) {
  const t = useText(setup);
  const linkState = useMedicationLinkState();
  if (!medications.length) return null;
  return (
    <section aria-labelledby="condition-medications-heading" data-condition-medications>
      <h3 id="condition-medications-heading" className={`${TITLE_SUB} text-muted`}>
        {t("conditions.medications")}
      </h3>
      <ul className="mt-1 space-y-1">
        {medications.map((m) => (
          <li key={m.id}>
            <Link
              to={appUrls.medication(groupId, m.id)}
              state={linkState}
              className={`${LINK} font-medium`}
              data-condition-medication={m.id}
            >
              {keepUnits(medicationTitle(m))}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
