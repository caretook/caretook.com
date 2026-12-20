import type { Route } from "./+types/route";

import { profile as profileText } from "@caretook/data/i18n";
import { Sheet } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { RoutineForm } from "../RoutineForm";
import { useCloseProfileSheet } from "../profileSheet";
import { loadRecipientSheet, saveRecipientSheet } from "../recipientSheet";

// Shared by web + native. `…/profile/routine`: the sheet over the profile
// where writers edit the daily routine (`recipientSheet.ts` is its guard and
// save). Only the fields they changed are sent.

export const clientLoader = ({ params, context }: Route.ClientLoaderArgs) =>
  loadRecipientSheet(context, params.groupId);

export const clientAction = async ({ request, params, context }: Route.ClientActionArgs) =>
  saveRecipientSheet(context, params.groupId, await request.formData(), "routine");

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function RoutineSheet({ loaderData, params }: Route.ComponentProps) {
  const close = useCloseProfileSheet(params.groupId);
  const t = useText(profileText);
  return (
    <Sheet guardChanges isOpen onOpenChange={(open) => !open && close()} title={t("routine.title")}>
      <RoutineForm key={loaderData.userId} profile={loaderData.profile} onDone={close} onCancel={close} />
    </Sheet>
  );
}
