import type { MedicationType } from "@caretook/data/schema";

import { Link } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { keepUnits } from "~/lib/core/keepUnits";
import { useMedicationLinkState } from "~/lib/medications/medicationOrigin";
import { MedicationTypeIcon } from "./MedicationTypePill";

/** What a sheet needs to name one medication. */
export type NamedMedication = {
  /** Null when it isn't on the device: nothing to open. */
  id: string | null;
  /** Its label ("Lisinopril 10 mg"), or "Removed medication". */
  name: string;
  type: MedicationType | null;
  /** Completed or discontinued: the icon fades, as everywhere. */
  stopped: boolean;
  removed: boolean;
};

/**
 * A sheet's line naming its medication: the type icon, then the name, a link
 * to its page. Text for the easy roles (they can't open the page), and grey
 * text with a plain icon once removed. `as="h3"` when it heads the fields
 * under it, with an `id` they can be labelled by.
 */
export function MedicationNameLine({
  medication: { id, name, type, stopped, removed },
  as: Line = "p",
  id: lineId,
  ...data
}: {
  medication: NamedMedication;
  as?: "p" | "h3";
  id?: string;
} & { [key: `data-${string}`]: string }) {
  const { id: groupId, easyRole } = useGroup();
  // Its page's Back comes back here.
  const linkState = useMedicationLinkState();
  const nameClass = "min-w-0 font-semibold wrap-break-word";
  return (
    <Line id={lineId} className="flex items-center gap-3">
      <MedicationTypeIcon type={type} muted={stopped} removed={removed} size="size-6" />
      {id && !removed && !easyRole ? (
        <Link
          to={appUrls.medication(groupId, id)}
          state={linkState}
          className={`link link-hover ${nameClass}`}
          {...data}
        >
          {keepUnits(name)}
        </Link>
      ) : (
        <span className={`${nameClass} ${removed ? "text-faint" : ""}`} {...data}>
          {keepUnits(name)}
        </span>
      )}
    </Line>
  );
}
