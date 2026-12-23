import type { NewProviderDraft } from "@caretook/data";

import {
  canHavePlaces,
  isError,
  newError,
  newItemPreview,
  PROVIDER_LIMITS,
  PROVIDER_TYPES,
  providerPhoneZSchema,
  providerPlaceService,
  PROVIDER_STATUSES,
  providerService,
  withTransaction,
} from "@caretook/data";
import { z } from "zod";
import { linkTo, providerPath } from "../links";
import { defineTool, WRITE_ANNOTATIONS } from "../registry";
import { asMember } from "./shared";
import { foldSearchText } from "@caretook/data/domain";

// add_provider: a member's assistant adds a clinician,
// practice, pharmacy, lab, helper or other contact to the group's directory with the Add
// provider sheet's fields and checks (`providerService.create` and
// `providerPlaceService.setPlaces` as the member, in one transaction). No email or primary: those stay the sheet's. A live provider of the
// same type and name is answered, not added again or changed.

const text = (max: number, what: string) => z.string().max(max).optional().describe(what);

/** The most places a call can say someone works at. */
export const PLACES_MAX = 10;

const fields = z.object({
  type: z
    .enum(PROVIDER_TYPES)
    .default("clinician")
    .describe(
      "clinician (a person who treats), practice, pharmacy, lab (a lab that does tests), aide, relative, friend, neighbor, person (someone whose kind isn't known), place (somewhere whose kind isn't known) or other. Default: clinician.",
    ),
  name: z
    .string()
    .trim()
    .min(1)
    .max(PROVIDER_LIMITS.name)
    .describe('The name as people say it: "Dr. Maya Chen", "Riverside Dialysis".'),
  specialty: text(PROVIDER_LIMITS.specialty, 'What they do: "Cardiology", "Home health aide".'),
  placeIds: z
    .array(z.uuid())
    .max(PLACES_MAX)
    .optional()
    .describe(
      "Where a person works, or the practice or pharmacy a lab is at: the ids of the practices, pharmacies, labs or places from list_providers, any number of them. None on a practice, a pharmacy or a place.",
    ),
  phones: z
    .array(providerPhoneZSchema)
    .max(PROVIDER_LIMITS.phones)
    .optional()
    .describe(
      `Up to ${PROVIDER_LIMITS.phones} phone numbers, each a number and an optional label ("Office").`,
    ),
  address: text(PROVIDER_LIMITS.address, "A street address."),
  website: text(PROVIDER_LIMITS.website, 'A web address, like "clinic.example".'),
  status: z
    .enum(PROVIDER_STATUSES)
    .default("current")
    .describe("current, or past: no longer seen; it goes under past. Default: current."),
});

// Refused here, before the ids are looked at: an import's trial then finds it with the places still to come.
const input = fields.refine((v) => !v.placeIds?.length || canHavePlaces(v.type), {
  path: ["placeIds"],
  error: "Only a person or a lab can be at a place",
});

/** A name as the duplicate check compares it: folded, its spacing collapsed. */
const nameKey = (name: string) => foldSearchText(name).replace(/\s+/g, " ").trim();

export const addProvider = defineTool({
  name: "add_provider",
  title: "Add a provider",
  description:
    "Add a clinician, practice, pharmacy, lab (a lab that does tests), aide, relative, friend, neighbor or other contact to the care group's provider directory: type, name, specialty, the places they work at, phone numbers, address, website and current or past. A person can work at several places, each a practice's, pharmacy's, lab's or place's id from list_providers; check list_providers first, since one of the same type and name isn't added twice. Ask the member before calling.",
  scope: "readWrite",
  input,
  annotations: WRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const directory = await providerService.list(asMember(ctx), { groupId: ctx.groupId });
    if (isError(directory)) return directory;
    const providerUrl = (id: string) => linkTo(ctx.origin, providerPath(ctx.groupId, id));

    const key = nameKey(args.name);
    const same = directory.data.find((p) => p.type === args.type && nameKey(p.name) === key);
    if (same) {
      const url = providerUrl(same.id);
      return {
        text: [`Already in the directory, nothing added: ${same.name}`, url].join("\n"),
        structured: { providerId: same.id, alreadyThere: true, url },
      };
    }

    const placeIds = [...new Set(args.placeIds)];
    const provider = await withTransaction(async (tx) => {
      const created = await providerService.create(
        { ...asMember(ctx), tx },
        {
          groupId: ctx.groupId,
          type: args.type,
          name: args.name,
          specialty: args.specialty,
          phones: args.phones,
          address: args.address,
          website: args.website,
          status: args.status,
        },
      );
      if (isError(created) || !created || !placeIds.length) return created;
      const placed = await providerPlaceService.setPlaces(
        { ...asMember(ctx), tx },
        { groupId: ctx.groupId, providerId: created.id, placeIds },
      );
      return isError(placed) ? placed : created;
    }, asMember(ctx));
    if (isError(provider)) return provider;
    if (!provider) return newError({ code: "providerService:notFound" });

    const draft: NewProviderDraft = {
      kind: "provider",
      type: provider.type,
      name: provider.name,
      specialty: provider.specialty,
      practiceId: placeIds[0] ?? null,
      phone: provider.phones[0]?.number ?? null,
      address: provider.address,
    };
    // Every place's name: the draft itself names one at most.
    const places = directory.data.filter((p) => placeIds.includes(p.id)).map((p) => p.name);
    const preview = newItemPreview(draft, () => places.join(", "));
    const url = providerUrl(provider.id);
    const line = [preview.title, preview.detail].filter(Boolean).join(" · ");
    return {
      text: [`Added ${provider.status === "past" ? "past " : ""}provider: ${line}`, url].join("\n"),
      structured: { providerId: provider.id, preview, url },
    };
  },
});
