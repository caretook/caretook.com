import type { ReactNode } from "react";
import type { LocalMedication } from "~/lib/medications/medications.sync";

import { canTagRecord, medicationTitle } from "@caretook/data/schema";
import { labelWords } from "@caretook/data/i18n";
import { medicationForm, medicationStatus } from "@caretook/data/labels/medications";
import { MedicationTypeIcon } from "~/components/medications";
import { QuickTags, useRecordTags } from "~/components/tags";
import { Badge, DetailHeader, STATUS_TONE } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { keepUnits } from "~/lib/core/keepUnits";
import { useWords } from "~/lib/i18n/useWords";

/**
 * The medication's header (`DetailHeader`): its name and strength, a
 * Completed or Discontinued badge once it's stopped, its form and dose.
 *
 * - `editors`: who is editing the notes now (avatars).
 * - `actions`: Log on a current one, and the ⋯ menu (Edit, the status
 *   actions), for writers.
 * - `note`: a line under its form and dose, before its tags.
 * - `showTags`: its tags under the details, live (`QuickTags`): chips
 *   for every role, × and Add tag for whoever may tag it.
 */
export function MedicationHeader({
  medication,
  editors,
  actions,
  note,
  showTags = false,
}: {
  medication: LocalMedication;
  editors?: ReactNode;
  actions?: ReactNode;
  note?: ReactNode;
  showTags?: boolean;
}) {
  const { role, userId } = useGroup();
  const words = useWords();
  const tags = useRecordTags("medication", medication.id);
  const mayTag = canTagRecord(role, { target: "medication", createdBy: medication.createdBy }, userId);
  const stopped = medication.status !== "current";
  const details = keepUnits(
    [
      medication.form ? labelWords({ medicationForm }, medication.form, words) : null,
      medication.dose?.trim() || null,
    ]
      .filter(Boolean)
      .join(" · "),
  );
  return (
    <DetailHeader
      media={
        // The list's icon (B-2510): its type's color and sub-pill; muted when stopped.
        <MedicationTypeIcon type={medication.type} muted={stopped} size="size-9" />
      }
      // Its ingredients are the section under it.
      title={keepUnits(medicationTitle(medication, { bare: true }))}
      titleProps={{ "data-medication-name": "" }}
      badges={
        stopped && (
          <Badge tone={STATUS_TONE.past}>{labelWords({ medicationStatus }, medication.status, words)}</Badge>
        )
      }
      details={
        note || (showTags && (mayTag || tags.length > 0)) ? (
          <>
            {details}
            {note}
            {showTags && (mayTag || tags.length > 0) && (
              <QuickTags
                readOnly
                target="medication"
                recordId={medication.id}
                label={medicationTitle(medication)}
                createdBy={medication.createdBy}
                max={null}
                tags={tags}
                className="mt-1"
              />
            )}
          </>
        ) : (
          details
        )
      }
      editors={editors}
      actions={actions}
    />
  );
}
