import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";

import { labelWords, timelineForms } from "@caretook/data/i18n";
import { vital } from "@caretook/data/labels/vitals";
import { redirect, useLocation } from "react-router";
import { startAtFrom } from "~/lib/timeline/urls";
import { formString } from "~/lib/core/form";
import { entryDraftFrom } from "~/lib/assistant/quickEntryDraft";
import { getGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { saveHeldTags } from "~/lib/tags/saveHeldTags";
import { createEntry } from "~/lib/timeline/timeline.sync";
import { entryContentFromForm, parseUnits } from "../entryFormData";
import { EntryForm } from "../EntryForm";
import { attachEntryFile } from "../FailedFiles";
import { takeFiles } from "../pickedFiles";
import { Sheet } from "~/components/ui";
import { useCloseSheet, useTimelineOutlet } from "../sheet";
import { newSheetGuard } from "../sheetGuard";
import { useRecipientWords } from "../useEasyTiles";
import { feelLabel } from "~/lib/assistant/easyTiles";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";

// Shared by web + native. `timeline/new/symptom`, `timeline/new/nutrition` and `timeline/new/vital`
// (`?type=heartRate` starts with that reading): the add sheet, over the
// timeline (`?at=<ISO>` starts it at that time: a past day's +). Notes and events have a page instead (`entries/new?kind=`), so
// any other kind, or someone who doesn't log care, lands on the timeline. In easy mode (the
// tiles) it's the easy variant: the feelings scale, or one vital type's
// fields, titled in plain words ("How she feels", "Blood pressure").

export function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const decision = newSheetGuard({
    groupId: group.id,
    kind: params.kind,
    search: new URL(request.url).search,
    canLog: group.canLog,
  });
  if ("redirect" in decision) throw redirect(decision.redirect);
  return decision.sheet;
}

/**
 * The same local write as before sheets had URLs; live queries show it, and PowerSync uploads it.
 * The tags held by the form go on it next (`saveHeldTags`).
 * The files picked with a symptom or vital are stored here too, not by the form: the sheet may be closed by
 * now. One that can't be stored says why in a toast and on the entry's row (`FailedFiles`, with
 * Retry or Dismiss); the entry is saved and the rest go on.
 */
export async function clientAction({ request, context }: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  // The units the form displayed, so vitals convert back the way they were typed.
  const units = parseUnits(formString(form, "units"));
  const files = takeFiles(formString(form, "pickedFiles"));
  const entryId = crypto.randomUUID();
  const saved = await createEntry(db, group.id, entryContentFromForm(form, units), entryId);
  if (!saved.ok) return saved;
  await saveHeldTags(db, group.id, "entry", [entryId], form);
  for (const file of files) await attachEntryFile(db, group.id, entryId, file);
  return saved;
}

export default function NewEntrySheet({ loaderData, params }: Route.ComponentProps) {
  const { units, easy } = useTimelineOutlet();
  const recipient = useRecipientWords(params.groupId);
  const t = useText(timelineForms);
  const words = useWords();
  const close = useCloseSheet();
  const location = useLocation();
  const { search } = location;
  // Opened from quick entry's Edit: the card's reading, filled in.
  const draft = entryDraftFrom(location.state as unknown);
  const feel = feelLabel(recipient, words);
  const title =
    loaderData.kind === "nutrition"
      ? t("titles.addNutrition")
      : !easy
        ? loaderData.kind === "vital"
          ? t("titles.addVital")
          : t("titles.addSymptom")
        : loaderData.kind === "symptom"
          ? feel
          : loaderData.vitalType
            ? labelWords({ vital }, loaderData.vitalType, words)
            : t("titles.addReading");
  return (
    <Sheet guardChanges isOpen onOpenChange={(open) => !open && close()} title={title}>
      <EntryForm
        // A new URL is a new form (empty, "When" set to now).
        key={`${loaderData.kind}${search}`}
        units={units}
        initialKind={loaderData.kind}
        initialVitalType={loaderData.vitalType ?? undefined}
        initialAt={startAtFrom(search)}
        draft={draft?.kind === loaderData.kind ? draft : null}
        easy={easy ? { feelLabel: feel } : null}
        onDone={close}
        onCancel={close}
      />
    </Sheet>
  );
}
