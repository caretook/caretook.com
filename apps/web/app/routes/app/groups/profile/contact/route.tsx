import type { Route } from "./+types/route";
import type { ProfileSaved } from "~/lib/profiles/profileSave";

import { profilePages } from "@caretook/data/i18n";
import { Sheet } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { formString } from "~/lib/core/form";
import { issuesForRows, phonesFromForm } from "~/lib/core/contactForm";
import { parseRecipientContact } from "../detailsFormData";
import { loadDetailsSheet, saveDetails } from "../detailsSheet";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { useCloseProfileSheet } from "../profileSheet";
import { RecipientContactForm } from "../RecipientContactForm";

// Shared by web + native. `…/profile/contact`: the sheet over the profile
// where writers (owners, admins, caretakers) edit the recipient's phones,
// email and address. It starts from the device's copy and saves online
// through `careGroup.updateRecipientDetails`. Anyone else lands on the profile.

export const clientLoader = ({ params, context }: Route.ClientLoaderArgs) =>
  loadDetailsSheet(context, params.groupId);

export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ProfileSaved> {
  const form = await request.formData();
  const parsed = parseRecipientContact(form);
  if (!parsed.ok) return parsed;
  const { phoneRows } = phonesFromForm(form);
  return saveDetails(context, params.groupId, formString(form, FOR_USER_FIELD), parsed.data, (issues) =>
    issuesForRows(issues, phoneRows),
  );
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function ContactSheet({ loaderData, params }: Route.ComponentProps) {
  const close = useCloseProfileSheet(params.groupId);
  const t = useText(profilePages);
  return (
    <Sheet guardChanges isOpen onOpenChange={(open) => !open && close()} title={t("edit.contact")}>
      <RecipientContactForm
        key={loaderData.userId}
        details={loaderData.details}
        onDone={close}
        onCancel={close}
      />
    </Sheet>
  );
}
