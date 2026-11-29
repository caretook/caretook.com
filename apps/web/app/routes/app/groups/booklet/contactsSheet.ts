import type { OutsideContact, ProviderPhone, ProviderStatus, ProviderType } from "@caretook/data/schema";
import type { EmergencyMemberRow } from "~/lib/profiles/emergencyList";

import { emergencyEntries } from "~/lib/profiles/emergencyList";
import { parsePhones } from "~/lib/profiles/memberContact";

// The care team contacts page's view model: who to call, in the order the
// page prints it. Call first (the group's emergency order, its primary
// contact marked), the care team (every member with their relationship and
// the phones they share), the providers to call (current clinicians and
// practices; an after-hours number listed again under its own heading) and
// the pharmacies. A section with nothing in it is left out. Pure: the page
// renders it from the device's copy.

/** A member as the device has them: their emergency place and what they share. */
export type ContactsMemberRow = EmergencyMemberRow;

export type ContactsProviderInput = {
  id: string;
  type: ProviderType;
  name: string;
  specialty?: string | null;
  phones: readonly ProviderPhone[];
  status: ProviderStatus;
  deletedAt?: string | null;
};

/** A number to print, with its label ("Mobile") or null. */
export type ContactsPhone = { label: string | null; number: string };

export type ContactsSection =
  | {
      id: "callFirst";
      title: "Call first";
      entries: {
        key: string;
        position: number;
        name: string;
        relationship: string | null;
        phones: ContactsPhone[];
        isPrimary: boolean;
      }[];
    }
  | {
      id: "careTeam";
      title: "Care team";
      members: { userId: string; name: string; relationship: string | null; phones: ContactsPhone[] }[];
    }
  | {
      id: "providers";
      title: "Providers to call";
      providers: { id: string; name: string; specialty: string | null; phones: ContactsPhone[] }[];
      /** Every after-hours number again, with whose it is. */
      afterHours: { key: string; name: string; phone: ContactsPhone }[];
    }
  | {
      id: "pharmacies";
      title: "Pharmacies";
      pharmacies: { id: string; name: string; phones: ContactsPhone[] }[];
    };

/** A phone's label says it's the after-hours line ("After hours", "after-hours", "Afterhours"). */
export const AFTER_HOURS = /after.?hours/i;

const blank = (text: string | null | undefined) => text?.trim() || null;

const phonesOf = (phones: readonly { label?: string | null; number: string }[]): ContactsPhone[] =>
  phones.flatMap((p) => {
    const number = p.number.trim();
    return number ? [{ label: blank(p.label), number }] : [];
  });

/** Who to call: providers this build shows, not removed and not past. */
const toCall = (providers: readonly ContactsProviderInput[], types: readonly ProviderType[]) =>
  types.flatMap((type) => providers.filter((p) => p.type === type && !p.deletedAt && p.status === "current"));

/**
 * The page's sections. `outsideContacts` are the recipient's outside contacts
 * when this member reads them, else none; `providers` come in the
 * directory's display order and keep it within each type.
 */
export const contactsSheet = ({
  members,
  outsideContacts,
  providers,
}: {
  members: readonly ContactsMemberRow[];
  outsideContacts: readonly OutsideContact[];
  providers: readonly ContactsProviderInput[];
}): ContactsSection[] => {
  const sections: ContactsSection[] = [];

  const entries = emergencyEntries(members, outsideContacts).map((e, i) => ({
    key: e.key,
    position: i + 1,
    name: e.name,
    relationship: e.relationship,
    phones: phonesOf(e.phones),
    isPrimary: e.isPrimary,
  }));
  if (entries.length) sections.push({ id: "callFirst", title: "Call first", entries });

  const team = members
    .map((m) => ({
      userId: m.user_id,
      name: m.name?.trim() || "Member",
      relationship: blank(m.relationship),
      phones: phonesOf(parsePhones(m.share_phones)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId));
  if (team.length) sections.push({ id: "careTeam", title: "Care team", members: team });

  const clinicians = toCall(providers, ["clinician", "practice"]).map((p) => ({
    id: p.id,
    name: p.name,
    specialty: blank(p.specialty),
    phones: phonesOf(p.phones),
  }));
  if (clinicians.length) {
    const afterHours = clinicians.flatMap((p) =>
      p.phones
        .filter((phone) => phone.label && AFTER_HOURS.test(phone.label))
        .map((phone, i) => ({ key: `${p.id}:${i}`, name: p.name, phone })),
    );
    sections.push({ id: "providers", title: "Providers to call", providers: clinicians, afterHours });
  }

  const pharmacies = toCall(providers, ["pharmacy"]).map((p) => ({
    id: p.id,
    name: p.name,
    phones: phonesOf(p.phones),
  }));
  if (pharmacies.length) sections.push({ id: "pharmacies", title: "Pharmacies", pharmacies });

  return sections;
};
