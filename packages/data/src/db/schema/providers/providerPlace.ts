import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";

import { foreignKey, index, pgTable, unique, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { uuidV5 } from "../../../domain/core/uuidV5";
import { audits, timestamps } from "../core/columns";
import { providerSchema } from "./provider";

// The places a person (or a lab) works at: one row per (provider, place),
// many to many. Both ends are providers of one group: the place end a place,
// the other a person or a lab (`canBeAt`).
//
// The id is derived from the pair (`providerPlaceId`), so two devices that
// link the same pair offline write the same row, and replays land on it.
// Unlinking deletes the row. Soft-deleting either end keeps it (readers join
// live rows only), so an Undo of the delete brings the places back.

/** The namespace for link ids (a fixed, random UUID; never change it). */
export const PROVIDER_PLACE_NAMESPACE = "5b0c7f52-6e0b-4f0e-9d43-0b8a6f6f2c1d";

/** A link's id: the version 5 UUID of its provider and place ids, in that order. Case-insensitive in its inputs. */
export const providerPlaceId = (providerId: string, placeId: string) =>
  uuidV5(`${providerId.toLowerCase()}:${placeId.toLowerCase()}`, PROVIDER_PLACE_NAMESPACE);

export const providerPlaceSchema = pgTable(
  "provider_place",
  {
    // Always given: providerPlaceId(providerId, placeId).
    id: uuid("id").primaryKey(),
    groupId: uuid("group_id").notNull(),
    providerId: uuid("provider_id").notNull(),
    placeId: uuid("place_id").notNull(),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // Both ends must be in the link's group; a hard delete of either removes the link.
    foreignKey({
      name: "provider_place_provider_fk",
      columns: [t.groupId, t.providerId],
      foreignColumns: [providerSchema.groupId, providerSchema.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "provider_place_place_fk",
      columns: [t.groupId, t.placeId],
      foreignColumns: [providerSchema.groupId, providerSchema.id],
    }).onDelete("cascade"),
    unique("provider_place_provider_place_unique").on(t.providerId, t.placeId),
    // A place's people.
    index("provider_place_place_idx").on(t.placeId),
  ],
);

export type ProviderPlaceSchema = typeof providerPlaceSchema;
export type ProviderPlaceSelect = InferSelectModel<ProviderPlaceSchema>;
export type ProviderPlaceInsert = Omit<InferInsertModel<ProviderPlaceSchema>, ProtectedField>;
export type ProviderPlace = ProviderPlaceSelect;

/**
 * Say a provider works at a place. `id`, when given (a device's upload), must
 * be the pair's derived id.
 */
export const providerPlaceLinkZSchema = z
  .strictObject({
    id: z.uuid().optional(),
    groupId: z.uuid(),
    providerId: z.uuid(),
    placeId: z.uuid(),
  })
  .refine((v) => !v.id || v.id.toLowerCase() === providerPlaceId(v.providerId, v.placeId), {
    path: ["id"],
    error: "A link's id comes from its provider and place",
  });
export type ProviderPlaceLinkInput = z.input<typeof providerPlaceLinkZSchema>;
