import type { Route } from "./+types/route";

import { profilePages } from "@caretook/data/i18n";
import { Sheet } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { nextRank } from "../../detailsFormData";
import { loadDetailsSheet } from "../../detailsSheet";
import { InsuranceForm } from "../../InsuranceForm";
import { useCloseProfileSheet } from "../../profileSheet";
import { savePlan } from "../insuranceSheet";

// Shared by web + native. `…/profile/insurance/new`: the sheet over the
// profile where writers (owners, admins, caretakers) add an insurance plan.
// Anyone else lands on the profile.

export const clientLoader = async ({ params, context }: Route.ClientLoaderArgs) => {
  const { userId, details } = await loadDetailsSheet(context, params.groupId);
  return { userId, rank: nextRank(details.insurance) };
};

export const clientAction = async ({ request, params, context }: Route.ClientActionArgs) =>
  savePlan(context, params.groupId, await request.formData());

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function NewInsurancePlanSheet({ loaderData, params }: Route.ComponentProps) {
  const close = useCloseProfileSheet(params.groupId);
  const t = useText(profilePages);
  return (
    <Sheet guardChanges isOpen onOpenChange={(open) => !open && close()} title={t("insurance.add")}>
      <InsuranceForm key={loaderData.userId} rank={loaderData.rank} onDone={close} onCancel={close} />
    </Sheet>
  );
}
