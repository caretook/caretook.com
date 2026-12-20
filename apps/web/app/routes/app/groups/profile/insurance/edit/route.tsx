import type { Route } from "./+types/route";

import { profilePages } from "@caretook/data/i18n";
import { redirect } from "react-router";
import { Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { loadDetailsSheet } from "../../detailsSheet";
import { InsuranceForm } from "../../InsuranceForm";
import { useCloseProfileSheet } from "../../profileSheet";
import { REMOVE_PLAN, removePlan, savePlan } from "../insuranceSheet";

// Shared by web + native. `…/profile/insurance/:planId`: the sheet over the
// profile where writers change or remove one insurance plan. Anyone else, or
// a plan that's gone, lands on the profile.

export const clientLoader = async ({ params, context }: Route.ClientLoaderArgs) => {
  const { userId, details } = await loadDetailsSheet(context, params.groupId);
  const plan = details.insurance.find((p) => p.id === params.planId);
  if (!plan) throw redirect(appUrls.profile(params.groupId));
  return { userId, plan };
};

export const clientAction = async ({ request, params, context }: Route.ClientActionArgs) => {
  const form = await request.formData();
  const save = form.get("intent") === REMOVE_PLAN ? removePlan : savePlan;
  return save(context, params.groupId, form, params.planId);
};

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function EditInsurancePlanSheet({ loaderData, params }: Route.ComponentProps) {
  const close = useCloseProfileSheet(params.groupId);
  const t = useText(profilePages);
  const { userId, plan } = loaderData;
  return (
    <Sheet
      guardChanges
      isOpen
      onOpenChange={(open) => !open && close()}
      title={t("insurance.edit", { insurer: plan.insurer })}
    >
      <InsuranceForm
        key={`${userId} ${plan.id}`}
        plan={plan}
        rank={plan.rank}
        onDone={close}
        onCancel={close}
        removeIntent={REMOVE_PLAN}
      />
    </Sheet>
  );
}
