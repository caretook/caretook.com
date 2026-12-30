import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";
import type { PassRow } from "~/lib/medications/medicationPasses.sync";
import type { DoseChoiceRow } from "~/lib/medications/medicationTimeline.sync";
import type { PassLogDoseRow } from "~/lib/medications/passLogs.sync";
import type { SyncDb } from "~/lib/sync";
import type { PassLogDose } from "./PassLogForm";
import type { RoundDose } from "./RoundGave";

import { useEffect, useMemo } from "react";
import { redirect, useLocation } from "react-router";
import { timeline, timelineForms } from "@caretook/data/i18n";
import { doseDetailsZSchema, parseIngredients, passLabel, toldApart } from "@caretook/data/schema";
import { useEntryFileCounts } from "~/components/entry";
import { namedMedication } from "~/components/medications";
import { QuickTags } from "~/components/tags";
import { Sheet } from "~/components/ui";
import { formString } from "~/lib/core/form";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup } from "~/lib/app-shell/group";
import { textOf } from "~/lib/i18n/text";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { sessionContext } from "~/lib/auth/session";
import { useLiveQuery } from "~/lib/sync";
import { passLogLabel } from "~/lib/medications/passLogs";
import { passQuery } from "~/lib/medications/medicationPasses.sync";
import { doseChoicesQuery, toDoseChoices } from "~/lib/medications/medicationTimeline.sync";
import { addToPassLog, passLogDosesQuery, updateDoses } from "~/lib/medications/passLogs.sync";
import { activeWords } from "~/lib/i18n/useWords";
import { fromLocalTimestamp, readRows } from "~/lib/timeline/timeline.sync";
import { useCloseSheet } from "../sheet";
import { PassLogForm } from "./PassLogForm";
import { RoundGave } from "./RoundGave";
import { passLogJoin, passLogPatchesFromForm, passSheetGuard } from "./passSheet";
import { canChangeEntry } from "@caretook/data/domain";

// Shared by web + native. `timeline/pass/:passLogId/edit`: the pass sheet,
// over the timeline. One pass log's doses (the doses logged in one round),
// each with its files, status, amount, time and note; "Add a medication"; under
// them, who gave the round and the tags all its doses carry. A viewer, or a
// missing or fully deleted log, lands on the timeline.

const parseDetails = (value: string | null) => {
  try {
    const parsed = doseDetailsZSchema.safeParse(JSON.parse(value ?? ""));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

/** The rows as the form shows them: each dose with its medication ("Removed medication" once deleted). */
const toPassLogDoses = (rows: PassLogDoseRow[]): (PassLogDose & RoundDose)[] => {
  const inRound = rows.flatMap((row) =>
    row.medication_id && !row.medication_deleted_at
      ? [
          {
            id: row.medication_id,
            name: row.medication_name ?? "",
            ingredients: parseIngredients(row.medication_ingredients),
          },
        ]
      : [],
  );
  const apart = new Map(toldApart(inRound, activeWords()).map((m) => [m.id, m.apart]));
  return rows.flatMap((row) => {
    const details = parseDetails(row.details);
    if (!details || !row.occurred_at) return [];
    const medication = namedMedication(
      row.medication_id
        ? {
            id: row.medication_id,
            name: row.medication_name,
            ingredients: row.medication_ingredients,
            type: row.medication_type,
            status: row.medication_status,
            deleted_at: row.medication_deleted_at,
          }
        : undefined,
      apart.get(row.medication_id ?? ""),
    );
    return [
      {
        id: row.id,
        createdBy: row.created_by,
        occurredAt: fromLocalTimestamp(row.occurred_at),
        medication,
        details,
      },
    ];
  });
};

/** The doses' pass's name. A deleted pass's name is cleared: it reads as the timeline's row does. */
const passNameOf = async (db: SyncDb, rows: PassLogDoseRow[]) => {
  const passId = rows.map((r) => parseDetails(r.details)?.passId).find(Boolean);
  const [pass] = passId ? await readRows<PassRow>(db, passQuery(passId)) : [];
  return pass ? passLabel({ name: pass.name ?? "" }) : null;
};

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const [rows, choiceRows] = await Promise.all([
    readRows<PassLogDoseRow>(db, passLogDosesQuery(group.id, params.passLogId)),
    readRows<DoseChoiceRow>(db, doseChoicesQuery(group.id)),
  ]);
  const decision = passSheetGuard({
    groupId: group.id,
    passLogId: params.passLogId,
    liveDoses: toPassLogDoses(rows).length,
    search: new URL(request.url).search,
    // Writers change any log; an Easy helper only one whose doses they logged.
    canChange: rows.every((r) =>
      canChangeEntry({ role: group.role, userId: group.userId, entry: { createdBy: r.created_by ?? null } }),
    ),
  });
  if ("redirect" in decision) throw redirect(decision.redirect);
  return { rows, choices: toDoseChoices(choiceRows), passName: await passNameOf(db, rows) };
}

/** Local writes; live queries show them at once, and PowerSync uploads them. */
export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  const intent = formString(form, "intent");
  if (intent === "save") return updateDoses(db, passLogPatchesFromForm(form));
  if (intent === "add") {
    const rows = await readRows<PassLogDoseRow>(db, passLogDosesQuery(group.id, params.passLogId));
    const join = passLogJoin(params.passLogId, toPassLogDoses(rows));
    if (!join) return { ok: false, error: textOf(timelineForms)("pass.gone"), issues: [] };
    const result = await addToPassLog(db, group.id, join, {
      medicationId: formString(form, "medicationId"),
      amount: formString(form, "amount").trim() || null,
    });
    return result.ok ? { ok: true } : result;
  }
  throw new Error(`Unknown intent: ${intent}`);
}

export default function PassSheet({ loaderData, params }: Route.ComponentProps) {
  const { rows, choices, passName } = loaderData;
  const t = useText(timelineForms);
  const timelineT = useText(timeline);
  const format = useFormat();
  const close = useCloseSheet();
  const { search } = useLocation();
  const fileCounts = useEntryFileCounts(params.groupId);
  const query = passLogDosesQuery(params.groupId, params.passLogId);
  const live = useLiveQuery<PassLogDoseRow>(query.sql, query.params, rows);
  const doses = useMemo(() => toPassLogDoses(live), [live]);

  // Deleted here or on another device while open: close, and show the timeline.
  const gone = doses.length === 0;
  useEffect(() => {
    if (gone) close();
  }, [gone, close]);

  return (
    <Sheet
      guardChanges
      isOpen={!gone}
      onOpenChange={(open) => !open && close()}
      title={passName ? t("titles.editPass", { name: passName }) : t("titles.editPassUnnamed")}
    >
      <PassLogForm
        doses={doses}
        choices={choices}
        filesOf={(id) => ({
          count: fileCounts.get(id) ?? 0,
          to: appUrls.timelineFiles(params.groupId, id, { search }),
        })}
        onDone={close}
        onCancel={close}
      />
      <RoundGave passLogId={params.passLogId} doses={doses} />
      {!gone && (
        <div className="mt-4" data-round-tags="" data-sheet-aside="">
          <QuickTags
            look="row"
            target="entry"
            recordId={doses}
            label={passLogLabel(passName, doses, timelineT, format.time)}
            max={null}
          />
        </div>
      )}
    </Sheet>
  );
}
