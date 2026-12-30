import type {
  ConditionChangeDetails,
  DoseDetails,
  MedicationChangeEntryDetails,
  SchedulePass,
  TimelineEntryModel,
  UnitChoices,
} from "@caretook/data";
import type { ToolContext } from "../registry";

import {
  careRecipientHomeService,
  changeText,
  conditionChangeText,
  doseText,
  entryEventService,
  formatReading,
  isError,
  isKnownReading,
  isLabResultsDetails,
  isNutritionDetails,
  isPaperworkDetails,
  isSymptomDetails,
  isVitalDetails,
  labResultLine,
  medicationPassService,
  medicationService,
  medicationTitle,
  nutrientsText,
  nutritionLine,
  nutritionTitle,
  passMovedText,
  TIMELINE_ENTRY_KINDS,
  timelineEntryService,
} from "@caretook/data";
import { z } from "zod";
import { defineTool, READ_ANNOTATIONS } from "../registry";
import { zonedIso, zonedIsoOrNull } from "../time";
import { asMember, loadGroup, loadMembers } from "./shared";
import { tagsByRecord, tagsOf, tagsSuffix } from "./tagSupport";
import { idSuffix, moreLines, namedIdSuffix, peopleLines } from "./textIds";
import { unitsOf } from "./writes";

/** At most this many entries a page. */
export const TIMELINE_PAGE_MAX = 50;
/** With no `from` (and no cursor), entries from this many days back. */
export const TIMELINE_DEFAULT_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

const instant = z.iso.datetime({ offset: true });

const input = z.object({
  from: instant
    .optional()
    .describe(
      `Earliest time to include (ISO 8601 with an offset). Default: ${TIMELINE_DEFAULT_DAYS} days ago.`,
    ),
  to: instant
    .optional()
    .describe("Include entries before this time (ISO 8601 with an offset). Default: no limit."),
  kinds: z
    .array(z.enum(TIMELINE_ENTRY_KINDS))
    .optional()
    .describe("Only these kinds of entry. Default: every kind."),
  authorId: z
    .uuid()
    .optional()
    .describe("Only entries written by this member (an id from the entries' `author`)."),
  eventId: z
    .uuid()
    .optional()
    .describe(
      "Only the vitals, doses, symptoms, notes, lab results and paperwork linked to this event (an event's id), at any time: no default window.",
    ),
  cursor: z
    .string()
    .max(512)
    .optional()
    .describe("`nextCursor` from the previous page, for the next one (with the same filters)."),
  limit: z
    .int()
    .min(1)
    .max(TIMELINE_PAGE_MAX)
    .optional()
    .describe(`How many entries, newest first (at most ${TIMELINE_PAGE_MAX}; the default).`),
});

type Author = { id: string; name: string | null };

/** One entry as the assistant sees it: what happened, when, where (`place`, without the home address), who wrote it, a note's, event's, lab results' or paper's text, its tags and the events it belongs to. */
const toEntry = (
  entry: TimelineEntryModel,
  place: string | null,
  timeZone: string,
  authors: Map<string, Author>,
  tags: string[],
  eventIds: string[],
) => ({
  id: entry.id,
  kind: entry.kind,
  occurredAt: zonedIso(entry.occurredAt, timeZone),
  allDay: entry.allDay,
  endsAt: zonedIsoOrNull(entry.endsAt, timeZone),
  title: entry.title,
  text: entry.body,
  details: entry.details,
  place,
  cancelled: entry.cancelledAt
    ? { at: zonedIso(entry.cancelledAt, timeZone), reason: entry.cancelReason }
    : null,
  author: authors.get(entry.createdBy) ?? { id: entry.createdBy, name: null },
  via: entry.via,
  tags,
  eventIds,
});

type Passes = readonly SchedulePass[];

/**
 * What a medication change says, in the medications area's own words: what
 * changed with before → after values, a stop's reason and note, a pass's
 * move. Null for an entry whose details aren't one.
 */
const changeLine = (
  details: MedicationChangeEntryDetails,
  medications: Map<string, string>,
  passes: Passes,
  occurredAt?: string,
) => {
  if (details.change === "passMoved") return passMovedText(details);
  const name = medications.get(details.medicationId) ?? details.after?.name ?? details.before?.name;
  const what = changeText(details, passes, undefined, occurredAt);
  const note =
    details.change === "stopped" && details.stopNote?.trim() ? `; note: ${details.stopNote.trim()}` : "";
  return `${name ? `${name}: ` : ""}${what}${note}`;
};

