import type { AppError, CarePeriod } from "@caretook/data";
import type { ToolContext } from "../registry";

import {
  CARE_PERIOD_LIMITS,
  CARE_PERIOD_TYPES,
  carePeriodService,
  isError,
  newError,
  providerService,
} from "@caretook/data";
import { currentPeriod, dayStart, periodSpans } from "@caretook/data/domain";
import { z } from "zod";
import { linkTo, periodPath, periodsPath } from "../links";
import { defineTool, OVERWRITE_ANNOTATIONS, READ_ANNOTATIONS, WRITE_ANNOTATIONS } from "../registry";
import { zonedIso } from "../time";
import { asMember, loadGroup } from "./shared";

// list_care_periods, add_care_period, update_care_period and
// remove_care_period: where the care recipient is (home, hospital, rehab...)
// over time, through carePeriodService as the member (its rules and SQL scope
// decide). A period lasts until the next one starts, so starting one ends the
// last and there is no "end" tool. A period's place is a provider's id (from
// list_providers) and/or a place detail (room, bed); a place is not a
// contact's address, so none is returned.

const notFound = () => newError({ code: "carePeriodService:notFound" });

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const startedOn = z
  .string()
  .regex(DATE, "Use a date like 2026-11-20.")
  .describe(
    "The day it started (YYYY-MM-DD, in the recipient's time zone), when the time of day isn't known. Give this or startedAt.",
  );
const startedAt = z.iso
  .datetime({ offset: true })
  .describe(
    "When it started (ISO 8601 with an offset, best in the recipient's time zone), at most now. Give this or startedOn.",
  );

const typeField = z
  .enum(CARE_PERIOD_TYPES)
  .describe(
    "home, emergency (emergency room), hospital, rehab, assistedLiving, memoryCare, nursingHome, hospiceHome (hospice at home), hospiceFacility or other (needs a label).",
  );

/** The service's refusal with its `startedAt` issue named for the input the caller used. */
const named = (error: AppError, usedDate: boolean): AppError => {
  const issues = (error.meta as { issues?: { path: string; message: string }[] } | undefined)?.issues;
  if (!usedDate || !issues?.some((i) => i.path === "startedAt")) return error;
  return newError({
    code: error.code,
    meta: { issues: issues.map((i) => (i.path === "startedAt" ? { ...i, path: "startedOn" } : i)) },
  });
};

/** A live period in the grant's group, else the service's not-found (another group's id too). */
const periodHere = async (ctx: ToolContext, id: string) => {
  const found = await carePeriodService.getById(asMember(ctx), id);
  if (isError(found)) return found;
  if (!found || found.groupId !== ctx.groupId) return notFound();
  return found;
};

/** The place's name, kept even for a provider deleted since. */
const placeNameOf = async (ctx: ToolContext, placeProviderId: string | null) => {
  if (!placeProviderId) return null;
  const provider = await providerService.getById(asMember(ctx), placeProviderId, { includeDeleted: true });
  if (isError(provider)) return provider;
  return provider?.name ?? null;
};

const shown = async (ctx: ToolContext, period: CarePeriod, timeZone: string) => {
  const placeName = await placeNameOf(ctx, period.placeProviderId);
  if (isError(placeName)) return placeName;
  const startedAt = zonedIso(period.startedAt, timeZone);
  return {
    id: period.id,
    type: period.type,
    label: period.label,
    placeProviderId: period.placeProviderId,
    placeName,
    placeDetail: period.placeDetail,
    startedAt: period.dateOnly ? startedAt.slice(0, 10) : startedAt,
    dateOnly: period.dateOnly,
  };
};

const lineOf = (p: {
  type: string;
  label: string | null;
  placeName: string | null;
  placeDetail: string | null;
  startedAt: string;
}) =>
  [
    [p.type, p.label].filter(Boolean).join(": "),
    [p.placeName, p.placeDetail].filter(Boolean).join(", ") || null,
    `from ${p.startedAt}`,
  ]
    .filter(Boolean)
    .join(" · ");

export const listCarePeriods = defineTool({
  name: "list_care_periods",
  title: "List care periods",
  description:
    "Where the care recipient has been cared for over time (home, hospital, rehab, hospice...), newest first. Each period has its type, label, place (a provider's id and name) and place detail (room, bed), when it started, when it ended (when the next one started) and whether it is the current one.",
  scope: "read",
  input: z.object({}),
  annotations: READ_ANNOTATIONS,
  handler: async (_args, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const res = await carePeriodService.list(asMember(ctx), { groupId: ctx.groupId });
    if (isError(res)) return res;

    const spans = periodSpans(res.data);
    const now = currentPeriod(spans, ctx.now, loaded.timeZone);
    const periods = [];
    for (const span of [...spans].reverse()) {
      const base = await shown(ctx, span.period, loaded.timeZone);
      if (isError(base)) return base;
      periods.push({
        ...base,
        endedAt: span.endsAt ? zonedIso(span.endsAt, loaded.timeZone) : null,
        current: now?.span.period.id === span.period.id,
      });
    }
    const url = linkTo(ctx.origin, periodsPath(ctx.groupId));
    const lines = periods.map(
      (p) => `- ${lineOf(p)}${p.endedAt ? ` until ${p.endedAt}` : " (now)"} · id ${p.id}`,
    );
    return {
      text: [periods.length ? lines.join("\n") : "No care periods recorded.", url].join("\n"),
      structured: { periods, timeZone: loaded.timeZone, url },
    };
  },
});

