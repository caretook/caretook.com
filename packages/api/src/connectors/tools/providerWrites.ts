import type { Provider } from "@caretook/data";
import type { ToolContext } from "../registry";

import {
  isError,
  newError,
  PROVIDER_LIMITS,
  PROVIDER_STATUSES,
  PROVIDER_TYPES,
  providerPhoneZSchema,
  providerService,
  sharesContactDetails,
} from "@caretook/data";
import { z } from "zod";
import { linkTo, providerPath, providersPath } from "../links";
import { defineTool, OVERWRITE_ANNOTATIONS } from "../registry";
import { asMember } from "./shared";

// update_provider and remove_provider: a member's assistant edits or deletes
// one of the group's providers through providerService as the member (its
// checks and its SQL scope decide). The answer shows a provider as
// list_providers does: a clinician's, practice's, pharmacy's or lab's phones
// and address, any other person's name and role only, never an email.

const notFound = () => newError({ code: "providerService:notFound" });

/** A live provider in the grant's group, else the service's not-found (another group's id too). */
const providerHere = async (ctx: ToolContext, id: string) => {
  const found = await providerService.getById(asMember(ctx), id);
  if (isError(found)) return found;
  if (!found || found.groupId !== ctx.groupId) return notFound();
  return found;
};

/** A provider's answer line, by list_providers' rule. */
const shown = async (ctx: ToolContext, p: Provider) => {
  const practice = p.practiceId ? await providerService.getById(asMember(ctx), p.practiceId) : null;
  if (isError(practice)) return practice;
  const business = sharesContactDetails(p.type);
  const provider = {
    id: p.id,
    type: p.type,
    name: p.name,
    specialty: p.specialty,
    practice: practice?.name ?? null,
    status: p.status,
    primary: p.isPrimary,
    phones: business ? p.phones : [],
    address: business ? p.address : null,
    website: business ? p.website : null,
  };
  const about = [
    provider.type,
    provider.specialty,
    provider.practice,
    provider.status === "past" ? "past" : null,
  ]
    .filter(Boolean)
    .join(", ");
  const phones = provider.phones.map((n) => (n.label ? `${n.label}: ${n.number}` : n.number)).join("; ");
  const line = [`${provider.name} (${about})`, phones, provider.address].filter(Boolean).join(" · ");
  return { provider, line };
};

const clearable = (max: number, what: string) =>
  z.string().max(max).optional().describe(`${what} An empty string clears it.`);

const updateInput = z.object({
  providerId: z.uuid().describe("The provider's id from list_providers."),
  type: z
    .enum(PROVIDER_TYPES)
    .optional()
    .describe(
      "clinician (a person who treats), practice, pharmacy, lab (a lab that does tests), aide, relative, friend, neighbor, person (someone whose kind isn't known) or other.",
    ),
  name: z.string().trim().min(1).max(PROVIDER_LIMITS.name).optional().describe("The name as people say it."),
  specialty: clearable(PROVIDER_LIMITS.specialty, 'What they do: "Cardiology", "Home health aide".'),
  practiceId: z
    .uuid()
    .nullable()
    .optional()
    .describe("A person's practice or pharmacy: its id from list_providers; null for none."),
  phones: z
    .array(providerPhoneZSchema)
    .max(PROVIDER_LIMITS.phones)
    .optional()
    .describe(
      `The whole list of phone numbers (up to ${PROVIDER_LIMITS.phones}), each a number and an optional label ("Office"); it replaces the ones there. An empty list clears them.`,
    ),
  address: clearable(PROVIDER_LIMITS.address, "A street address."),
  website: clearable(PROVIDER_LIMITS.website, 'A web address, like "clinic.example".'),
  status: z
    .enum(PROVIDER_STATUSES)
    .optional()
    .describe("current, or past: no longer seen; it goes under past."),
});

const FIELDS = ["type", "name", "specialty", "practiceId", "phones", "address", "website", "status"] as const;

export const updateProvider = defineTool({
  name: "update_provider",
  title: "Update a provider",
  description:
    "Change a provider in the care group's directory: type (clinician, practice, pharmacy, lab (a lab that does tests), aide, relative, friend, neighbor, person or other), name, specialty, practice, phone numbers, address, website or current or past. Send only what changes; phone numbers are the whole new list. A practice is a practice's or pharmacy's id from list_providers. A lab's phone numbers and address are included in answers, as a practice's are. Ask the member before calling.",
  scope: "readWrite",
  input: updateInput,
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const changed = FIELDS.filter((f) => args[f] !== undefined);
    if (!changed.length)
      return newError({
        code: "connectorTool:invalid",
        meta: { issues: [{ path: "providerId", message: "Name at least one field to change." }] },
      });

    const existing = await providerHere(ctx, args.providerId);
    if (isError(existing)) return existing;

    const updated = await providerService.update(asMember(ctx), existing.id, {
      type: args.type,
      name: args.name,
      specialty: args.specialty,
      practiceId: args.practiceId,
      phones: args.phones,
      address: args.address,
      website: args.website,
      status: args.status,
      // A past provider is never primary, as in the app's form.
      isPrimary: args.status === "past" ? false : undefined,
    });
    if (isError(updated)) return updated;
    if (!updated) return notFound();

    const answer = await shown(ctx, updated);
    if (isError(answer)) return answer;
    const url = linkTo(ctx.origin, providerPath(ctx.groupId, updated.id));
    return {
      text: [`Updated provider: ${answer.line}`, url].join("\n"),
      structured: { providerId: updated.id, changed, provider: answer.provider, url },
    };
  },
});

export const removeProvider = defineTool({
  name: "remove_provider",
  title: "Delete a provider",
  description:
    "Delete a provider from the care group's directory (the app keeps its history; notes and events linked to it keep the link). A practice or pharmacy that providers still work at can't be deleted until they move. Always ask the member first, naming the provider, and call only once they say yes.",
  scope: "readWrite",
  input: z.object({ providerId: z.uuid().describe("The provider's id from list_providers.") }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const existing = await providerHere(ctx, args.providerId);
    if (isError(existing)) return existing;

    const removed = await providerService.remove(asMember(ctx), existing.id);
    if (isError(removed)) return removed;

    const url = linkTo(ctx.origin, providersPath(ctx.groupId));
    return {
      text: [`Deleted provider: ${existing.name}`, url].join("\n"),
      structured: { providerId: existing.id, name: existing.name, url },
    };
  },
});
