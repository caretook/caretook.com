import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";
import type { CarePeriodRow } from "~/lib/care-periods/carePeriods.sync";

import { useEffect } from "react";
import { redirect } from "react-router";
import { Sheet } from "~/components/ui";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { recordEdit } from "~/lib/app-shell/editUndo";
import { periodTitle } from "~/lib/care-periods/periodDisplay";
import { editPeriodGuard, parsePeriodPrefill } from "~/lib/care-periods/periodSheets";
import { sessionContext } from "~/lib/auth/session";
import { useLiveQuery } from "~/lib/sync";
import { carePeriodQuery, toCarePeriod, updateCarePeriod } from "~/lib/care-periods/carePeriods.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { PeriodForm } from "~/components/care-periods";
import { periodFromForm } from "~/lib/care-periods/periodFormData";
import { loadPlaceRows, usePlaceChoices } from "~/lib/care-periods/placeChoices";
import { useClosePeriodSheet } from "../periodSheet";
import { carePeriods } from "@caretook/data/i18n";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { scheduleZoneNote } from "@caretook/data/schema";

// Shared by web + native. `periods/:periodId/edit`: the edit sheet, over the
// periods page (opened from a period's page, which it goes back to). The same
// form as adding; a moved start moves the end of the period before it. A
// viewer, and a period that's missing, deleted or in another group, land on
// the periods page. A save offers Undo (`recordEdit`).

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const periodRows = await readRows<CarePeriodRow>(db, carePeriodQuery(params.periodId));
  const decision = editPeriodGuard({
    groupId: group.id,
    canWrite: group.canWrite,
    period: periodRows[0] ? toCarePeriod(periodRows[0]) : null,
  });
  if ("redirect" in decision) throw redirect(decision.redirect);
  return { period: decision.sheet, periodRows, placeRows: await loadPlaceRows(db, group.id) };
}

/**
 * A local write (the edit, and a place added with it, in one transaction);
 * the pages' live queries show it, and PowerSync uploads it.
 */
export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const { input, newPlace } = periodFromForm(await request.formData(), group.recipient?.timeZone ?? "UTC");
  const [row] = await readRows<CarePeriodRow>(db, carePeriodQuery(params.periodId));
  const result = await updateCarePeriod(db, params.periodId, input, newPlace);
  if (!result.ok) return result;
  const before = row && toCarePeriod(row);
  const [savedRow] = await readRows<CarePeriodRow>(db, carePeriodQuery(params.periodId));
  const saved = savedRow && toCarePeriod(savedRow);
  if (before && saved)
    recordEdit({
      groupId: group.id,
      name: periodTitle(saved),
      key: `care_period:${params.periodId}`,
      before,
      // The form's fields as stored (a place added with it by its id); Undo is the same save.
      after: {
        type: saved.type,
        label: saved.label,
        placeProviderId: saved.placeProviderId,
        placeDetail: saved.placeDetail,
        startedAt: saved.startedAt,
        dateOnly: saved.dateOnly,
      },
      write: (prior) => updateCarePeriod(db, params.periodId, prior),
    });
  return { ok: true };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function EditPeriodSheet({ loaderData, params }: Route.ComponentProps) {
  const close = useClosePeriodSheet();
  const t = useText(carePeriods);
  const language = useLanguage();
  const words = useWords();
  const group = useGroup();
  const providers = usePlaceChoices(params.groupId, loaderData.placeRows);
  const timeZone = group.recipient?.timeZone ?? "UTC";
  const zoneNote = scheduleZoneNote(timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone, words);

  // Deleted while open (on another device): the page it came from is gone too, so the list.
  const query = carePeriodQuery(params.periodId);
  const rows = useLiveQuery<CarePeriodRow>(query.sql, query.params, loaderData.periodRows);
  const live = rows[0] ? toCarePeriod(rows[0]) : null;
  const gone = !live || !!live.deletedAt;
  useEffect(() => {
    if (gone) close(true);
  }, [gone, close]);

  return (
    <Sheet
      guardChanges={!gone}
      isOpen
      onOpenChange={(open) => !open && close()}
      title={t("form.editTitle", { period: periodTitle(loaderData.period, language) })}
    >
      <PeriodForm
        key={loaderData.period.id}
        period={loaderData.period}
        prefill={parsePeriodPrefill("")}
        providers={providers}
        timeZone={timeZone}
        zoneNote={zoneNote}
        onDone={() => close()}
        onCancel={() => close()}
      />
    </Sheet>
  );
}
