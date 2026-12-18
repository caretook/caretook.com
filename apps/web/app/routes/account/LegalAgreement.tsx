import { consents } from "@caretook/data/i18n";
import { CheckField, LINK } from "~/components/ui/plain";
import { legalHref } from "~/lib/auth/legalLinks";
import { RichText } from "~/lib/i18n/RichText";

/**
 * The checkbox's sentence, in the language in use (the `consents` text, which keeps the versioned English
 * word for word). Its links open in a new tab, so the form keeps what was typed.
 */
export function LegalAgreement() {
  const link = (document: "terms" | "privacy" | "healthDataPrivacy") => (
    // eslint-disable-next-line jsx-a11y/anchor-has-content -- RichText puts the sentence's words inside.
    <a
      className={LINK}
      href={legalHref(document, import.meta.env.VITE_API_ORIGIN)}
      target="_blank"
      rel="noopener noreferrer"
    />
  );
  return (
    <RichText
      of={consents}
      k="legal.agree"
      parts={{ terms: link("terms"), privacy: link("privacy"), healthDataPrivacy: link("healthDataPrivacy") }}
    />
  );
}

/**
 * The checkbox every page asking for Caretook's terms shows (`legal`, required): the invite's sign-up and
 * consent, and the terms page. `error` is the server's refusal of an unticked box.
 */
export function LegalBox({ error }: { error?: string }) {
  return (
    <CheckField
      className="mt-3 text-sm"
      name="legal"
      required
      nativeRequired
      error={error}
      data-legal-box=""
      label={<LegalAgreement />}
    />
  );
}
