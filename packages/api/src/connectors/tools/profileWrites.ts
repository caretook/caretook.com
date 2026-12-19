import type { ToolContext } from "../registry";

import {
  ALLERGY_LIMITS,
  ALLERGY_SEVERITIES,
  careRecipientService,
  CODE_STATUSES,
  isError,
  newError,
  RECIPIENT_LIMITS,
  recipientAllergyService,
} from "@caretook/data";
import { z } from "zod";
import { linkTo, profilePath } from "../links";
import { defineTool, OVERWRITE_ANNOTATIONS, WRITE_ANNOTATIONS } from "../registry";
import { allergyWords } from "./recipientProfile";
import { asMember, loadGroup } from "./shared";
import { idSuffix } from "./textIds";

// The care recipient's preferred name, code status and allergies, written
// by a member's assistant through the profile's own services as the member
// (writers only, in their SQL scope). Each answer ends with the profile's link.

const profileUrl = (ctx: ToolContext) => linkTo(ctx.origin, profilePath(ctx.groupId));

/** Refused input the tool checks itself: nothing named to change. */
const nothingToChange = (fields: string) =>
  newError({
    code: "connectorTool:invalid",
    meta: { issues: [{ path: "", message: `Name at least one of ${fields} to change` }] },
  });

/** An allergy of the grant's group: the member's scope reaches their other groups too, so the group is checked. */
const allergyInGroup = async (ctx: ToolContext, id: string) => {
  const allergy = await recipientAllergyService.getById(asMember(ctx), id);
  if (isError(allergy)) return allergy;
  if (!allergy || allergy.groupId !== ctx.groupId)
    return newError({ code: "recipientAllergyService:notFound" });
  return allergy;
};

const allergyIdInput = z.uuid().describe("The allergy's id from recipient_profile.");
const severityInput = z.enum(ALLERGY_SEVERITIES);
const reactionInput = z.string().max(ALLERGY_LIMITS.reaction);

export const updateRecipientProfile = defineTool({
  name: "update_recipient_profile",
  title: "Change the preferred name or code status",
  description: `Change the care recipient's preferred name (what people call them) or code status (${CODE_STATUSES.join(", ")}). What you leave out stays; an empty text clears it. Ask the member before calling.`,
  scope: "readWrite",
  input: z.object({
    preferredName: z
      .string()
      .max(RECIPIENT_LIMITS.preferredName)
      .optional()
      .describe('What people call them: "Edie". Empty clears it.'),
    codeStatus: z
      .enum([...CODE_STATUSES, ""])
      .optional()
      .describe("fullCode (full code), dnr or dnrPolst (DNR with a POLST form). Empty clears it."),
  }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    if (args.preferredName === undefined && args.codeStatus === undefined)
      return nothingToChange("preferredName, codeStatus");
    const updated = await careRecipientService.updateProfile(asMember(ctx), ctx.groupId, {
      preferredName: args.preferredName,
      codeStatus: args.codeStatus === undefined ? undefined : args.codeStatus || null,
    });
    if (isError(updated)) return updated;

    const changed = [
      args.preferredName !== undefined && `Preferred name: ${updated.preferredName ?? "cleared"}`,
      args.codeStatus !== undefined && `Code status: ${updated.codeStatus ?? "cleared"}`,
    ].filter(Boolean);
    const url = profileUrl(ctx);
    return {
      text: [`Updated profile: ${changed.join("; ")}`, url].join("\n"),
      structured: { preferredName: updated.preferredName, codeStatus: updated.codeStatus, url },
    };
  },
});

