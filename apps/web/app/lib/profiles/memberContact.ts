import type { SharedField } from "@caretook/data/schema";
import type { ContactAction } from "../providers/contactActions";

import {
  callAction,
  isFax,
  mailtoHref,
  mapsHref,
  phoneLabelText,
  textAction,
} from "../providers/contactActions";
import type { SharedContact } from "@caretook/data/domain";
import { careText, type Words } from "@caretook/data/i18n";
import { activeWords } from "../i18n/useWords";
import { parsePhones } from "./phones";

// Members' contact details on a group's Members page (profiles): what the
// group sees for each member (the synced `member_contact_share` row) as
// links. Pure, so web:unit tests it.

/** A member's share row's columns, as the device has them. */
export type ShareColumns = {
  share_phones: string | null;
  share_email: string | null;
  share_address: string | null;
};

/** What the group sees for a member, from their synced share row (none: nothing). */
export const memberShare = (row: ShareColumns): SharedContact => {
  const phones = parsePhones(row.share_phones);
  return {
    phones: phones.length ? phones : null,
    email: row.share_email?.trim() || null,
    address: row.share_address?.trim() || null,
  };
};

/** One line of a member's contact details: the link (null for a fax), what it shows, a caption, and a text action for numbers. */
export type MemberContactLine = {
  field: SharedField;
  action: ContactAction | null;
  /** What the line shows: the number, the email, the address on one line. */
  text: string;
  /** A number's label ("Mobile"), or null. */
  caption: string | null;
  /** Text this number; null for anything else. */
  sms: ContactAction | null;
};

/** An address on one line. */
export const oneLine = (address: string) =>
  address
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(", ");

/**
 * A member's contact details as links: each number (call, with a text action
 * beside it), then the email and the address (maps). Only what makes a link, and a fax as text.
 */
export const memberContactLines = (
  name: string,
  share: SharedContact,
  words: Words = activeWords(),
): MemberContactLine[] => {
  const t = words.of(careText);
  const lines: MemberContactLine[] = [];
  for (const phone of share.phones ?? []) {
    const action = callAction(name, phone, words);
    if (!action && !isFax(phone, words)) continue;
    lines.push({
      field: "phones",
      action,
      text: phone.number.trim(),
      caption: phoneLabelText(phone.label, words) || null,
      sms: textAction(name, phone, words),
    });
  }
  const mailto = share.email ? mailtoHref(share.email) : null;
  if (share.email && mailto)
    lines.push({
      field: "email",
      action: { kind: "email", href: mailto, label: t("contact.email", { name }), value: share.email },
      text: share.email.trim(),
      caption: null,
      sms: null,
    });
  const maps = share.address ? mapsHref(share.address) : null;
  if (share.address && maps)
    lines.push({
      field: "address",
      action: { kind: "map", href: maps, label: t("contact.map", { name }), value: share.address },
      text: oneLine(share.address),
      caption: null,
      sms: null,
    });
  return lines;
};
