import type { Route } from "./+types/route";

import { profilePages } from "@caretook/data/i18n";
import { Sheet } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { BasicsForm } from "../BasicsForm";
import { useCloseProfileSheet } from "../profileSheet";
import { loadRecipientSheet, saveRecipientSheet } from "../recipientSheet";

// Shared by web + native. `…/profile/basics`: the sheet over the profile
// where writers edit the name, preferred name, birthday and the medical
// basics (`recipientSheet.ts` is its guard and save).

export const clientLoader = ({ params, context }: Route.ClientLoaderArgs) =>
  loadRecipientSheet(context, params.groupId);

export const clientAction = async ({ request, params, context }: Route.ClientActionArgs) =>
  saveRecipientSheet(context, params.groupId, await request.formData(), "basics");

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function BasicsSheet({ loaderData, params }: Route.ComponentProps) {
  const close = useCloseProfileSheet(params.groupId);
  const t = useText(profilePages);
  return (
    <Sheet guardChanges isOpen onOpenChange={(open) => !open && close()} title={t("edit.profile")}>
      <BasicsForm key={loaderData.userId} profile={loaderData.profile} onDone={close} onCancel={close} />
    </Sheet>
  );
}