export const addAllergy = defineTool({
  name: "add_allergy",
  title: "Add an allergy",
  description: `Add an allergy to the care recipient's profile: the substance, the reaction and its severity (${ALLERGY_SEVERITIES.join(", ")}). It clears "No known allergies". Check recipient_profile first, so one already there isn't added again. Ask the member before calling.`,
  scope: "readWrite",
  input: z.object({
    substance: z
      .string()
      .trim()
      .min(1)
      .max(ALLERGY_LIMITS.substance)
      .describe('What they\'re allergic to: "Penicillin", "Peanuts".'),
    reaction: reactionInput.optional().describe('What happens: "Hives", "Swelling".'),
    severity: severityInput.default("unknown").describe("How bad the reaction is. Default: unknown."),
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const allergy = await recipientAllergyService.create(asMember(ctx), { groupId: ctx.groupId, ...args });
    if (isError(allergy)) return allergy;
    if (!allergy) return newError({ code: "recipientAllergyService:notFound" });
    const url = profileUrl(ctx);
    return {
      text: [`Added allergy: ${allergyWords(allergy)}${idSuffix(allergy.id)}`, url].join("\n"),
      structured: { allergyId: allergy.id, url },
    };
  },
});

export const updateAllergy = defineTool({
  name: "update_allergy",
  title: "Change an allergy",
  description:
    "Change an allergy's substance, reaction or severity. What you leave out stays; an empty reaction clears it. Use an allergy's id from recipient_profile. Ask the member before calling.",
  scope: "readWrite",
  input: z.object({
    allergyId: allergyIdInput,
    substance: z.string().trim().min(1).max(ALLERGY_LIMITS.substance).optional(),
    reaction: reactionInput.optional().describe("What happens. Empty clears it."),
    severity: severityInput.optional(),
  }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async ({ allergyId, ...patch }, ctx) => {
    if (Object.values(patch).every((v) => v === undefined))
      return nothingToChange("substance, reaction, severity");
    const here = await allergyInGroup(ctx, allergyId);
    if (isError(here)) return here;
    const allergy = await recipientAllergyService.update(asMember(ctx), here.id, patch);
    if (isError(allergy)) return allergy;
    if (!allergy) return newError({ code: "recipientAllergyService:notFound" });
    const url = profileUrl(ctx);
    return {
      text: [`Updated allergy: ${allergyWords(allergy)}${idSuffix(allergy.id)}`, url].join("\n"),
      structured: { allergyId: allergy.id, url },
    };
  },
});

export const removeAllergy = defineTool({
  name: "remove_allergy",
  title: "Remove an allergy",
  description:
    "Remove an allergy from the care recipient's profile. Use an allergy's id from recipient_profile. It leaves the profile (the app keeps its history). Always ask the member first, naming the allergy.",
  scope: "readWrite",
  input: z.object({ allergyId: allergyIdInput }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async ({ allergyId }, ctx) => {
    const allergy = await allergyInGroup(ctx, allergyId);
    if (isError(allergy)) return allergy;
    const removed = await recipientAllergyService.remove(asMember(ctx), allergy.id);
    if (isError(removed)) return removed;
    const url = profileUrl(ctx);
    return {
      text: [`Removed allergy: ${allergyWords(allergy)}`, url].join("\n"),
      structured: { allergyId, removed: true, url },
    };
  },
});

export const markNoKnownAllergies = defineTool({
  name: "mark_no_known_allergies",
  title: 'Record "No known allergies"',
  description:
    "Record that the care recipient has no known allergies. Refused while allergies are on file (remove them first); adding an allergy later clears it. Ask the member before calling.",
  scope: "readWrite",
  input: z.object({}),
  annotations: WRITE_ANNOTATIONS,
  handler: async (_args, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    if (!loaded.recipient) return newError({ code: "careRecipientService:notFound" });
    const marked = await recipientAllergyService.setNoKnownAllergies(
      asMember(ctx),
      loaded.recipient.id,
      ctx.now.toISOString(),
    );
    if (isError(marked)) return marked;
    const url = profileUrl(ctx);
    return {
      text: ["Recorded: No known allergies", url].join("\n"),
      structured: { noKnownAllergies: true, url },
    };
  },
});
