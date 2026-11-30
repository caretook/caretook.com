import type { ContactValues } from "@caretook/data/schema";
import type { ActionResult } from "~/lib/core/api";

import { settings } from "@caretook/data/i18n";
import { CONTACT_LIMITS } from "@caretook/data/schema";
import { useFetcher } from "react-router";
import { PhoneFields } from "~/components/contact";
import { SaveRow } from "~/components/settings";
import { Field } from "~/components/ui";
import { CONTACT_FIELD } from "~/lib/core/contactForm";
import { useText } from "~/lib/i18n/useText";

/** The field that names the user the form was shown to. */
export const FOR_USER_FIELD = "forUser";

/**
 * Your contact details: phone numbers, a contact email (your sign-in email
 * stays private unless you type it here) and an address. Keyed on the saved
 * values, so a save (or a change on another device) refills the form, and on
 * the user, whom a save names: never someone who has signed in since.
 */
export function ContactForm({
  userId,
  contact,
  signInEmail,
}: {
  userId: string;
  contact: ContactValues;
  signInEmail: string;
}) {
  const t = useText(settings);
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
  const issues = result && !result.ok ? result.issues : [];
  const issueFor = (path: string) => issues.find((issue) => issue.path === path)?.message;
  const emailError = issueFor(CONTACT_FIELD.contactEmail);
  const addressError = issueFor(CONTACT_FIELD.address);

  return (
    <fetcher.Form
      key={JSON.stringify([userId, contact])}
      method="post"
      noValidate
      className="space-y-3"
      data-contact-form=""
    >
      <input type="hidden" name={FOR_USER_FIELD} value={userId} />
      <PhoneFields
        initial={contact.phones.length ? contact.phones : undefined}
        issues={issues}
        labelPlaceholder={t("contact.phoneLabelExample")}
      />
      <Field
        kind="input"
        label={t("contact.email")}
        help={t("contact.emailHelp", { email: signInEmail })}
        error={emailError}
      >
        {(control) => (
          <input
            {...control}
            name={CONTACT_FIELD.contactEmail}
            type="email"
            defaultValue={contact.contactEmail ?? ""}
            maxLength={CONTACT_LIMITS.email}
            autoComplete="email"
          />
        )}
      </Field>
      <Field kind="textarea" label={t("contact.address")} error={addressError}>
        {(control) => (
          <textarea
            {...control}
            name={CONTACT_FIELD.address}
            rows={3}
            defaultValue={contact.address ?? ""}
            maxLength={CONTACT_LIMITS.address}
            autoComplete="street-address"
          />
        )}
      </Field>
      <SaveRow busy={busy} result={result} />
    </fetcher.Form>
  );
}