/** A condition change in full: the heading and each before → after line ("Changed Asthma: Since: 2015 → 2014; Note: none → Inhaler"). */
const conditionLine = (details: ConditionChangeDetails) => {
  const { heading, lines } = conditionChangeText(details);
  return lines.length ? `${heading}: ${lines.join("; ")}` : heading;
};

/** A dose's line: the medication, what was logged ("Given 1 tablet") and the dose note, whole. */
const doseLine = (details: DoseDetails, medications: Map<string, string>) => {
  const name = medications.get(details.medicationId);
  const note = details.note?.trim() ? `; note: ${details.note.trim()}` : "";
  return `${name ? `${name}: ` : ""}${doseText(details)}${note}`;
};

/** A lab report's values, a paper's summary, a vital's readings, a symptom's name and severity, or what was eaten or drunk (the last three in the member's units where they have them). */
const measureLine = (entry: ReturnType<typeof toEntry>, units: UnitChoices | null) => {
  const { details } = entry;
  if (entry.kind === "symptom" && isSymptomDetails(details))
    return details.severity == null ? details.name : `${details.name}, severity ${details.severity}/10`;
  // A report's units are its own, never the member's.
  if (entry.kind === "labResults" && isLabResultsDetails(details))
    return details.results.map((result) => labResultLine(result)).join("; ");
  if (entry.kind === "paperwork" && isPaperworkDetails(details)) return details.summary;
  // The rest read in the member's units, loaded when the page has one of these.
  if (!units) return null;
  if (entry.kind === "vital" && isVitalDetails(details))
    return details.readings
      .filter(isKnownReading)
      .map((reading) => formatReading(reading, units))
      .join(", ");
  if (entry.kind === "nutrition" && isNutritionDetails(details))
    return [nutritionLine(details, units), nutrientsText(details)].filter(Boolean).join(" · ");
  return null;
};

/**
 * The ids of what an entry's line is about: a dose's or change's medication,
 * a changed condition, a moved med time, and each med time a schedule change
 * names (`change`, its words).
 */
const relatedIds = (entry: ReturnType<typeof toEntry>, change: string | null, passes: Passes) => {
  if (!entry.details) return "";
  if (entry.kind === "dose") return idSuffix((entry.details as DoseDetails).medicationId, "medication");
  if (entry.kind === "conditionChange")
    return idSuffix((entry.details as ConditionChangeDetails).conditionId, "condition");
  if (entry.kind !== "medicationChange") return "";
  const details = entry.details as MedicationChangeEntryDetails;
  if (details.change === "passMoved") return idSuffix(details.passId, "med time");
  const slots = [details.before?.schedule, details.after?.schedule].flatMap((s) =>
    s?.type === "scheduled" ? s.slots : [],
  );
  const named = passes.filter(
    (p) =>
      p.name.trim() &&
      change?.includes(p.name.trim()) &&
      slots.some((slot) => "passId" in slot && slot.passId === p.id),
  );
  return [
    idSuffix(details.medicationId, "medication"),
    ...named.map((p) => namedIdSuffix(p, "med time")),
  ].join("");
};

const line = (
  entry: ReturnType<typeof toEntry>,
  medications: Map<string, string>,
  passes: Passes,
  units: UnitChoices | null,
) => {
  const change =
    entry.kind === "medicationChange" && entry.details
      ? changeLine(entry.details as MedicationChangeEntryDetails, medications, passes, entry.occurredAt)
      : null;
  const condition =
    entry.kind === "conditionChange" && entry.details
      ? conditionLine(entry.details as ConditionChangeDetails)
      : null;
  const dose =
    entry.kind === "dose" && entry.details ? doseLine(entry.details as DoseDetails, medications) : null;
  const measure = measureLine(entry, units);
  // A food's or drink's title, or "Food" or "Drink" when it has none.
  const title =
    entry.kind === "nutrition" && isNutritionDetails(entry.details) ? nutritionTitle(entry) : entry.title;
  const what = [title, change ?? dose ?? condition ?? measure, entry.text].filter(Boolean).join(": ");
  const by = entry.author.name ? ` (${entry.author.name})` : "";
  const events = entry.eventIds.map((id) => idSuffix(id, "event")).join("");
  return `- ${entry.occurredAt} ${entry.kind}${what ? ` ${what}` : ""}${by}${idSuffix(entry.id)}${relatedIds(entry, change, passes)}${events}${tagsSuffix(entry.tags)}`;
};

