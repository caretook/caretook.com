import type { LegalDocument } from "@caretook/data/domain";
import { LEGAL_DOCUMENTS } from "@caretook/data/domain";

// Where the legal pages open: the sign-up checkbox (`legalHref`) and account
// settings' Legal card (`legalLinks`). The web build serves them itself; the
// native build has no marketing pages, so they open on the web's origin
// (`VITE_API_ORIGIN`). Pure, imports no marketing code, tested.

export const legalHref = (document: LegalDocument, apiOrigin?: string | null) =>
  `${apiOrigin?.replace(/\/+$/, "") ?? ""}${LEGAL_DOCUMENTS[document].path}`;

/** The consent words' lookup of a page's name (`useText(consents)`), where it isn't English. */
type DocumentNames = (key: `legal.documents.${LegalDocument}`) => string;

/** Every legal page, in order, as `{ label, href }`; the label is English unless `t` names the pages. */
export const legalLinks = (apiOrigin?: string | null, t?: DocumentNames) =>
  (Object.keys(LEGAL_DOCUMENTS) as LegalDocument[]).map((document) => ({
    label: t ? t(`legal.documents.${document}`) : LEGAL_DOCUMENTS[document].label,
    href: legalHref(document, apiOrigin),
  }));
