import type { Words } from "@caretook/data/i18n";
import type { ProviderPhone } from "@caretook/data/schema";

import { providerShell } from "@caretook/data/i18n";
import { textOf } from "../i18n/text";

// One-tap ways to reach a provider: the `href`s for calling, emailing, mapping
// their address and opening their website, with the accessible names the
// buttons carry ("Call Dr. Alvarez, office"). Pure: no React here, so the
// list, the provider page and later screens share it, and web:unit tests it.
// `words` is the last argument; without it a name is in the language in use.
// (`ENGLISH` would load `words.ts` with every app page.)

export type ContactAction = {
  kind: "call" | "text" | "email" | "map" | "website";
  href: string;
  /** The control's accessible name. */
  label: string;
  /** What the action reaches (the number, address…), for a tooltip or visible text. */
  value: string;
};

// "x214", "ext. 214", "extension 214" at the end of a number.
const EXTENSION = /\s*(?:x|ext\.?|extension)\s*(\d+)\s*$/i;

/**
 * A `tel:` link for a number as people type it: digits and a leading `+`
 * are kept. An extension ("x214", "ext. 214") is dialled after a pause
 * (`,`), which phone dialers follow. Null when there are no digits.
 */
export const telHref = (number: string): string | null => {
  const ext = EXTENSION.exec(number);
  const main = ext ? number.slice(0, ext.index) : number;
  const digits = main.replace(/\D/g, "");
  if (!digits) return null;
  const plus = main.trim().startsWith("+") ? "+" : "";
  return `tel:${plus}${digits}${ext ? `,${ext[1]}` : ""}`;
};

/**
 * An `sms:` link for a number: its digits and a leading `+`, without an
 * extension (a text can't dial one), with `message` written out to send.
 * Null when there are no digits.
 */
export const smsHref = (number: string, message?: string): string | null => {
  const ext = EXTENSION.exec(number);
  const main = ext ? number.slice(0, ext.index) : number;
  const digits = main.replace(/\D/g, "");
  if (!digits) return null;
  // "?&": iPhones once read only "&body=", Android only "?body=".
  const body = message ? `?&body=${encodeURIComponent(message)}` : "";
  return `sms:${main.trim().startsWith("+") ? "+" : ""}${digits}${body}`;
};

/** A `mailto:` link, or null for an empty address. */
export const mailtoHref = (email: string): string | null => {
  const address = email.trim();
  return address ? `mailto:${encodeURI(address)}` : null;
};

/**
 * A maps search for an address (lines joined with commas). Google Maps'
 * search URL opens the maps app on phones and the site elsewhere.
 */
export const mapsHref = (address: string): string | null => {
  const query = address
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(", ");
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : null;
};

/**
 * A website as a link: `https://` added when no scheme is given. Only http
 * and https links are made (never `javascript:` or the like).
 */
export const websiteHref = (website: string): string | null => {
  const text = website.trim();
  if (!text) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
};

const textIn = (words: Words | undefined) => (words ? words.of(providerShell) : textOf(providerShell));

/** The usual phone labels as they're saved (English), and what each is called on screen. */
const PHONE_LABEL_KEYS = {
  Office: "office",
  Mobile: "mobile",
  "Front desk": "frontDesk",
  "Nurse line": "nurseLine",
  "After hours": "afterHours",
  Refills: "refills",
  Fax: "fax",
} as const;

/** The usual labels a phone's label box suggests, as saved. */
export const PHONE_LABELS = Object.keys(PHONE_LABEL_KEYS) as (keyof typeof PHONE_LABEL_KEYS)[];

const isPhoneLabel = (label: string): label is keyof typeof PHONE_LABEL_KEYS =>
  Object.hasOwn(PHONE_LABEL_KEYS, label);

/** A saved phone label as shown: a usual one is translated, a typed one stays as typed. */
export const phoneLabelText = (saved: string, words?: Words) => {
  const label = saved.trim();
  return isPhoneLabel(label) ? textIn(words)(`phone.${PHONE_LABEL_KEYS[label]}`) : label;
};

/**
 * A typed phone label as saved, the way back from `phoneLabelText`: a usual
 * one's name on screen (or its English one), in any case, is its English key;
 * anything else is kept, trimmed.
 */
export const phoneLabelKey = (typed: string, words?: Words) => {
  const label = typed.trim();
  const folded = label.toLowerCase();
  return (
    PHONE_LABELS.find(
      (key) => folded === key.toLowerCase() || folded === phoneLabelText(key, words).toLowerCase(),
    ) ?? label
  );
};

/** Whether a number is labelled a fax: it's shown, but nobody calls or texts it. */
export const isFax = (phone: ProviderPhone, words?: Words) => phoneLabelKey(phone.label, words) === "Fax";

/** The number to call first: the first that isn't a fax. */
export const firstToCall = (phones: readonly ProviderPhone[], words?: Words) =>
  phones.find((phone) => !isFax(phone, words));

/** "Call Dr. Alvarez, office", or "Call Dr. Alvarez" for an unlabelled number. */
export const callLabel = (name: string, phone: ProviderPhone, words?: Words) => {
  const t = textIn(words);
  const label = phoneLabelText(phone.label, words).toLowerCase();
  return label ? t("callNumber", { name, label }) : t("call", { name });
};

/** The action for one of a provider's numbers, or null when it can't be dialled or is a fax. */
export const callAction = (name: string, phone: ProviderPhone, words?: Words): ContactAction | null => {
  const href = isFax(phone, words) ? null : telHref(phone.number);
  return href ? { kind: "call", href, label: callLabel(name, phone, words), value: phone.number } : null;
};

