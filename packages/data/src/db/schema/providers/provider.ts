import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { ProtectedField } from "../core/columns";

import {
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { z } from "zod";
import { careGroupSchema } from "../care-groups/careGroup";
import { userSchema } from "../auth/user";
import { audits, enumCheck, id, timestamps } from "../core/columns";
import { uuidV5 } from "../../../domain/core/uuidV5";

// A care group's directory of providers: clinicians, practices and
// facilities, pharmacies, labs, people who help (an aide, a relative, a friend,
// a neighbor) and other contacts (the insurer's nurse line). Each belongs to one group; nothing is shared across
// groups.
//
// Shaped for PowerSync like timeline_entry: `group_id` on the row, ids made
// on the device, and soft deletes (`deleted_at`) so a removal reaches every
// device and entries linked to it can still show its name, greyed.

/** `person` is someone, and `place` somewhere, saved by name alone: the kind isn't set yet. */
export const PROVIDER_TYPES = [
  "clinician",
  "practice",
  "pharmacy",
  "lab",
  "other",
  "aide",
  "relative",
  "friend",
  "neighbor",
  "person",
  "place",
] as const;
export type ProviderType = (typeof PROVIDER_TYPES)[number];

/** The types that are places; every other one is a person. */
export const PLACE_TYPES = [
  "practice",
  "pharmacy",
  "lab",
  "place",
] as const satisfies readonly ProviderType[];

/** Whether a provider of this type is a place, which people can be at. */
export const isPlaceType = (type: string) => (PLACE_TYPES as readonly string[]).includes(type);

/** Whether a provider of this type is a person, who can be assigned things. An unknown type (a newer app's) isn't. */
export const isPersonType = (type: string) =>
  (PROVIDER_TYPES as readonly string[]).includes(type) && !isPlaceType(type);

/** Whether a provider of this type can say where they work: a person, or a lab (at any place but a lab). */
export const canHavePlaces = (type: string) => isPersonType(type) || type === "lab";

/**
 * Whether a provider of type `type` can be at a place of type `placeType`. A
 * lab is never at another lab, so no chain of places is longer than two and
 * none loops.
 */
export const canBeAt = (type: string, placeType: string) =>
  canHavePlaces(type) && isPlaceType(placeType) && !(type === "lab" && placeType === "lab");

export const PROVIDER_STATUSES = ["current", "past"] as const;
export type ProviderStatus = (typeof PROVIDER_STATUSES)[number];

const BUSINESS_TYPES: readonly string[] = [
  "clinician",
  "practice",
  "pharmacy",
  "lab",
] satisfies readonly ProviderType[];

/**
 * Whether a contact's own phones, address and website may reach a connected
 * assistant or fill an event's place: a clinician's, practice's, pharmacy's or
 * lab's are a business directory's, unless they are a member (`memberId`) or
 * an emergency contact, whose numbers never go there; anyone else (an aide, a neighbor, an
 * "other" contact) can be a private person, and a place whose kind isn't set can be someone's home. A list, so a new type isn't let in.
 */
export const sharesContactDetails = ({
  type,
  memberId,
  emergencyRank,
}: {
  type: ProviderType;
  memberId: string | null;
  emergencyRank: number | null;
}) => BUSINESS_TYPES.includes(type) && !memberId && emergencyRank === null;

/** The types a care period can be at, a medication filled at and quick entry's "at …" name. */
export const PRACTICE_TYPES = ["practice", "pharmacy"] as const satisfies readonly ProviderType[];
export const isPracticeType = (type: string): type is (typeof PRACTICE_TYPES)[number] =>
  (PRACTICE_TYPES as readonly string[]).includes(type);

const TREATING_TYPES: readonly string[] = [
  "clinician",
  "practice",
  "pharmacy",
  "aide",
  "other",
] satisfies readonly ProviderType[];

/**
 * Whether a provider of this type may be set as diagnosing or managing a condition: a lab only runs
 * tests, and a relative, a friend, a neighbor, or a person or place whose kind isn't set doesn't treat.
 */
export const canTreatConditions = (type: string) => TREATING_TYPES.includes(type);

/** Refusals of a condition's provider, the same on the device and the server. */
export const CANT_TREAT_MESSAGE =
  "Labs, relatives, friends and neighbors can't diagnose or manage a condition";
export const BAD_CONDITION_PROVIDER_MESSAGE = "Choose a contact in this care group";
export const PROVIDER_GONE_MESSAGE = "That contact is gone. It may have been deleted.";

/** The field issue when a place's new type won't do for those at it, the same on the device and the server. */
export const PRACTICE_IN_USE_ISSUE = {
  path: "type",
  message: "People are linked to this place. Move them to another place first.",
} as const;

/**
 * Why a place can't be deleted while live providers are at it: the same on
 * the device and the server (providerService:practiceHasProviders).
 */
export const PRACTICE_HAS_PROVIDERS_MESSAGE =
  "People are linked to this place. Move them to another place, or delete them, first.";

/** Why a contact who is a member can't be deleted: the same on the device and the server (providerService:linkedToMember). */
export const LINKED_TO_MEMBER_MESSAGE =
  "This contact is merged with a member of the group. Separate them first.";

/** Why someone on the emergency list can't become a place: the same on the device and the server (providerService:onEmergencyList). */
export const ON_EMERGENCY_LIST_MESSAGE =
  "This person is an emergency contact. Remove them from the emergency contacts first.";

/** The namespace for app-made contacts' ids (a fixed, random UUID; never change it). */
export const MEMBER_CONTACT_NAMESPACE = "a77f6e06-4fc2-4fb4-9f25-a9fc85609775";

/**
 * The id of the contact the app makes for a member nobody saved, to hold the
 * first note or tag on them: the version 5 UUID of the group and the account,
 * so two devices offline make the same row. Case-insensitive in its inputs.
 */
export const memberContactId = (groupId: string, userId: string) =>
  uuidV5(`${groupId.toLowerCase()}:${userId.toLowerCase()}`, MEMBER_CONTACT_NAMESPACE);

/** Whether the app made this contact for the member it names: its name is theirs, not one the group saved. */
export const isAppMadeContact = (contact: { id: string; groupId: string; memberUserId: string | null }) =>
  !!contact.memberUserId && contact.id === memberContactId(contact.groupId, contact.memberUserId);

/** A labelled phone number ("Office", "Fax", "After hours"). */
export type ProviderPhone = { label: string; number: string };

const timestampColumn = (name: string) =>
  timestamp(name, { precision: 3, mode: "string", withTimezone: true });

export const providerSchema = pgTable(
  "provider",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    type: text("type", { enum: PROVIDER_TYPES }).notNull(),
    name: text("name").notNull(),
    // A clinician's specialty, or another contact's role.
    specialty: text("specialty"),
    // Where they worked when it was one place only: neither read nor written
    // (`provider_place` holds the places), and dropped by a later migration.
    practiceId: uuid("practice_id"),
    phones: jsonb("phones").$type<ProviderPhone[]>().notNull().default([]),
    email: text("email"),
    // Multi-line.
    address: text("address"),
    website: text("website"),
    // When a place is open, in its own words, on one line. Places only.
    hours: text("hours"),
    status: text("status", { enum: PROVIDER_STATUSES }).notNull().default("current"),
    // Pinned on top of the list. Any number may be. (`primary` is an SQL keyword.)
    isPrimary: boolean("is_primary").notNull().default(false),
    // The account this person turned out to have. It counts (they are the
    // member) only while that account is a member of the group: every reader
    // asks for that. Set by the system, through contactMemberService.
    memberUserId: uuid("member_user_id").references(() => userSchema.id, { onDelete: "set null" }),
    // Their place in the order the group calls in an emergency, among the
    // members' (null: not on the list). Set by the system.
    emergencyRank: integer("emergency_rank"),
    deletedAt: timestampColumn("deleted_at"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // Target of composite FKs (practice_id, links, documents), so anything
    // attached to a provider is guaranteed to be in the provider's group.
    unique("provider_group_id_id_unique").on(t.groupId, t.id),
    // The practice must be in the same group. NO ACTION: providers are only
    // ever soft-deleted; deleting the group removes them all at once.
    foreignKey({
      name: "provider_practice_fk",
      columns: [t.groupId, t.practiceId],
      foreignColumns: [t.groupId, t.id] as [AnyPgColumn, AnyPgColumn],
    }),
    index("provider_group_name_idx").on(t.groupId, t.name),
    index("provider_member_user_idx").on(t.memberUserId),
    enumCheck("provider_type_check", t.type, PROVIDER_TYPES),
    enumCheck("provider_status_check", t.status, PROVIDER_STATUSES),
  ],
);

export type ProviderSchema = typeof providerSchema;
export type ProviderSelect = InferSelectModel<ProviderSchema>;
export type ProviderInsert = Omit<InferInsertModel<ProviderSchema>, ProtectedField>;
export type ProviderUpdate = Partial<ProviderInsert>;
export type Provider = ProviderSelect;

// ---------------------------------------------------------------------------
// Zod schemas (client-safe): the same rules run in forms, on the device and
// on the server.
// ---------------------------------------------------------------------------

export const PROVIDER_LIMITS = {
  name: 200,
  specialty: 120,
  phones: 6,
  phoneLabel: 40,
  phoneNumber: 40,
  email: 254,
  address: 500,
  website: 500,
  hours: 200,
} as const;

/** Optional text: trimmed, and empty means none (null). */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

// Digits with the usual separators, an optional leading +, and an optional
// extension ("x123", "ext. 123", "#123").
const PHONE_RE = /^\+?[\d\s().-]*\d[\d\s().-]*(?:\s*(?:x|ext\.?|#)\s*\d+)?$/i;

export const providerPhoneZSchema = z.strictObject({
  label: z.string().trim().max(PROVIDER_LIMITS.phoneLabel).default(""),
  number: z
    .string()
    .trim()
    .min(1, { error: "Enter a phone number" })
    .max(PROVIDER_LIMITS.phoneNumber)
    .regex(PHONE_RE, { error: "Use digits, spaces, ( ) - . and an optional + or extension" }),
});

export const providerPhonesZSchema = z
  .array(providerPhoneZSchema)
  .max(PROVIDER_LIMITS.phones, { error: `At most ${PROVIDER_LIMITS.phones} phone numbers` });

/**
 * A website as typed: `https://` is assumed when there's no scheme. Only
 * http and https, with a host that has a dot ("clinic.example").
 */
export const isWebsite = (value: string) => {
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".");
  } catch {
    return false;
  }
};

export const providerEmailZSchema = z
  .string()
  .trim()
  .max(PROVIDER_LIMITS.email)
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || z.email().safeParse(v).success, { error: "Enter an email address" });