const authorsOf = async (ctx: ToolContext) => {
  const members = await loadMembers(ctx);
  if (isError(members)) return members;
  return new Map(members.map((m) => [m.id, { id: m.id, name: m.name }]));
};

/**
 * The group's timeline, newest first, paged (at most 50): notes, events,
 * lab results, paperwork, symptoms, vitals, nutrition, doses, medication changes and condition changes, with
 * the text of notes, events, lab results and paperwork, and in `text` the lab values, a paper's summary,
 * readings, symptoms and what was eaten or drunk. Defaults to the last 90 days.
 */
export const listTimeline = defineTool({
  name: "list_timeline",
  title: "List timeline entries",
  description: `The care group's timeline, newest first: notes, events (appointments), lab results, paperwork (a paper kept from a visit or a hospital stay, with its title and summary), symptoms, vitals, doses, medication changes and condition changes, with the text of notes, events, lab results and paperwork, who wrote each, its tags and the events it belongs to. The text also has lab values, in the report's own units, and vitals' readings, symptoms' severity and what was eaten and drunk, in the member's units. Filter by time range, kinds, author, or an event (its linked entries). At most ${TIMELINE_PAGE_MAX} a page; pass nextCursor back for more. Without from, the last ${TIMELINE_DEFAULT_DAYS} days.`,
  scope: "read",
  input,
  annotations: READ_ANNOTATIONS,
  handler: async (args, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const authors = await authorsOf(ctx);
    if (isError(authors)) return authors;

    // The default window holds across pages: pass the same filters with the cursor. An event's entries have none.
    const from =
      args.from ??
      (args.eventId ? undefined : new Date(ctx.now.getTime() - TIMELINE_DEFAULT_DAYS * DAY_MS).toISOString());
    const page = await timelineEntryService.list(asMember(ctx), {
      groupId: ctx.groupId,
      kinds: args.kinds,
      from,
      to: args.to,
      authorId: args.authorId,
      linkedTo: args.eventId,
      cursor: args.cursor ?? null,
      limit: args.limit ?? TIMELINE_PAGE_MAX,
    });
    if (isError(page)) return page;
    const byRecord = await tagsByRecord(ctx);
    if (isError(byRecord)) return byRecord;

    // The places without the recipient's home address or members' addresses, which assistants never get.
    const places = await careRecipientHomeService.withoutHomeAddress(
      asMember(ctx),
      ctx.groupId,
      page.data.map((entry) => entry.place),
    );
    if (isError(places)) return places;
    const events = await entryEventService.eventsOf(
      asMember(ctx),
      page.data.map((entry) => entry.id),
    );
    if (isError(events)) return events;
    const entries = page.data.map((entry, i) =>
      toEntry(
        entry,
        places[i] ?? null,
        loaded.timeZone,
        authors,
        tagsOf(byRecord, entry.id),
        events.get(entry.id) ?? [],
      ),
    );
    // Only medication changes and doses need the medications and passes (deleted ones too, for their names).
    const medications = new Map<string, string>();
    let passes: Passes = [];
    if (entries.some((e) => e.kind === "medicationChange" || e.kind === "dose")) {
      const meds = await medicationService.list(asMember(ctx), {
        groupId: ctx.groupId,
        includeDeleted: true,
      });
      if (isError(meds)) return meds;
      for (const m of meds.data) medications.set(m.id, medicationTitle(m, { full: true }));
      const found = await medicationPassService.list(asMember(ctx), {
        groupId: ctx.groupId,
        includeDeleted: true,
      });
      if (isError(found)) return found;
      passes = found.data;
    }
    let units: UnitChoices | null = null;
    if (entries.some((e) => e.kind === "vital" || e.kind === "nutrition")) {
      const found = await unitsOf(ctx);
      if (isError(found)) return found;
      units = found;
    }
    const text = entries.length
      ? [
          `${entries.length} entr${entries.length === 1 ? "y" : "ies"}, newest first (${loaded.timeZone}):`,
          ...entries.map((e) => line(e, medications, passes, units)),
          ...peopleLines(
            "Written by (authorId)",
            entries.map((e) => e.author),
          ),
          ...moreLines(page.nextCursor),
        ].join("\n")
      : "No entries in that range.";
    return { text, structured: { timeZone: loaded.timeZone, entries, nextCursor: page.nextCursor } };
  },
});
