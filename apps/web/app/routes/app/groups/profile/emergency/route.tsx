import type { Route } from "./+types/route";
import type { ShouldRevalidateFunctionArgs } from "react-router";
import type { ActionResult } from "~/lib/core/api";
import type { ProfileSaved } from "~/lib/profiles/profileSave";

import { profilePages } from "@caretook/data/i18n";
import { useMemo } from "react";
import { Sheet } from "~/components/ui";
import { memberDetailsQuery } from "~/lib/care-groups/members.sync";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { EmergencyForm } from "../EmergencyForm";
import { loadEmergencySheet, PHONE_INTENT, saveEmergencySheet, saveMemberPhones } from "../emergencySheet";
import { shouldRevalidate as sheetRevalidates } from "~/lib/core/revalidate";
import { useCloseProfileSheet } from "../profileSheet";

// Shared by web + native. `…/profile/emergency`: the sheet over the profile
// where owners and admins build the emergency list: members, saved people
// and new ones, each with a phone (one without gets a number there), the order, and the
// primary contact. It starts from the device's copy and saves online.
// Anyone else lands on the profile.

export const clientLoader = ({ request, params, context }: Route.ClientLoaderArgs) =>
  loadEmergencySheet(context, params.groupId, request.url);

export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ProfileSaved> {
  const form = await request.formData();
  return form.get("intent") === PHONE_INTENT
    ? saveMemberPhones(context, params.groupId, form)
    : saveEmergencySheet(context, params.groupId, form);
}

/** A number saved in the sheet leaves it open, so it loads the members again. The list's own save closes it. */
export const shouldRevalidate = (args: ShouldRevalidateFunctionArgs) =>
  args.formData?.get("intent") === PHONE_INTENT
    ? (args.actionResult as ActionResult | undefined)?.ok === true
    : sheetRevalidates(args);

export default function EmergencySheet({ loaderData, params }: Route.ComponentProps) {
  const close = useCloseProfileSheet(params.groupId);
  const t = useText(profilePages);
  // Live: a number saved here that syncs back late still makes its member addable.
  const query = useMemo(() => memberDetailsQuery(params.groupId), [params.groupId]);
  const members = useLiveQuery(query.sql, query.params, loaderData.members);
  return (
    <Sheet guardChanges isOpen onOpenChange={(open) => !open && close()} title={t("sections.emergency")}>
      <EmergencyForm
        key={loaderData.userId}
        members={members}
        contacts={loaderData.contacts}
        add={loaderData.add}
        addMemberId={loaderData.addMemberId}
        onDone={close}
        onCancel={close}
      />
    </Sheet>
  );
}
