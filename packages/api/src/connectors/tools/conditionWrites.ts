import type { AppError } from "@caretook/data";
import type { ToolContext } from "../registry";

import { isError, newError, providerService, recipientConditionService } from "@caretook/data";
import { z } from "zod";
import { linkTo, profilePath } from "../links";
import { defineTool, OVERWRITE_ANNOTATIONS } from "../registry";
import { asMember } from "./shared";

// remove_condition and set_condition_providers: a member's assistant deletes
// a condition entered by mistake (the service's soft delete) or sets which
// providers manage one, through `recipientConditionService` as the member.
// The condition must be a live one in the grant's group: any other id (a
// deleted one, another group's, even one the member can see elsewhere) is
// the service's not-found.

const PROVIDERS_MAX = 50;

const conditionIdInput = z.uuid().describe("The condition's id, from recipient_profile.");

/** The live condition `id` in the call's group, or the service's not-found. */
const conditionInGroup = async (ctx: ToolContext, id: string) => {
  const condition = await recipientConditionService.getById(asMember(ctx), id);
  if (isError(condition)) return condition;
  if (!condition || condition.groupId !== ctx.groupId)
    return newError({ code: "recipientConditionService:notFound" });
  return condition;
};

/** The service's refusal of a provider names the tool's field, not the form's. */
const asProviderIdsIssue = (error: AppError): AppError => {
  const issues = (error.meta as { issues?: { path: string; message: string }[] } | undefined)?.issues;
  if (!issues?.some((i) => i.path === "managedBy")) return error;
  // A new error (a spread one is no longer an error to `isError`).
  return newError({
    code: error.code,
    meta: { issues: issues.map((i) => (i.path === "managedBy" ? { ...i, path: "providerIds" } : i)) },
  });
};

export const removeCondition = defineTool({
  name: "remove_condition",
  title: "Delete a condition",
  description:
    "Delete a condition entered by mistake: it leaves the care recipient's profile (its history stays). For one that is over, use resolve_condition instead. Use a condition's id from recipient_profile. Always ask the member first and call only after they say yes.",
  scope: "readWrite",
  input: z.object({ conditionId: conditionIdInput }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async ({ conditionId }, ctx) => {
    const condition = await conditionInGroup(ctx, conditionId);
    if (isError(condition)) return condition;
    const removed = await recipientConditionService.remove(asMember(ctx), condition.id);
    if (isError(removed)) return removed;
    const url = linkTo(ctx.origin, profilePath(ctx.groupId));
    return {
      text: [`Deleted condition: ${condition.name}`, url].join("\n"),
      structured: { conditionId: condition.id, name: condition.name, url },
    };
  },
});

export const setConditionProviders = defineTool({
  name: "set_condition_providers",
  title: "Set a condition's providers",
  description: `Set which providers manage a condition: the whole list, at most ${PROVIDERS_MAX}, each a provider's id from list_providers (a lab, relative, friend, neighbor or person can't manage it). Providers left out are taken off; an empty list clears them. Read the current ones from recipient_profile first and keep those the member wants. Use a condition's id from recipient_profile. Ask the member before calling.`,
  scope: "readWrite",
  input: z.object({
    conditionId: conditionIdInput,
    providerIds: z
      .array(z.uuid())
      .max(PROVIDERS_MAX)
      .describe("Every provider who manages it, by id from list_providers; [] for none."),
  }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async ({ conditionId, providerIds }, ctx) => {
    const condition = await conditionInGroup(ctx, conditionId);
    if (isError(condition)) return condition;
    const links = await recipientConditionService.setManagers(
      asMember(ctx),
      { conditionId: condition.id, providerIds },
      { via: ctx.clientName },
    );
    if (isError(links)) return asProviderIdsIssue(links);

    const providers = await providerService.list(asMember(ctx), { groupId: ctx.groupId });
    if (isError(providers)) return providers;
    const liveName = new Map(providers.data.map((p) => [p.id, p.name]));
    // A deleted provider still linked is left out, as recipient_profile does.
    const managedBy = links.data
      .map((l) => liveName.get(l.providerId))
      .filter((n): n is string => !!n)
      .sort((a, b) => a.localeCompare(b));
    const url = linkTo(ctx.origin, profilePath(ctx.groupId));
    const line = managedBy.length
      ? `${condition.name} is managed by ${managedBy.join(", ")}`
      : `${condition.name} has no providers managing it`;
    return {
      text: [line, url, `A change shows on the timeline as "via ${ctx.clientName}".`].join("\n"),
      structured: { conditionId: condition.id, managedBy, url, via: ctx.clientName },
    };
  },
});