const website = optionalText(PROVIDER_LIMITS.website).refine((v) => v === null || isWebsite(v), {
  error: "Enter a web address, like clinic.example",
});

/** One line, whatever was pasted. */
const hours = optionalText(PROVIDER_LIMITS.hours).transform((v) => v?.replace(/\s+/g, " ") ?? null);

/** Every content field, as stored. */
const providerFields = {
  type: z.enum(PROVIDER_TYPES),
  name: z.string().trim().min(1, { error: "Enter a name" }).max(PROVIDER_LIMITS.name),
  specialty: optionalText(PROVIDER_LIMITS.specialty),
  phones: providerPhonesZSchema.default([]),
  email: providerEmailZSchema,
  address: optionalText(PROVIDER_LIMITS.address),
  website,
  hours,
  status: z.enum(PROVIDER_STATUSES).default("current"),
  isPrimary: z.boolean().default(false),
};

/** Only a place has hours. */
const hoursFit = (v: { type: ProviderType; hours: string | null }) => v.hours === null || isPlaceType(v.type);
const HOURS_ISSUE = { path: ["hours"], error: "Only a place has hours" };

/** A provider's content. Used on create, and on update against the merged row. */
export const providerContentZSchema = z.object(providerFields).refine(hoursFit, HOURS_ISSUE);
export type ProviderContent = z.output<typeof providerContentZSchema>;
export type ProviderContentInput = z.input<typeof providerContentZSchema>;