/** "Text Sam, mobile", or "Text Sam" for an unlabelled number. */
export const textLabel = (name: string, phone: ProviderPhone, words?: Words) => {
  const t = textIn(words);
  const label = phoneLabelText(phone.label, words).toLowerCase();
  return label ? t("textNumber", { name, label }) : t("text", { name });
};

/** A text message to one of someone's numbers, or null when it has no digits or is a fax. */
export const textAction = (name: string, phone: ProviderPhone, words?: Words): ContactAction | null => {
  const href = isFax(phone, words) ? null : smsHref(phone.number);
  return href ? { kind: "text", href, label: textLabel(name, phone, words), value: phone.number } : null;
};

export type Contactable = {
  name: string;
  phones: ProviderPhone[];
  email: string | null;
  address: string | null;
  website?: string | null;
};

const emailAction = (name: string, email: string | null, words?: Words): ContactAction | null => {
  const href = email ? mailtoHref(email) : null;
  return href && email
    ? { kind: "email", href, label: textIn(words)("email", { name }), value: email }
    : null;
};

const mapAction = (name: string, address: string | null, words?: Words): ContactAction | null => {
  const href = address ? mapsHref(address) : null;
  return href && address
    ? { kind: "map", href, label: textIn(words)("map", { name }), value: address }
    : null;
};

const websiteAction = (
  name: string,
  website: string | null | undefined,
  words?: Words,
): ContactAction | null => {
  const href = website ? websiteHref(website) : null;
  return href && website
    ? { kind: "website", href, label: textIn(words)("website", { name }), value: website }
    : null;
};

const present = (actions: (ContactAction | null)[]) => actions.filter((a): a is ContactAction => a !== null);

/**
 * A list row's quick actions: call the first number (never a fax), email, and map the
 * address, each only when there's something to reach. (Websites and the
 * other numbers are on the provider's page.)
 */
export const quickActions = (
  { name, phones, email, address }: Contactable,
  words?: Words,
): ContactAction[] => {
  const phone = firstToCall(phones, words);
  return present([
    phone ? callAction(name, phone, words) : null,
    emailAction(name, email, words),
    mapAction(name, address, words),
  ]);
};

/** A contacts list's own actions: call, and for a place directions too. */
export const listActions = (contact: Contactable, { place }: { place: boolean }, words?: Words) =>
  quickActions(contact, words).filter(({ kind }) => kind === "call" || (place && kind === "map"));

/** Every way to reach a provider: each number but a fax, then email, address and website. */
export const allActions = (
  { name, phones, email, address, website }: Contactable,
  words?: Words,
): ContactAction[] =>
  present([
    ...phones.map((phone) => callAction(name, phone, words)),
    emailAction(name, email, words),
    mapAction(name, address, words),
    websiteAction(name, website, words),
  ]);

/** What a number offers on its owner's page: a call, and a text to a mobile; a fax nothing. */
export const phoneActions = (name: string, phone: ProviderPhone, words?: Words): ContactAction[] =>
  present([
    callAction(name, phone, words),
    phoneLabelKey(phone.label, words) === "Mobile" ? textAction(name, phone, words) : null,
  ]);

/** One visible contact detail: the action (null for a fax, which only shows), its text and an optional caption. */
export type ContactDetail = {
  action: ContactAction | null;
  /** What shows: the number, the address on one line, the email. */
  text: string;
  /** A number's label ("Office"), shown muted after it; null when there's none. */
  caption: string | null;
};
/** A detail that is a link. */
export type ContactLink = ContactDetail & { action: ContactAction };

const phoneText = (phone: ProviderPhone, words?: Words) => ({
  text: phone.number.trim(),
  caption: phoneLabelText(phone.label, words) || null,
});

const callDetail = (name: string, phone: ProviderPhone, words?: Words): ContactLink | null => {
  const action = callAction(name, phone, words);
  return action ? { action, ...phoneText(phone, words) } : null;
};

const mapDetail = (name: string, address: string | null, words?: Words): ContactLink | null => {
  const action = mapAction(name, address, words);
  if (!action) return null;
  const text = action.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(", ");
  return { action, text, caption: null };
};

/**
 * Every contact detail as visible links (Easy mode's search result): each
 * number (with its label), then the address (lines joined with commas) and
 * the email, each only when it makes a link, but a fax, which shows as text. The website stays on the
 * provider's page.
 */
export const contactDetails = (
  { name, phones, email, address }: Contactable,
  words?: Words,
): ContactDetail[] => {
  const details = [
    ...phones.map((phone) =>
      isFax(phone, words) ? { action: null, ...phoneText(phone, words) } : callDetail(name, phone, words),
    ),
    mapDetail(name, address, words),
  ].filter((d): d is ContactDetail => d !== null);
  const mail = emailAction(name, email, words);
  if (mail) details.push({ action: mail, text: mail.value.trim(), caption: null });
  return details;
};

/**
 * A Full directory row's contact line (B-940): the first number that isn't a fax and the
 * address as visible links, and the email as an icon button. Each is null
 * when it can't make a link.
 */
export const rowContact = ({ name, phones, email, address }: Contactable, words?: Words) => {
  const phone = firstToCall(phones, words);
  return {
    call: phone ? callDetail(name, phone, words) : null,
    map: mapDetail(name, address, words),
    email: emailAction(name, email, words),
  };
};