const addInput = z.object({
  type: typeField,
  label: z
    .string()
    .trim()
    .max(CARE_PERIOD_LIMITS.label)
    .optional()
    .describe('What it is, such as "Mercy General, cardiac unit". Required for type other.'),
  placeProviderId: z
    .uuid()
    .optional()
    .describe("The place: a provider's id from list_providers (a hospital, a facility)."),
  placeDetail: z
    .string()
    .trim()
    .max(CARE_PERIOD_LIMITS.placeDetail)
    .optional()
    .describe('Room or bed, such as "Room 412, bed B".'),
  startedOn: startedOn.optional(),
  startedAt: startedAt.optional(),
});

export const addCarePeriod = defineTool({
  name: "add_care_period",
  title: "Start a care period",
  description:
    "Record where the care recipient is now or was: a new care period (home, hospital, rehab...). A period lasts until the next starts, so starting a new one ends the one before it; there is no end tool. Give the start as a day (startedOn) or a time (startedAt), not in the future. Ask the member before calling.",
  scope: "readWrite",
  input: addInput,
  annotations: WRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    if (!args.startedOn === !args.startedAt)
      return newError({
        code: "connectorTool:invalid",
        meta: { issues: [{ path: "startedOn", message: "Give either startedOn or startedAt." }] },
      });
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const usedDate = !!args.startedOn;

    const created = await carePeriodService.create(asMember(ctx), {
      groupId: ctx.groupId,
      type: args.type,
      label: args.label,
      placeProviderId: args.placeProviderId,
      placeDetail: args.placeDetail,
      startedAt: args.startedOn
        ? new Date(dayStart(args.startedOn, loaded.timeZone)).toISOString()
        : new Date(args.startedAt!).toISOString(),
      dateOnly: usedDate,
    });
    if (isError(created)) return named(created, usedDate);
    if (!created) return notFound();

    const period = await shown(ctx, created, loaded.timeZone);
    if (isError(period)) return period;
    const url = linkTo(ctx.origin, periodPath(ctx.groupId, created.id));
    return {
      text: [`Started care period: ${lineOf(period)}`, url].join("\n"),
      structured: { period, url },
    };
  },
});

const updateInput = z.object({
  periodId: z.uuid().describe("The care period's id from list_care_periods."),
  type: typeField.optional(),
  label: z
    .string()
    .max(CARE_PERIOD_LIMITS.label)
    .optional()
    .describe("What it is. An empty string clears it (not for type other)."),
  placeProviderId: z
    .uuid()
    .nullable()
    .optional()
    .describe("The place: a provider's id from list_providers; null for none."),
  placeDetail: z
    .string()
    .max(CARE_PERIOD_LIMITS.placeDetail)
    .optional()
    .describe("Room or bed. An empty string clears it."),
  startedOn: startedOn.optional(),
  startedAt: startedAt.optional(),
});

const FIELDS = ["type", "label", "placeProviderId", "placeDetail", "startedOn", "startedAt"] as const;

export const updateCarePeriod = defineTool({
  name: "update_care_period",
  title: "Correct a care period",
  description:
    "Correct a care period: its type, label, place, place detail or start. Send only what changes. Moving the start moves the end of the period before it. Ask the member before calling.",
  scope: "readWrite",
  input: updateInput,
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const issue = (path: string, message: string) =>
      newError({ code: "connectorTool:invalid", meta: { issues: [{ path, message }] } });
    if (!FIELDS.some((f) => args[f] !== undefined))
      return issue("periodId", "Name at least one field to change.");
    if (args.startedOn && args.startedAt) return issue("startedOn", "Give either startedOn or startedAt.");

    const existing = await periodHere(ctx, args.periodId);
    if (isError(existing)) return existing;
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const usedDate = !!args.startedOn;

    const updated = await carePeriodService.update(asMember(ctx), existing.id, {
      type: args.type,
      label: args.label,
      placeProviderId: args.placeProviderId,
      placeDetail: args.placeDetail,
      ...(args.startedOn
        ? { startedAt: new Date(dayStart(args.startedOn, loaded.timeZone)).toISOString(), dateOnly: true }
        : args.startedAt
          ? { startedAt: new Date(args.startedAt).toISOString(), dateOnly: false }
          : {}),
    });
    if (isError(updated)) return named(updated, usedDate);
    if (!updated) return notFound();

    const period = await shown(ctx, updated, loaded.timeZone);
    if (isError(period)) return period;
    const changed = FIELDS.filter((f) => args[f] !== undefined);
    const url = linkTo(ctx.origin, periodPath(ctx.groupId, updated.id));
    return {
      text: [`Updated care period: ${lineOf(period)}`, url].join("\n"),
      structured: { periodId: updated.id, changed, period, url },
    };
  },
});

export const removeCarePeriod = defineTool({
  name: "remove_care_period",
  title: "Delete a care period",
  description:
    "Delete a care period recorded by mistake (the app keeps its history); the period before it runs on in its place. Always ask the member first, naming the period, and call only once they say yes.",
  scope: "readWrite",
  input: z.object({ periodId: z.uuid().describe("The care period's id from list_care_periods.") }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const existing = await periodHere(ctx, args.periodId);
    if (isError(existing)) return existing;
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const period = await shown(ctx, existing, loaded.timeZone);
    if (isError(period)) return period;

    const removed = await carePeriodService.remove(asMember(ctx), existing.id);
    if (isError(removed)) return removed;

    const url = linkTo(ctx.origin, periodsPath(ctx.groupId));
    return {
      text: [`Deleted care period: ${lineOf(period)}`, url].join("\n"),
      structured: { periodId: existing.id, period, url },
    };
  },
});
