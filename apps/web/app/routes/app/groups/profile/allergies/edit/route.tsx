import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";
import type { LocalAllergy } from "~/lib/medications/allergies.sync";

import { profilePages } from "@caretook/data/i18n";
import { useEffect, useState } from "react";
import { redirect, useFetcher } from "react-router";
import { Message, Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { recordEdit } from "~/lib/app-shell/editUndo";
import { getGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import {
  liveAllergy,
  loadAllergies,
  loadAllergyRows,
  toAllergy,
  updateAllergy,
  useAllergies,
  useAllergy,
} from "~/lib/medications/allergies.sync";
import { ALLERGY_FIELD, allergyActionFromForm } from "~/lib/medications/allergyActions";
import { deleteAllergy } from "~/lib/medications/deleteAllergy";
import { useCloseProfileSheet } from "../../profileSheet";
import { AllergyForm } from "../AllergyForm";
import { AllergyGone } from "../AllergyGone";

// Shared by web + native. `…/profile/allergies/:allergyId`: writers change
// one of the recipient's allergies, or remove it. A save offers Undo
// (`recordEdit`), which writes the old values back; Remove is at once, with
// Undo in the toast (lib/medications/deleteAllergy.ts). Local writes, so it
// works offline. A viewer, or an allergy that's gone, lands on the profile.

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  if (!group.canWrite) throw redirect(appUrls.profile(group.id));
  const { db } = context.get(sessionContext);
  const rows = await loadAllergyRows(db, group.id, params.allergyId);
  if (!rows[0] || !toAllergy(rows[0])) throw redirect(appUrls.profile(group.id));
  return { rows, all: await loadAllergies(db, group.id) };
}

export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const action = allergyActionFromForm(await request.formData());
  if (!action || !("allergyId" in action) || action.allergyId !== params.allergyId)
    return { ok: false, error: textOf(profilePages)("errors.nothingToDo"), issues: [] };
  if (action.intent === "remove") return deleteAllergy(db, action.allergyId);
  const { allergyId, substance, reaction, severity } = action;
  const before = await liveAllergy(db, allergyId);
  const result = await updateAllergy(db, allergyId, { substance, reaction, severity });
  if (!result.ok || !before) return result;
  // Undo writes the changed fields back through the same save.
  const saved = (await liveAllergy(db, allergyId)) ?? before;
  recordEdit({
    groupId: group.id,
    name: saved.substance,
    key: `recipient_allergy:${allergyId}`,
    before,
    after: { substance: saved.substance, reaction: saved.reaction, severity: saved.severity },
    write: (prior) => updateAllergy(db, allergyId, prior),
  });
  return result;
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function EditAllergySheet({ loaderData, params }: Route.ComponentProps) {
  const t = useText(profilePages);
  const close = useCloseProfileSheet(params.groupId);
  const live = useAllergy(params.groupId, params.allergyId, loaderData.rows);
  // Removed by its own Remove: the form stays until the sheet closes, rather than saying it's gone.
  const [removing, setRemoving] = useState<LocalAllergy | null>(null);
  const allergy = live ?? removing;
  const { allergies } = useAllergies(params.groupId, loaderData.all);
  const remover = useFetcher<ActionResult>();
  const removed = remover.state === "idle" ? remover.data : undefined;
  useEffect(() => {
    if (removed?.ok) close();
  }, [removed, close]);
  // A refused Remove leaves it there, its changes guarded again.
  const refused = removed !== undefined && !removed.ok;
  const remove = (shown: LocalAllergy) => {
    setRemoving(shown);
    void remover.submit(
      { [ALLERGY_FIELD.intent]: "remove", [ALLERGY_FIELD.allergyId]: shown.id },
      { method: "post" },
    );
  };
  return (
    <Sheet
      // Its own Remove leaves nothing to discard.
      guardChanges={!removing || refused}
      isOpen
      onOpenChange={(open) => !open && close()}
      title={allergy ? t("allergies.edit", { substance: allergy.substance }) : t("allergies.editFallback")}
    >
      {allergy ? (
        <>
          <AllergyForm
            allergy={allergy}
            groupAllergies={allergies}
            onDone={close}
            onCancel={close}
            onRemove={() => remove(allergy)}
          />
          {refused && <Message tone="error">{removed.error}</Message>}
        </>
      ) : (
        <AllergyGone onClose={close} />
      )}
    </Sheet>
  );
}
