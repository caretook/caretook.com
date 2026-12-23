import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { EntryRole } from "../../../domain/timeline/groupRoles";
import type { ProtectedField } from "../core/columns";

import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { uuidV5 } from "../../../domain/core/uuidV5";
import { audits, timestamps } from "../core/columns";
import { providerSchema } from "../providers/provider";
import { entryRoleCheck, entryRoleZSchema } from "../timeline/entryMember";
import { appointmentSeriesSchema } from "./appointmentSeries";

// A repeating event's roles on every visit: what each new visit copies. A row
// with no one (`user_id` and `contact_id` null) says the role is needed on every
// visit; a row with a member, or a saved person without an account
// (`contact_id`), says they have it on every visit (their standing claim).
// One of each per (series, role). A visit's own needs and people stay
// its own rows (`timeline_entry_need`, `timeline_entry_member`): these are
// never read as a visit's state.
//
// Ids are derived (`seriesRoleId`), so two devices that write the same row
// offline write the same id. `from_series_id` is the series a split copied a
// holder row from: the server accepts another member's standing claim only
// in the split's own write, when that series holds them in the same role.

/** The namespace for the rows' ids (a fixed, random UUID; never change it). */
export const SERIES_ROLE_NAMESPACE = "42d6d81c-d220-429b-9301-a0e4522822ef";

/**
 * A row's id: the version 5 UUID of its series and role, and its member for a
 * standing claim (null: the need). Case-insensitive in the ids.
 */
export const seriesRoleId = (seriesId: string, role: EntryRole, userId: string | null) =>
  uuidV5(
    userId === null
      ? `${seriesId.toLowerCase()}:${role}`
      : `${seriesId.toLowerCase()}:${role}:${userId.toLowerCase()}`,
    SERIES_ROLE_NAMESPACE,
  );

/** A saved person's row id, in the same namespace: `contact:` keeps it apart from any member's and the need's. */
export const seriesContactRoleId = (seriesId: string, role: EntryRole, contactId: string) =>
  uuidV5(`${seriesId.toLowerCase()}:${role}:contact:${contactId.toLowerCase()}`, SERIES_ROLE_NAMESPACE);

/** Who a row names: a member, a saved person, or no one (the need). */
export type SeriesRoleHolder = { userId?: string | null; contactId?: string | null };

/** A row's id by who it names: the need's when no one. */
export const seriesHolderRoleId = (
  seriesId: string,
  role: EntryRole,
  { userId, contactId }: SeriesRoleHolder,
): string =>
  contactId ? seriesContactRoleId(seriesId, role, contactId) : seriesRoleId(seriesId, role, userId ?? null);

export const appointmentSeriesRoleSchema = pgTable(
  "appointment_series_role",
  {
    // seriesHolderRoleId(seriesId, role, { userId, contactId }).
    id: uuid("id").primaryKey(),
    groupId: uuid("group_id").notNull(),
    seriesId: uuid("series_id").notNull(),
    role: text("role").$type<EntryRole>().notNull(),
    // The member taking the role on every visit; null, with no saved person: the role is needed.
    // No FK (as `created_by`): nothing changes when the member leaves.
    userId: uuid("user_id"),
    // The saved person (a provider of a person type) with the role on every visit.
    contactId: uuid("contact_id"),
    // The series a split copied this row from. Hand-edited to ON DELETE SET
    // NULL ("from_series_id") in the migration: deleting it keeps the copy.
    fromSeriesId: uuid("from_series_id"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // The series must be in the row's group; a hard delete of it removes the row.
    foreignKey({
      name: "appointment_series_role_series_fk",
      columns: [t.groupId, t.seriesId],
      foreignColumns: [appointmentSeriesSchema.groupId, appointmentSeriesSchema.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "appointment_series_role_from_series_fk",
      columns: [t.groupId, t.fromSeriesId],
      foreignColumns: [appointmentSeriesSchema.groupId, appointmentSeriesSchema.id],
    }),
    foreignKey({
      name: "appointment_series_role_contact_fk",
      columns: [t.groupId, t.contactId],
      foreignColumns: [providerSchema.groupId, providerSchema.id],
    }),
    // The contact FK's check, when a provider is deleted.
    index("appointment_series_role_group_contact_idx").on(t.groupId, t.contactId),
    check("appointment_series_role_one_holder", sql`num_nonnulls(${t.userId}, ${t.contactId}) <= 1`),
    entryRoleCheck("appointment_series_role_role_check", t.role),
    // One need per (series, role); also the series FK's cascade.
    uniqueIndex("appointment_series_role_need_unique")
      .on(t.seriesId, t.role)
      .where(sql`${t.userId} IS NULL AND ${t.contactId} IS NULL`),
    // One standing taker per (series, role).
    uniqueIndex("appointment_series_role_holder_unique")
      .on(t.seriesId, t.role)
      .where(sql`${t.userId} IS NOT NULL OR ${t.contactId} IS NOT NULL`),
    // The from-series FK's check, when a series is deleted.
    index("appointment_series_role_from_series_idx")
      .on(t.groupId, t.fromSeriesId)
      .where(sql`${t.fromSeriesId} IS NOT NULL`),
  ],
);

export type AppointmentSeriesRoleSchema = typeof appointmentSeriesRoleSchema;
export type AppointmentSeriesRoleSelect = InferSelectModel<AppointmentSeriesRoleSchema>;
export type AppointmentSeriesRoleInsert = Omit<InferInsertModel<AppointmentSeriesRoleSchema>, ProtectedField>;
export type AppointmentSeriesRole = AppointmentSeriesRoleSelect;

/**
 * A role on every visit of a series: its need (no one named), or a member's
 * or saved person's standing claim (`fromSeriesId`: a split's copy). `id`, when given (a
 * device's upload), must be the derived one.
 */
export const seriesRoleZSchema = z
  .strictObject({
    id: z.uuid().optional(),
    groupId: z.uuid(),
    seriesId: z.uuid(),
    role: entryRoleZSchema,
    userId: z.uuid().nullish(),
    contactId: z.uuid().nullish(),
    fromSeriesId: z.uuid().nullish(),
  })
  .refine((v) => v.userId == null || v.contactId == null, {
    path: ["contactId"],
    error: "A series role names one person",
  })
  .refine((v) => !v.id || v.id.toLowerCase() === seriesHolderRoleId(v.seriesId, v.role, v), {
    path: ["id"],
    error: "A series role's id comes from its series, role and person",
  })
  .refine((v) => v.fromSeriesId == null || v.userId != null || v.contactId != null, {
    path: ["fromSeriesId"],
    error: "Only a person's row is copied from another series",
  });
export type SeriesRoleInput = z.input<typeof seriesRoleZSchema>;
