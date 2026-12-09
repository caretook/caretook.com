import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";
import type { LocalAllergy } from "~/lib/medications/allergies.sync";

import { common as commonText, profilePages } from "@caretook/data/i18n";
import { useCallback, useState } from "react";
import { redirect } from "react-router";
import { Button, Sheet, TITLE_SECTION } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { recordEdit } from "~/lib/app-shell/editUndo";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { sessionContext } from "~/lib/auth/session";
import {
  addAllergy,
  liveAllergy,
  loadAllergies,
  setNoKnownAllergies,
  updateAllergy,
  useAllergies,
} from "~/lib/medications/allergies.sync";
import { deleteAllergy } from "~/lib/medications/deleteAllergy";
import { useCloseProfileSheet } from "../profileSheet";
import { allergyActionFromForm } from "~/lib/medications/allergyActions";
import { AllergyForm } from "./AllergyForm";
import { AllergyList } from "./AllergyList";

// Shared by web + native. `…/profile/allergies`: the recipient's allergies in
// a sheet over the profile (opened from its Allergies section, from the
// Medications summary's Manage link, or the old `medications/<tab>/allergies`
// URL). Writers add, edit and remove allergies, and record "No known
// allergies" while there are none; adding one clears it. Remove is at once,
// with Undo in the toast (lib/medications/deleteAllergy.ts); an edit's save
// offers Undo too (`recordEdit`). Local writes
// (lib/medications/allergies.sync.ts), so it works offline. A viewer lands
// on the profile.

export async function clientLoader({ context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  if (!group.canWrite) throw redirect(appUrls.profile(group.id));
  const { db } = context.get(sessionContext);
  return loadAllergies(db, group.id);
}

export async function clientAction({ request, context }: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const action = allergyActionFromForm(await request.formData());
  if (!action) return { ok: false, error: textOf(profilePages)("errors.nothingToDo"), issues: [] };
  switch (action.intent) {
    case "create": {
      const { substance, reaction, severity } = action;
      return addAllergy(db, group.id, { substance, reaction, severity });
    }
    case "update": {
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
    case "remove":
      return deleteAllergy(db, action.allergyId);
    case "noKnown":
      return setNoKnownAllergies(db, group.id, action.on);
  }
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function AllergiesSheet({ loaderData, params }: Route.ComponentProps) {
  const close = useCloseProfileSheet(params.groupId);
  const { recipient } = useGroup();
  const t = useText(profilePages);
  const common = useText(commonText);
  const { allergies, state } = useAllergies(params.groupId, loaderData);
  const [editing, setEditing] = useState<LocalAllergy | null>(null);
  // Each add starts a fresh form.
  const [added, setAdded] = useState(0);
  const stopEditing = useCallback(() => setEditing(null), []);
  const addDone = useCallback(() => setAdded((n) => n + 1), []);
  const who = recipient?.displayName;

  return (
    <Sheet
      guardChanges="[data-allergy-form]"
      isOpen
      onOpenChange={(open) => !open && close()}
      title={who ? t("allergies.titleFor", { name: who }) : t("allergies.title")}
    >
      <div className="space-y-5" data-allergies-sheet>
        <AllergyList state={state} onEdit={setEditing} />
        <section aria-labelledby="allergy-form-heading" className="space-y-1">
          <h3 id="allergy-form-heading" className={TITLE_SECTION}>
            {editing ? t("allergies.edit", { substance: editing.substance }) : t("allergies.add")}
          </h3>
          {editing ? (
            <AllergyForm
              key={editing.id}
              allergy={editing}
              groupAllergies={allergies}
              onDone={stopEditing}
              onCancel={stopEditing}
            />
          ) : (
            <AllergyForm key={`new-${added}`} groupAllergies={allergies} onDone={addDone} />
          )}
        </section>
        <div className="flex justify-end">
          <Button onClick={() => close()} data-allergies-done="">
            {common("actions.done")}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
