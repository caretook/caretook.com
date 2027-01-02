import type { Route } from "./+types/route";
import type { CreateResult } from "~/lib/core/api";
import type { MedicationRow } from "~/lib/medications/medications.sync";

import { setup } from "@caretook/data/i18n";
import { useCallback, useMemo, useState } from "react";
import { MedicationCard, MedicationForm, RowSchedule, useScheduleOffer } from "~/components/medications";
import { Card } from "~/components/ui";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { saveHeldTags } from "~/lib/tags/saveHeldTags";
import { useText } from "~/lib/i18n/useText";
import { issuesForSlotRows, medicationFromForm } from "~/lib/medications/medicationFormData";
import { loadFormSources, useMedicationFormSources } from "~/lib/medications/medicationFormSources";
import { createMedication, medicationsQuery, toMedications } from "~/lib/medications/medications.sync";
import { checkMedicationConditions, setMedicationConditions } from "~/lib/profiles/medicationConditions.sync";
import { useZoneNote } from "~/lib/profiles/useZoneNote";
import { useLiveQuery } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { AddedList } from "../AddedList";

// Shared by web + native. The setup flow's medications step: the medication
// form on the page (only its first screen,
// with the providers and conditions), posting here, written on the device as the list's add sheet writes it
// (offline too), then a fresh form; above it, what's added, live, as the
// list shows each one, past five folded (`AddedList`), those just scanned first, each current one
// with its schedule to set in its row (`RowSchedule`).

export async function clientLoader({ context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const [sources, rows] = await Promise.all([
    loadFormSources(db, group.id),
    readRows<MedicationRow>(db, medicationsQuery(group.id)),
  ]);
  return { ...sources, rows };
}

/** As the add sheet saves: the conditions checked first, then the medication and its links. */
export async function clientAction({ request, context }: Route.ClientActionArgs): Promise<CreateResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  const { input, added, slotRows, conditionIds } = medicationFromForm(form);
  const badConditions = await checkMedicationConditions(db, group.id, conditionIds);
  if (badConditions) return badConditions;
  const result = await createMedication(db, group.id, input, added);
  if (!result.ok) return { ...result, issues: issuesForSlotRows(result.issues, slotRows) };
  if (conditionIds.length) await setMedicationConditions(db, result.id, conditionIds);
  await saveHeldTags(db, group.id, "medication", [result.id], form);
  return { ok: true, id: result.id };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function SetupMedications({ loaderData }: Route.ComponentProps) {
  const t = useText(setup);
  const { id: groupId, recipient } = useGroup();
  const { providers, names, passes, conditions } = useMedicationFormSources(groupId, loaderData);
  const query = medicationsQuery(groupId);
  const rows = useLiveQuery<MedicationRow>(query.sql, query.params, loaderData.rows);
  const medications = useMemo(() => toMedications(rows), [rows]);
  const zoneNote = useZoneNote(recipient?.timeZone ?? null);
  // Each save starts a new, empty form.
  const [formKey, setFormKey] = useState(0);
  // Those just added from a check: first, each with its schedule's strip, until the next add.
  const [offered, setOffered] = useState<readonly string[]>([]);
  // Those whose "Set schedule" was pressed: open where they stand.
  const [opened, setOpened] = useState<readonly string[]>([]);
  const added = useCallback(() => {
    setFormKey((k) => k + 1);
    setOffered([]);
    setOpened([]);
  }, []);
  const ids = medications.map((m) => m.id);
  useScheduleOffer(groupId, ids, setOffered);
  const items = useMemo(
    () => [...medications].sort((a, b) => Number(offered.includes(b.id)) - Number(offered.includes(a.id))),
    [medications, offered],
  );
  return (
    <>
      <AddedList label={t("added.medications")} items={items}>
        {(m) => (
          <MedicationCard key={m.id} medication={m} groupId={groupId} stopped={m.status !== "current"}>
            {m.status === "current" && (
              <RowSchedule
                medication={m}
                passes={passes}
                open={offered.includes(m.id) || opened.includes(m.id)}
                onOpen={(id) => setOpened((all) => [...all, id])}
              />
            )}
          </MedicationCard>
        )}
      </AddedList>
      <Card title={t("add.medication")}>
        <MedicationForm
          key={formKey}
          providers={providers}
          passes={passes}
          names={names}
          conditions={conditions}
          zoneNote={zoneNote}
          essentials
          onDone={added}
        />
      </Card>
    </>
  );
}
