import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";

import { profilePages } from "@caretook/data/i18n";
import { redirect } from "react-router";
import { Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { addAllergy, loadAllergies, useAllergies } from "~/lib/medications/allergies.sync";
import { allergyActionFromForm } from "~/lib/medications/allergyActions";
import { useCloseProfileSheet } from "../../profileSheet";
import { AllergyForm } from "../AllergyForm";

// Shared by web + native. `…/profile/allergies/new`: the sheet over the
// profile where writers add one of the recipient's allergies; adding one
// clears "No known allergies". A local write
// (lib/medications/allergies.sync.ts), so it works offline. A viewer lands on
// the profile.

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
  if (action?.intent !== "create")
    return { ok: false, error: textOf(profilePages)("errors.nothingToDo"), issues: [] };
  const { substance, reaction, severity } = action;
  return addAllergy(db, group.id, { substance, reaction, severity });
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function NewAllergySheet({ loaderData, params }: Route.ComponentProps) {
  const t = useText(profilePages);
  const close = useCloseProfileSheet(params.groupId);
  const { recipient } = useGroup();
  const { allergies } = useAllergies(params.groupId, loaderData);
  const who = recipient?.displayName;
  return (
    <Sheet
      guardChanges
      isOpen
      onOpenChange={(open) => !open && close()}
      title={who ? t("allergies.addFor", { name: who }) : t("allergies.add")}
    >
      <AllergyForm groupAllergies={allergies} onDone={close} onCancel={close} />
    </Sheet>
  );
}
