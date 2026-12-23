import {
  isError,
  PROVIDER_TYPES,
  providerPlaceService,
  providerService,
  sharesContactDetails,
} from "@caretook/data";
import { z } from "zod";
import { defineTool, READ_ANNOTATIONS } from "../registry";
import { LIST_PAGE_MAX, pageOf, pagingInput } from "./readSupport";
import { asMember, loadGroup } from "./shared";
import { tagsByRecord, tagsOf, tagsSuffix } from "./tagSupport";
import { idSuffix, moreLines } from "./textIds";

const input = z.object({
  type: z.enum(PROVIDER_TYPES).optional().describe("Only this type of contact."),
  includePast: z.boolean().optional().describe("Also past contacts. Default: current only."),
  ...pagingInput,
});

/**
 * The care group's providers. A clinician's, practice's, pharmacy's or lab's phone
 * numbers and address come with them (a business directory); anyone else (an
 * aide, a neighbor, an "other" contact) can be a private person, so only their
 * name, role and status do. Emails are never returned.
 */
export const listProviders = defineTool({
  name: "list_providers",
  title: "List contacts",
  description: `The care group's contacts (a contact is what every tool's provider fields hold): clinicians (with specialty and the places they work at), practices, pharmacies, labs (a lab that does tests), people who help (aide, relative, friend, neighbor, or person when their kind isn't set), places whose kind isn't set (place) and other contacts, the primary ones first. Clinicians', practices', pharmacies' and labs' phone numbers and addresses are included; everyone else shows name and role only. Each has its tags. Current by default. At most ${LIST_PAGE_MAX} a page; pass nextCursor back for more.`,
  scope: "read",
  input,
  annotations: READ_ANNOTATIONS,
  handler: async (args, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const res = await providerService.list(asMember(ctx), { groupId: ctx.groupId });
    if (isError(res)) return res;
    const places = await providerPlaceService.placesOf(asMember(ctx), ctx.groupId, res.data);
    if (isError(places)) return places;

    const wanted = res.data
      .filter((p) => (args.includePast || p.status === "current") && (!args.type || p.type === args.type))
      .sort(
        (a, b) =>
          Number(b.isPrimary) - Number(a.isPrimary) ||
          Number(a.status !== "current") - Number(b.status !== "current") ||
          a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) ||
          a.id.localeCompare(b.id),
      );
    const page = pageOf(wanted, args);
    const byRecord = await tagsByRecord(ctx);
    if (isError(byRecord)) return byRecord;

    const providers = page.items.map((p) => {
      const business = sharesContactDetails({ ...p, memberId: p.memberUserId });
      return {
        id: p.id,
        type: p.type,
        name: p.name,
        specialty: p.specialty,
        places: (places.get(p.id) ?? []).map((place) => place.name),
        status: p.status,
        primary: p.isPrimary,
        phones: business ? p.phones : [],
        address: business ? p.address : null,
        website: business ? p.website : null,
        tags: tagsOf(byRecord, p.id),
      };
    });

    const line = (p: (typeof providers)[number]) =>
      `- ${p.name} (${[p.type, p.specialty, ...p.places, p.primary ? "primary" : null, p.status === "past" ? "past" : null].filter(Boolean).join(", ")})${p.phones.length ? ` ${p.phones.map((n) => `${n.label}: ${n.number}`).join("; ")}` : ""}${idSuffix(p.id)}${tagsSuffix(p.tags)}`;
    const text = providers.length
      ? [
          `${providers.length} contact${providers.length === 1 ? "" : "s"}:`,
          ...providers.map(line),
          ...moreLines(page.nextCursor),
        ].join("\n")
      : "No contacts.";
    return { text, structured: { providers, nextCursor: page.nextCursor } };
  },
});