/** Create input. `id` may come from an offline device. */
export const providerCreateZSchema = z
  .object({ id: z.uuid().optional(), groupId: z.uuid(), ...providerFields })
  .refine(hoursFit, HOURS_ISSUE);
export type ProviderCreateInput = z.input<typeof providerCreateZSchema>;

/**
 * Upsert input (PowerSync's upload queue): a create whose `id` is required.
 * `memberUserId` only on the contact the app makes for a member (`memberContactId`).
 */
export const providerUpsertZSchema = z
  .object({ id: z.uuid(), groupId: z.uuid(), memberUserId: z.uuid().nullish(), ...providerFields })
  .refine(hoursFit, HOURS_ISSUE);
export type ProviderUpsertInput = z.input<typeof providerUpsertZSchema>;

/** Update input: any content field. The group never changes. */
export const providerUpdateZSchema = z.strictObject({
  type: providerFields.type.optional(),
  name: providerFields.name.optional(),
  specialty: z.string().nullish(),
  phones: providerPhonesZSchema.optional(),
  email: z.string().nullish(),
  address: z.string().nullish(),
  website: z.string().nullish(),
  hours: z.string().nullish(),
  status: providerFields.status.unwrap().optional(),
  isPrimary: z.boolean().optional(),
});
export type ProviderUpdateInput = z.input<typeof providerUpdateZSchema>;

/** Parse `phones` as stored (jsonb, or JSON text on a device); anything malformed is no phones. */
export const parseProviderPhones = (value: unknown): ProviderPhone[] => {
  let raw = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      return [];
    }
  }
  const parsed = providerPhonesZSchema.safeParse(raw);
  return parsed.success ? parsed.data : [];
};
