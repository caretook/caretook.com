import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";

import { ORPCError } from "@orpc/client";
import { settings } from "@caretook/data/i18n";
import { data } from "react-router";
import { SettingsCard, SettingsPage } from "~/components/settings";
import { load, toActionResult } from "~/lib/core/api";
import { contactFromForm, issuesForRows } from "~/lib/core/contactForm";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { settingsMeta } from "../settingsTitle";
import { whoseSession } from "../account/whoseSession";
import { ContactForm, FOR_USER_FIELD } from "./ContactForm";

// `/app/settings/contact` (profiles): your phones, a contact email and an
// address, entered once. Each care group sees only what you choose on its
// Members page. Shared by web + native. They aren't synced (only what you
// share is), so the page reads and saves through the API: online only.

export const meta = () => settingsMeta("contact");

export async function clientLoader({ request, context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  try {
    const contact = await load(request, rpc.me.contact(undefined, { context: { forUser: user.id } }));
    return { online: true as const, userId: user.id, contact, signInEmail: user.email };
  } catch (e) {
    // fetch fails with a TypeError when there's no connection.
    if (e instanceof TypeError)
      return { online: false as const, userId: user.id, contact: null, signInEmail: user.email };
    throw e;
  }
}

/** A save's result; with a 4xx status, one after which nothing loads again. */
type Saved = ActionResult | ReturnType<typeof data<ActionResult>>;

/**
 * Save as the user the form was shown to, not the session's: its check may
 * have found someone else since. Refused because they've signed in (or
 * perhaps have), nothing loads again, since that would put their details in
 * the place of what was typed.
 */
export async function clientAction({ request }: Route.ClientActionArgs): Promise<Saved> {
  const form = await request.formData();
  const forUser = formString(form, FOR_USER_FIELD);
  const { input, phoneRows } = contactFromForm(form);
  try {
    await rpc.me.updateContact(input, { context: { forUser } });
    return { ok: true };
  } catch (e) {
    if (e instanceof TypeError) return { ok: false, error: textOf(settings)("contact.offline"), issues: [] };
    const result = toActionResult(e);
    if (e instanceof ORPCError && e.code === "UNAUTHORIZED") {
      const whose = await whoseSession(forUser);
      return whose === "another" || whose === "unknown" ? data(result, { status: 401 }) : result;
    }
    if (result.ok || !result.issues.length) return result;
    return {
      ...result,
      error: textOf(settings)("contact.check"),
      issues: issuesForRows(result.issues, phoneRows),
    };
  }
}

export default function ContactSettings({ loaderData }: Route.ComponentProps) {
  const t = useText(settings);
  const { online, userId, contact, signInEmail } = loaderData;
  return (
    <SettingsPage
      id="contact"
      title={t("pages.contact.label")}
      offlineNotice={online ? undefined : t("contact.offline")}
    >
      <SettingsCard>
        <p className="text-muted text-sm">{t("contact.help")}</p>
        {contact && <ContactForm userId={userId} contact={contact} signInEmail={signInEmail} />}
      </SettingsCard>
    </SettingsPage>
  );
}
