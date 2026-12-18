import { z } from "zod";

import type { QuickEntryKind } from "../../db/schema/assistant/quickEntry";
import type { QuickEntryCommand } from "../assistant/quickEntryGoTo";
import { problemReportDetailsZSchema } from "./problemReportRules";

// The usage events, and everything each may hold: the device builds them, the
// API takes them and the service stores them, all through these schemas. Pure
// and client-safe. Every field is a fixed choice, a boolean, a bucket or a
// screen name, never free text: nothing a person typed, no name, no id inside
// a field, no error message and no health data is ever recorded.

/** A screen's name: letters, `/` and `-`, at most 80, so no id fits. */
export const USAGE_SCREEN_PATTERN = problemReportDetailsZSchema.shape.screen;

/** A commit id, `dev` or `unknown`: too narrow for an id or any text. */
export const USAGE_RELEASE_PATTERN = /^(?:[0-9a-f]{7,40}|dev|unknown)$/;

/** A tuple that must name every member of `U` and nothing else, or it fails to compile. */
const allOf =
  <U extends string>() =>
  <const T extends readonly U[]>(tuple: T & ([Exclude<U, T[number]>] extends [never] ? unknown : never)): T =>
    tuple;

/** The kinds Jot reads a line as. */
export const JOT_KINDS = allOf<QuickEntryKind>()([
  "vital",
  "symptom",
  "nutrition",
  "dose",
  "note",
  "event",
  "todo",
  "medication",
  "provider",
]);

/** The kinds of command Jot runs. */
export const JOT_COMMANDS = allOf<QuickEntryCommand["kind"]>()(["day", "page"]);

/** How long something took, in buckets. */
export const USAGE_SECONDS = ["under5", "under15", "under60", "over60"] as const;

export const secondsBucket = (ms: number): (typeof USAGE_SECONDS)[number] => {
  if (ms < 5_000) return "under5";
  if (ms < 15_000) return "under15";
  return ms < 60_000 ? "under60" : "over60";
};

const jotKind = z.enum(JOT_KINDS);
const jotMode = z.enum(["parsed", "plain"]);
const seconds = z.enum(USAGE_SECONDS);

/** Each event's name and its fields. */
export const USAGE_EVENT_FIELDS = {
  "page.opened": z.strictObject({ screen: USAGE_SCREEN_PATTERN }),
  "jot.saved": z.strictObject({
    mode: jotMode,
    parts: z.enum(["one", "two", "more"]),
    /** Each kind saved, once. */
    kinds: z
      .array(jotKind)
      .min(1)
      .max(JOT_KINDS.length)
      .refine((kinds) => new Set(kinds).size === kinds.length, "Each kind once"),
    kindChanged: z.boolean(),
    noteFallback: z.boolean(),
    seconds,
  }),
  "jot.editOpened": z.strictObject({ kind: jotKind }),
  "jot.command": z.strictObject({ command: z.enum(JOT_COMMANDS) }),
  "jot.abandoned": z.strictObject({ mode: jotMode, seconds }),
};

export type UsageEventName = keyof typeof USAGE_EVENT_FIELDS;
export type UsageFields<N extends UsageEventName> = z.infer<(typeof USAGE_EVENT_FIELDS)[N]>;

const eventOf = <N extends UsageEventName>(name: N) =>
  z.strictObject({
    /** Made on the device, so a resend is the same event; lower-cased, as Postgres keeps it. */
    id: z.uuid().toLowerCase(),
    name: z.literal(name),
    at: z.iso.datetime(),
    groupId: z.uuid().optional(),
    release: z.string().regex(USAGE_RELEASE_PATTERN),
    fields: USAGE_EVENT_FIELDS[name],
  });

/** One event as sent. */
export const usageEventZSchema = z.discriminatedUnion("name", [
  eventOf("page.opened"),
  eventOf("jot.saved"),
  eventOf("jot.editOpened"),
  eventOf("jot.command"),
  eventOf("jot.abandoned"),
]);
export type UsageEvent = z.infer<typeof usageEventZSchema>;

/** The periods the usage report covers, in days. */
export const USAGE_REPORT_DAYS = [7, 30, 90] as const;
export type UsageReportDays = (typeof USAGE_REPORT_DAYS)[number];

/** The most events one call sends. */
export const USAGE_BATCH_MAX = 50;

export const usageBatchZSchema = z.strictObject({
  events: z.array(usageEventZSchema).min(1).max(USAGE_BATCH_MAX),
});
