import type { Route } from "./+types/route";
import type { Answered } from "~/lib/auth/refusedFor";

import { settings } from "@caretook/data/i18n";
import { hasContactDetails } from "@caretook/data/domain";
import { SettingsCard, SettingsPage } from "~/components/settings";
import { Notice } from "~/components/ui";
import { contactDetailsSaver } from "~/lib/app-shell/me";
import { load, toActionResult } from "~/lib/core/api";
import { contactFromForm, issuesForRows } from "~/lib/core/contactForm";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { settingsMeta } from "../settingsTitle";
import { FOR_USER_FIELD, refusedFor } from "~/lib/auth/refusedFor";
import { ContactForm } from "./ContactForm";
import { loadSharingGroup, SharingLink } from "./SharingLink";

// `/app/settings/contact` (profiles), Account's Contact tab: your phones, a contact email and an
// address, entered once. The page says that every group you're in sees them, so
// its save agrees to that (`agreed`); until then they show only in the groups
// you had shared them with. A group's own details for you are on its Members
// page. Shared by web + native. They aren't synced (only what a group sees
// is), so the page reads and saves through the API: online only. A save also
// keeps on this device whether there are any (it ends the contact nudge).

export const meta = () => settingsMeta("contact");

export async function clientLoader({ request, context }: Route.ClientLoaderArgs) {
  const { db, user } = context.get(sessionContext);
  const sharing = await loadSharingGroup(db, user.id);
  try {
    const contact = await load(request, rpc.me.contact(undefined, { context: { forUser: user.id } }));
    return { online: true as const, userId: user.id, contact, signInEmail: user.email, sharing };
  } catch (e) {
    // fetch fails with a TypeError when there's no connection.
    if (e instanceof TypeError)
      return { online: false as const, userId: user.id, contact: null, signInEmail: user.email, sharing };
    throw e;
  }
}

/**
 * Save as the user the form was shown to, not the session's: its check may
 * have found someone else since. Refused because they've signed in (or
 * perhaps have), nothing loads again, since that would put their details in
 * the place of what was typed.
 */
export async function clientAction({ request, context }: Route.ClientActionArgs): Promise<Answered> {
  const form = await request.formData();
  const forUser = formString(form, FOR_USER_FIELD);
  const { input, phoneRows } = contactFromForm(form);
  const saved = contactDetailsSaver(forUser);
  try {
    const contact = await rpc.me.updateContact({ ...input, agreed: true }, { context: { forUser } });
    // Only for whoever this device is signed in as.
    if (context.get(sessionContext).user.id === forUser) saved(contact.hasContactDetails);
    return { ok: true };
  } catch (e) {
    if (e instanceof TypeError) return { ok: false, error: textOf(settings)("contact.offline"), issues: [] };
    const result = toActionResult(e);
    if (result.ok || !result.issues.length) return refusedFor(e, forUser, result);
    return {
      ...result,
      error: textOf(settings)("contact.check"),
      issues: issuesForRows(result.issues, phoneRows),
    };
  }
}

export default function ContactSettings({ loaderData }: Route.ComponentProps) {
  const t = useText(settings);
  const { online, userId, contact, signInEmail, sharing } = loaderData;
  return (
    <SettingsPage
      id="contact"
      tabbed
      title={t("accountTabs.contact")}
      offlineNotice={online ? undefined : t("contact.offline")}
    >
      <SettingsCard>
        <p className="text-muted text-sm">{t("contact.help")}</p>
        {contact && !contact.agreed && hasContactDetails(contact) && (
          <Notice tone="warning" role="none" data-not-shown="">
            {t("contact.notShown")}
          </Notice>
        )}
        <SharingLink userId={userId} {...sharing} />
        {contact && <ContactForm userId={userId} contact={contact} signInEmail={signInEmail} />}
      </SettingsCard>
    </SettingsPage>
  );
}
