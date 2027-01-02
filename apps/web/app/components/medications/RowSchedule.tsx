import type { ComponentProps } from "react";
import type { LocalMedication } from "~/lib/medications/medications.sync";

import { medications } from "@caretook/data/i18n";
import { shortMedicationName } from "@caretook/data/schema";
import { Clock } from "lucide-react";
import { flushSync } from "react-dom";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { ScheduleStrip } from "./ScheduleStrip";

/**
 * A medication's schedule, set in its own row of a list (the Medications
 * list, setup's, a paper's page), over the card's stretched link: with none yet a
 * quiet "Set schedule", and once `open` the `ScheduleStrip`, which stays once
 * a schedule is set. For who may write, on a current one: the caller sees to it.
 */
export function RowSchedule({
  medication,
  passes,
  open,
  onOpen,
  more,
}: Pick<ComponentProps<typeof ScheduleStrip>, "passes" | "more"> & {
  medication: LocalMedication;
  open: boolean;
  /** Opens it, for this medication. */
  onOpen: (medicationId: string) => void;
}) {
  const t = useText(medications);
  if (open)
    return (
      <div className="relative z-10 my-2 empty:hidden">
        <ScheduleStrip medication={medication} passes={passes} more={more} />
      </div>
    );
  if (medication.schedule.type !== "unknown") return null;
  return (
    <Button
      size="sm"
      shape="pill"
      variant="outlined"
      icon={Clock}
      className="relative z-10 my-1 border-dashed"
      aria-label={`${t("pills.set")}: ${shortMedicationName(medication)}`}
      data-set-schedule=""
      onClick={({ currentTarget }) => {
        // The button goes with the press: the focus goes on to what it opened.
        const row = currentTarget.closest("li");
        flushSync(() => onOpen(medication.id));
        row?.querySelector<HTMLElement>("[data-pill]")?.focus();
      }}
    >
      {t("pills.set")}
    </Button>
  );
}
