import type {
  AppError,
  ConnectorImportAnswer,
  ConnectorImportItem,
  ConnectorImportKind,
  ConnectorImportLink,
} from "@caretook/data";
import type { Tool, ToolContext } from "../registry";

import {
  carePeriodModel,
  careRecipientDetailsService,
  connectorImportService,
  isError,
  medicationModel,
  medicationPassModel,
  newError,
  passNameKey,
  providerModel,
  recipientAllergyModel,
  recipientConditionModel,
  timelineEntryModel,
  todoModel,
} from "@caretook/data";
import {
  CONNECTOR_IMPORT_EXTERNAL_ID_MAX,
  CONNECTOR_IMPORT_RECORDS_MAX,
  CONNECTOR_IMPORT_UNDO_DAYS,
} from "@caretook/data/schema";
import { z } from "zod";
import { issuesOf, isRefusal } from "../protocol";
import { defineTool, WRITE_ANNOTATIONS } from "../registry";
import { addMedication } from "./addMedication";
import { addProvider } from "./addProvider";
import { addCarePeriod } from "./carePeriods";
import { addLabResults } from "./labResults";
import { addMedTime } from "./medTimes";
import { nutritionRecord } from "./nutrition";
import { addOutsideContact } from "./outsideContacts";
import { addAllergy } from "./profileWrites";
import { missingMedTimesOf, withStandInTimes } from "./scheduleInput";
import { asMember, eq } from "./shared";
import { addCondition, addEvent, addNote, addTodo, logDose, logSymptom, logVitals } from "./writes";

// import_records: many records of mixed kinds in one call, each under the
// assistant's own id for it (its external id). Each record is checked
// against its kind's own tool input and added by that tool's handler, in a
// savepoint of one import (connectorImportService.importEach), so it gets
// the same checks, duplicate rules, refusals and "via" tag as a single
// call. A known external id adds nothing and answers with its record. One
// record's refusal leaves the rest; a server fault fails the whole call.
// Where a tool takes another record's id, a record may name that one by its
// external id instead (KINDS' `links`), resolved as the record is written.
// A trial (`dryRun`) is the same import, undone at its end. One call can't
// see what an earlier trial would have added, so a record naming one that
// is nowhere yet is told apart from a refused one.

/** The most records one call takes. */
export const IMPORT_RECORDS_MAX = 100;

/** A field of a kind's tool that takes other records' ids, and the kind of record they are. */
type LinkField = {
  field: string;
  names: "provider" | "medication" | "event";
  list?: boolean;
  /**
   * The tool's refusal of an id that is no such record, its last check. Set
   * for a single link that the tool's other fields can rule out, so a trial
   * tries a missing one with a stand-in id instead of leaving it out.
   */
  notFound?: AppError["code"];
};

type ImportKind = {
  /** Today's tool for the kind: its input checks a record, its handler adds it. */
  tool: Tool;
  /** The added record's id in the tool's structured answer. */
  idOf: (structured: Record<string, unknown>) => unknown;
  /** Whether the added record is shown as "via" the client. */
  via: boolean;
  /** Whether the tool takes an optional `occurredAt`, without which its record is dated now. */
  dated?: boolean;
  /** The tool's fields that take another record's id. */
  links?: readonly LinkField[];
  /** Of `ids`, those whose records are still live (in the member's scope and the group). */
  live: (ctx: ToolContext, ids: string[]) => Promise<string[] | AppError>;
};

const idsOf = (res: { data: { id: string }[] } | AppError) =>
  isError(res) ? res : res.data.map((r) => r.id);
const byIds = (ctx: ToolContext, ids: string[]) => ({
  ...asMember(ctx),
  filter: { groupId: eq(ctx.groupId), id: { type: "inArray" as const, value: ids } },
});
const liveEntries = async (ctx: ToolContext, ids: string[]) =>
  idsOf(await timelineEntryModel.list(byIds(ctx, ids)));
const firstEntryId = (structured: Record<string, unknown>) =>
  Array.isArray(structured.entryIds) ? (structured.entryIds[0] as unknown) : undefined;
/** The id of the record a tool answers whole under `field`. */
const idIn = (field: string) => (structured: Record<string, unknown>) =>
  (structured[field] as { id?: unknown } | undefined)?.id;

/** The events an entry belongs to (a vital, symptom, dose, note or lab results). */
const EVENT_LINK: LinkField = { field: "eventIds", names: "event", list: true };
/** The providers an entry is with. */
const PROVIDER_LINKS: readonly LinkField[] = [{ field: "providerIds", names: "provider", list: true }];

const KINDS = {
  note: {
    tool: addNote,
    idOf: firstEntryId,
    via: true,
    dated: true,
    links: [...PROVIDER_LINKS, EVENT_LINK],
    live: liveEntries,
  },
  event: { tool: addEvent, idOf: firstEntryId, via: true, links: PROVIDER_LINKS, live: liveEntries },
  todo: {
    tool: addTodo,
    idOf: (s) => s.todoId,
    via: true,
    links: [
      { field: "providerId", names: "provider" },
      { field: "medicationId", names: "medication" },
      { field: "eventId", names: "event" },
    ],
    live: async (ctx, ids) => idsOf(await todoModel.list(byIds(ctx, ids))),
  },
  condition: {
    tool: addCondition,
    idOf: (s) => s.conditionId,
    via: true,
    links: [{ field: "diagnosedById", names: "provider" }],
    live: async (ctx, ids) => idsOf(await recipientConditionModel.list(byIds(ctx, ids))),
  },
  provider: {
    tool: addProvider,
    idOf: (s) => s.providerId,
    via: false,
    // A practice or pharmacy takes none.
    links: [{ field: "practiceId", names: "provider", notFound: "providerService:badPractice" }],
    live: async (ctx, ids) => idsOf(await providerModel.list(byIds(ctx, ids))),
  },
  allergy: {
    tool: addAllergy,
    idOf: (s) => s.allergyId,
    via: false,
    live: async (ctx, ids) => idsOf(await recipientAllergyModel.list(byIds(ctx, ids))),
  },
  medication: {
    tool: addMedication,
    idOf: (s) => s.medicationId,
    via: true,
    links: [
      { field: "prescriberId", names: "provider" },
      { field: "pharmacyId", names: "provider" },
    ],
    live: async (ctx, ids) => idsOf(await medicationModel.list(byIds(ctx, ids))),
  },
  vitals: {
    tool: logVitals,
    idOf: firstEntryId,
    via: true,
    dated: true,
    links: [EVENT_LINK],
    live: liveEntries,
  },
  symptom: {
    tool: logSymptom,
    idOf: firstEntryId,
    via: true,
    dated: true,
    links: [EVENT_LINK],
    live: liveEntries,
  },
  labResults: {
    tool: addLabResults,
    idOf: firstEntryId,
    via: true,
    dated: true,
    links: [...PROVIDER_LINKS, EVENT_LINK],
    live: liveEntries,
  },
  dose: {
    tool: logDose,
    idOf: firstEntryId,
    via: true,
    dated: true,
    links: [{ field: "medicationId", names: "medication" }, EVENT_LINK],
    live: liveEntries,
  },
  carePeriod: {
    tool: addCarePeriod,
    idOf: idIn("period"),
    via: false,
    links: [{ field: "placeProviderId", names: "provider" }],
    live: async (ctx, ids) => idsOf(await carePeriodModel.list(byIds(ctx, ids))),
  },
  medTime: {
    tool: addMedTime,
    idOf: idIn("medTime"),
    via: false,
    live: async (ctx, ids) => idsOf(await medicationPassModel.list(byIds(ctx, ids))),
  },
  outsideContact: {
    tool: addOutsideContact,
    idOf: idIn("contact"),
    via: false,
    // Contacts have no table: they live in the recipient's details, which every writer may read.
    live: async (ctx, ids) => {
      const details = await careRecipientDetailsService.get(asMember(ctx), ctx.groupId);
      if (isError(details)) return details;
      const stored = new Set(details.outsideContacts.map((c) => c.id));
      return ids.filter((id) => stored.has(id));
    },
  },
  nutrition: { tool: nutritionRecord, idOf: firstEntryId, via: true, dated: true, live: liveEntries },
} satisfies Partial<Record<ConnectorImportKind, ImportKind>>;

type Kind = keyof typeof KINDS;
const IMPORT_KINDS = Object.keys(KINDS) as [Kind, ...Kind[]];
const kindOf = (kind: Kind): ImportKind => KINDS[kind];
const linksOf = (kind: Kind) => kindOf(kind).links ?? [];
const isImportKind = (kind: string): kind is Kind => kind in KINDS;

/** A kind's tool input as an object, to list beside `kind` and `externalId`. */
const objectInput = (tool: Tool) => {
  if (!(tool.input instanceof z.ZodObject)) throw new Error(`${tool.name}'s input isn't an object`);
  return tool.input;
};

const externalIdInput = z
  .string()
  .min(1)
  .max(CONNECTOR_IMPORT_EXTERNAL_ID_MAX)
  .describe(
    "Your own id for this record, unique per kind in what you import (such as its number in your list). Running the import again with the same id adds nothing and answers with the record already there.",
  );

/** An external id naming another record: the limits of a record's own. */
const linkIdInput = z.string().min(1).max(CONNECTOR_IMPORT_EXTERNAL_ID_MAX);

/** The field that takes external ids in place of a tool's field of ids: `providerExternalIds` for `providerIds`. */
const externalFieldOf = ({ field }: LinkField) => field.replace(/Id(s?)$/, "ExternalId$1");

/** A kind's link fields as listed: the tool's own, now optional, each with its external one beside it. */
const listedLinks = (kind: Kind) => {
  const { shape } = objectInput(KINDS[kind].tool) as { shape: Record<string, z.ZodType> };
  return Object.fromEntries(
    linksOf(kind).flatMap((link) => {
      const { field, names, list } = link;
      const own = shape[field];
      if (!own) throw new Error(`${KINDS[kind].tool.name} takes no ${field}`);
      const what = list
        ? `Your own externalIds of the ${names}s, in place of ${field}.`
        : `Your own externalId of the ${names}, in place of ${field}.`;
      const external = list ? z.array(linkIdInput) : linkIdInput;
      return [
        [field, own.optional()],
        [externalFieldOf(link), external.optional().describe(what)],
      ];
    }),
  );
};

/** What tools/list shows a record as: its kind, its external id and that kind's tool's arguments. */
const listedRecord = z.discriminatedUnion(
  "kind",
  IMPORT_KINDS.map((kind) =>
    z.object({
      kind: z.literal(kind).describe(`Added as ${KINDS[kind].tool.name} adds it, with its arguments.`),
      externalId: externalIdInput,
      ...objectInput(KINDS[kind].tool).shape,
      ...listedLinks(kind),
    }),
  ) as unknown as [z.ZodObject<{ kind: z.ZodLiteral<Kind> }>],
);

/** A link a record gives by external id: the tool's field, the field it came in, and the ids. */
type GivenLink = { link: LinkField; external: string; externalIds: string[] };

type Item = ConnectorImportItem & { kind: Kind; input?: unknown; given?: GivenLink[] };

/** Stands for a named record's id while the record's shape is checked, and in a trial for one still to come. */
const PLACEHOLDER_ID = "00000000-0000-4000-8000-000000000000";

/**
 * A record's links by external id, checked and taken out of its arguments,
 * with a placeholder in the tool's field for each, so the tool's input checks
 * the rest (a list's length too).
 */
const takeLinks = (kind: Kind, args: Record<string, unknown>) => {
  const input = { ...args };
  const given: GivenLink[] = [];
  const issues: { path: PropertyKey[]; message: string }[] = [];
  for (const link of linksOf(kind)) {
    const { field, list } = link;
    const external = externalFieldOf(link);
    const value = input[external];
    delete input[external];
    if (value === undefined) continue;
    if (input[field] !== undefined && input[field] !== null)
      issues.push({ path: [external], message: `Give either ${field} or ${external}, not both` });
    const parsed = list ? z.array(linkIdInput).safeParse(value) : linkIdInput.safeParse(value);
    if (!parsed.success)
      issues.push(...parsed.error.issues.map((i) => ({ ...i, path: [external, ...i.path] })));
    const externalIds = parsed.success ? [parsed.data].flat() : [];
    input[field] = list ? externalIds.map(() => PLACEHOLDER_ID) : PLACEHOLDER_ID;
    given.push({ link, external, externalIds });
  }
  return { input, given, issues };
};

/** One record's check: its external id, its links and its kind's tool input, the issues of all. */
const itemOf = ({ kind, externalId, ...rest }: { kind: Kind; externalId: string }): Item => {
  const ownId = externalIdInput.safeParse(externalId);
  const { input, given, issues: linkIssues } = takeLinks(kind, rest);
  const parsed = KINDS[kind].tool.input.safeParse(input);
  // An issue with a placeholder's field is one with the field it was given in.
  const externalOf = new Map<PropertyKey | undefined, string>(given.map((g) => [g.link.field, g.external]));
  const issues = [
    ...(ownId.success ? [] : ownId.error.issues.map((i) => ({ ...i, path: ["externalId", ...i.path] }))),
    ...linkIssues,
    ...(parsed.success
      ? []
      : parsed.error.issues.map((i) => {
          const external = externalOf.get(i.path[0]);
          return external ? { ...i, path: [external, ...i.path.slice(1)] } : i;
        })),
  ];
  if (issues.length)
    return {
      kind,
      externalId,
      error: newError({ code: "connectorTool:invalid", meta: { issues: issuesOf(issues) } }),
    };
  return {
    kind,
    externalId,
    input: parsed.data,
    given,
    links: given.flatMap(({ link, externalIds }) =>
      externalIds.map((id): ConnectorImportLink => ({ kind: link.names, externalId: id })),
    ),
    // A provider with a practice: the practice is written first.
    after: given.some(({ link }) => link.names === kind),
  };
};

/** A record's key among a call's, for a set of them. */
const keyOf = (kind: ConnectorImportKind, externalId: string) => JSON.stringify([kind, externalId]);

/**
 * The tool's input with the named records' ids in place of the placeholders,
 * or a refusal at each field naming none. In a trial `mayComeLater` says
 * whether a missing record may still come in another call: when all may, the
 * refusal is `connectorTool:notImportedYet`.
 */
const linkedInput = (
  item: Item,
  idOf: (kind: ConnectorImportKind, externalId: string) => string | undefined,
  mayComeLater?: (kind: ConnectorImportKind, externalId: string) => boolean,
): unknown => {
  if (!item.given?.length) return item.input;
  const issues: { path: string; message: string }[] = [];
  let allMayCome = !!mayComeLater;
  const linked: Record<string, unknown> = {};
  for (const { link, external, externalIds } of item.given) {
    const ids = externalIds.flatMap((externalId) => {
      const id = idOf(link.names, externalId);
      if (id !== undefined) return [id];
      if (!mayComeLater?.(link.names, externalId)) allMayCome = false;
      issues.push({
        path: external,
        message: `No ${link.names} with the externalId ${JSON.stringify(externalId)} here: add it in this call or an earlier one`,
      });
      return [];
    });
    linked[link.field] = link.list ? ids : ids[0];
  }
  if (issues.length)
    return newError({
      code: allMayCome ? "connectorTool:notImportedYet" : "connectorTool:invalid",
      meta: { issues },
    });
  return { ...(item.input as Record<string, unknown>), ...linked };
};

type MedicationArgs = Parameters<typeof withStandInTimes>[0];

type IdOf = (kind: ConnectorImportKind, externalId: string) => string | undefined;

/** Whether a kind's tool takes the link's field or leaves it out. */
const isOptional = (kind: Kind, { field }: LinkField) =>
  (objectInput(KINDS[kind].tool).shape as Record<string, z.ZodType>)[field]!.safeParse(undefined).success;

/** A record's input with only the links whose records are there. */
const withFoundLinks = (item: Item, idOf: IdOf) => ({
  ...(item.input as Record<string, unknown>),
  ...Object.fromEntries(
    (item.given ?? []).map(({ link, externalIds }) => {
      const ids = externalIds.flatMap((externalId) => idOf(link.names, externalId) ?? []);
      return [link.field, link.list ? ids : ids[0]];
    }),
  ),
});

/**
 * A trial's try of a record whose missing links (`unlinked`, its refusal) may
 * all still come: its tool runs without them, where it can, and a fault of
 * the record's own refuses it. A link with `notFound` gets a stand-in id, and
 * only that refusal isn't the record's fault. With none it is not imported
 * yet. What the tool wrote goes with the error's savepoint.
 */
const tryUnlinked = async (item: Item, unlinked: AppError, idOf: IdOf, ctx: ToolContext) => {
  const missing = (item.given ?? []).filter(({ link, externalIds }) =>
    externalIds.some((externalId) => idOf(link.names, externalId) === undefined),
  );
  if (!missing.every(({ link }) => isOptional(item.kind, link))) return unlinked;
  const standIns = missing.filter(({ link }) => link.notFound);
  const input = {
    ...withFoundLinks(item, idOf),
    ...Object.fromEntries(standIns.map(({ link }) => [link.field, PLACEHOLDER_ID])),
  };
  const out = await KINDS[item.kind].tool.handler(input, ctx);
  return isError(out) && !standIns.some(({ link }) => link.notFound === out.code) ? out : unlinked;
};

/**
 * A trial's try of a medication. It names its med times by name, which only its
 * tool looks up, so a missing one is found by running the tool. When every
 * missing name, a link's (`unlinked`, its refusal) or a med time's, may still
 * come, the tool runs without them to find any other fault, and that refuses
 * it; with none it is not imported yet. What the tool wrote goes with the
 * error's savepoint.
 */
const tryMedication = async (
  item: Item,
  input: unknown,
  unlinked: AppError | undefined,
  idOf: IdOf,
  medTimeInCall: (name: string) => boolean,
  ctx: ToolContext,
) => {
  // Its links are all optional.
  const args = (unlinked ? withFoundLinks(item, idOf) : input) as MedicationArgs;
  let out = await addMedication.handler(args, ctx);
  const missing = isError(out) ? missingMedTimesOf(out) : [];
  const unnamed = isError(out) && missing.length ? out : undefined;
  if (unnamed) {
    if (missing.some(medTimeInCall)) return unnamed;
    out = await addMedication.handler(withStandInTimes(args, missing), ctx);
  }
  if (isError(out) || !(unlinked || unnamed)) return out;
  const issues = [unlinked, unnamed].flatMap(
    (e) => issuesOf((e?.meta as { issues?: unknown } | undefined)?.issues) ?? [],
  );
  return newError({ code: "connectorTool:notImportedYet", meta: { issues } });
};

const OUTCOME_WORDS = {
  added: "added",
  wouldAdd: "would be added",
  alreadyThere: "already there",
  refused: "refused",
  notImportedYet: "names a record not imported yet",
} as const;
type Outcome = keyof typeof OUTCOME_WORDS;

/** What an answer says happened, or in a trial would. */
const outcomeOf = (a: ConnectorImportAnswer, dryRun: boolean): Outcome => {
  if (!dryRun) return a.outcome;
  if (a.outcome === "added") return "wouldAdd";
  return a.error?.code === "connectorTool:notImportedYet" ? "notImportedYet" : a.outcome;
};

/** The outcomes as the count line words them. */
const COUNT_WORDS: Record<Outcome, string> = {
  ...OUTCOME_WORDS,
  notImportedYet: "naming a record not imported yet",
};

/** What the list of doses taken for one already logged opens with. */
const REPEATED_DOSES =
  "Taken for a dose already logged near the same scheduled time (check with the member whether each was a separate dose; if it was, send it again with a new externalId and a note of its own saying so)";
/** The same in a trial, which stored no external id to replace. */
const REPEATED_DOSES_TRIAL =
  "Would be taken for a dose already logged, or another in this call, near the same scheduled time (check with the member whether each was a separate dose; if it was, give it a note of its own saying so)";

/** How an answer names a record: its index, kind and external id. */
const recordName = (a: ConnectorImportAnswer) =>
  `records[${a.index}] ${a.kind} ${JSON.stringify(a.externalId)}`;

/** A record's line: its name, then what happened and its id (if it has one) or the reasons. */
const answerLine = (a: ConnectorImportAnswer, dryRun: boolean) => {
  const outcome = outcomeOf(a, dryRun);
  const head = `${recordName(a)}: ${OUTCOME_WORDS[outcome]}`;
  if (a.repeatInCall) return `${head}, as a repeat of another record in this call`;
  if (a.outcome !== "refused")
    return `${head}${a.id ? `, id ${a.id}` : ""}${a.deleted ? " (since deleted in Caretook)" : ""}`;
  const issues = issuesOf((a.error?.meta as { issues?: unknown } | undefined)?.issues) ?? [];
  return [
    outcome === "notImportedYet" ? head : `${head}: ${a.error?.message ?? "Refused"}`,
    ...issues.map((i) => `  - ${i.path || "input"}: ${i.message}`),
  ].join("\n");
};

/**
 * The closing line on the "via" tag, when an added record carries it: the
 * added kinds whose tool sets no tag (KINDS' `via`) are named as the exception.
 */
const viaLine = (answers: ConnectorImportAnswer[], clientName: string) => {
  const added = new Set(answers.filter((a) => a.outcome === "added").map((a) => a.kind));
  const addedKinds = IMPORT_KINDS.filter((k) => added.has(k));
  if (!addedKinds.some((k) => KINDS[k].via)) return [];
  const untagged = addedKinds.filter((k) => !KINDS[k].via);
  const listed = [untagged.slice(0, -1).join(", "), ...untagged.slice(-1)].filter(Boolean).join(" and ");
  const except = untagged.length ? `, except the ${listed} records` : "";
  return [`What was added shows as "via ${clientName}"${except}.`];
};

/** The added records (in a trial, those that would be) that took today's date because they came without one. */
const undatedOf = (answers: ConnectorImportAnswer[], items: Item[]) =>
  answers.filter(
    (a) =>
      a.outcome === "added" &&
      isImportKind(a.kind) &&
      kindOf(a.kind).dated &&
      !(items[a.index]?.input as { occurredAt?: string } | undefined)?.occurredAt,
  );

const dryRunInput = z
  .boolean()
  .optional()
  .describe("true for a trial: answers what the import would do, record by record, and adds nothing.");

const importIdInput = z
  .uuid()
  .optional()
  .describe(
    "The importId an earlier call of this same import answered with, so that both calls count as one import. Leave it out of an import's first call.",
  );

/** What to do about an `importId` the import can't join, by the refusal. */
const IMPORT_ID_REFUSALS: Partial<Record<AppError["code"], string>> = {
  "connectorImportService:importNotFound":
    "Use the importId import_records answered with, from an import this member began in this care group",
  "connectorImportService:importTooOld": `An import takes more records for ${CONNECTOR_IMPORT_UNDO_DAYS} days from its first call. Leave importId out to begin a new one`,
  "connectorImportService:importFull": `One import adds at most ${CONNECTOR_IMPORT_RECORDS_MAX} records. Leave importId out to begin a new one, or send fewer new records`,
};

/** A refusal of the import's id as an issue on the tool's `importId`; any other error as it is. */
const onImportId = (error: AppError): AppError => {
  const message = IMPORT_ID_REFUSALS[error.code];
  return message ? newError({ code: error.code, meta: { issues: [{ path: "importId", message }] } }) : error;
};

export const importRecords = defineTool({
  name: "import_records",
  title: "Import records",
  description: `Add up to ${IMPORT_RECORDS_MAX} records in one call, of mixed kinds: ${IMPORT_KINDS.map((k) => `${k} (as ${KINDS[k].tool.name})`).join(", ")}. Use it to move a care document or a list into Caretook. Records in one call can name each other, in any order. Where a field takes a Caretook id, the same field ending in ExternalId takes your own externalId instead, from this call or an earlier one: prescriberExternalId for prescriberId, providerExternalIds for providerIds, eventExternalIds for eventIds (the events a vital, symptom, dose, note or lab results belongs to). A med time goes by its name. A record naming one that isn't there is refused. Over several calls, send what others name first: providers (practices first), med times, conditions, medications, events, then everything else. The first call that adds something answers with an importId: send it in every later call of the same import, so they count as one, of at most ${CONNECTOR_IMPORT_RECORDS_MAX} added records. undo_import takes back what an import added, for ${CONNECTOR_IMPORT_UNDO_DAYS} days from its first call. Give the date the source has. If it has none, leave it out and never guess: a timeline entry is then dated today and listed in the answer, so the member can check it, and a stopped medication's stop date stays unknown. An event needs a date. Each record has its kind, your own externalId for it and that tool's arguments, checked and added exactly as that tool would. A record whose externalId (of its kind) this care group already has is not added again: it answers "already there" with the record's id, so running the same import again, after a stop or to be sure, adds nothing twice. Each record gets its own answer, one line each, in order: added (with its id), already there (with its id), or refused with the reasons; a refused one doesn't stop the rest, so fix and send only those. A dose taken for one already logged is listed at the end, to check with the member. A dose added with a warning is listed with it: tell the member. With dryRun true the call is a trial: it checks everything the same way and answers for each record whether it would be added, is already there or would be refused, and adds nothing. A trial keeps nothing for the next call, so a record naming one from an earlier trial answers "names a record not imported yet", which is no refusal: it can be added once that one is. Before a large import, offer the member a trial and go over its answers with them. Ask the member before calling.`,
  scope: "readWrite",
  input: z.object({
    records: z
      .array(z.looseObject({ kind: z.enum(IMPORT_KINDS), externalId: z.string() }))
      .min(1)
      .max(IMPORT_RECORDS_MAX),
    importId: importIdInput,
    dryRun: dryRunInput,
  }),
  listedInput: z.object({
    records: z
      .array(listedRecord)
      .min(1)
      .max(IMPORT_RECORDS_MAX)
      .describe(`The records, at most ${IMPORT_RECORDS_MAX} a call.`),
    importId: importIdInput,
    dryRun: dryRunInput,
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async ({ records, importId, dryRun = false }, ctx) => {
    const items = records.map(itemOf);
    const inCall = new Set(items.map((i) => keyOf(i.kind, i.externalId)));
    // The records of a trial that name one not imported yet: naming one of these is the same.
    const notYet = new Set<string>();
    const mayComeLater = (kind: ConnectorImportKind, externalId: string) => {
      const key = keyOf(kind, externalId);
      return !inCall.has(key) || notYet.has(key);
    };
    // The med times of this call by name: one that isn't there once they're written was refused.
    const medTimes = new Set(
      records.flatMap((r) =>
        r.kind === "medTime" && typeof r.name === "string" ? [passNameKey(r.name)] : [],
      ),
    );
    const medTimeInCall = (name: string) => medTimes.has(passNameKey(name));
    // The doses log_dose took for one already logged. A known external id never reaches `write`, so a rerun's aren't here.
    const repeats = new Set<Item>();
    // What log_dose warned of as it added each dose.
    const warned = new Map<Item, string[]>();
    const imported = await connectorImportService.importEach(asMember(ctx), ctx.groupId, items, {
      clientName: ctx.clientName,
      importId,
      dryRun,
      onStart: () => {
        notYet.clear();
        repeats.clear();
        warned.clear();
      },
      write: async (txCtx, item, idOf) => {
        const kind = KINDS[item.kind];
        const input = linkedInput(item, idOf, dryRun ? mayComeLater : undefined);
        const unlinked = isError(input) ? input : undefined;
        if (unlinked && unlinked.code !== "connectorTool:notImportedYet") return unlinked;
        const inTx = { ...ctx, tx: txCtx.tx };
        const out =
          dryRun && item.kind === "medication"
            ? await tryMedication(item, input, unlinked, idOf, medTimeInCall, inTx)
            : unlinked
              ? await tryUnlinked(item, unlinked, idOf, inTx)
              : await kind.tool.handler(input, inTx);
        if (isError(out)) {
          if (out.code === "connectorTool:notImportedYet") notYet.add(keyOf(item.kind, item.externalId));
          // A server fault fails the whole import, as it would fail the one tool call.
          if (!isRefusal(out)) throw out;
          return out;
        }
        const id = kind.idOf(out.structured);
        if (typeof id !== "string") throw new Error(`${kind.tool.name} answered without the record's id`);
        // add_provider, add_medication and log_dose answer the one already there instead of adding.
        const alreadyThere = out.structured.alreadyThere === true;
        if (alreadyThere && item.kind === "dose") repeats.add(item);
        const warnings = out.structured.warnings as string[] | undefined;
        if (warnings?.length) warned.set(item, warnings);
        return { id, alreadyThere };
      },
      isLive: (txCtx, kind, ids) =>
        isImportKind(kind) ? KINDS[kind].live({ ...ctx, tx: txCtx.tx }, ids) : Promise.resolve([]),
    });
    if (isError(imported)) return onImportId(imported);
    const { answers } = imported;

    const shown: readonly Outcome[] = dryRun
      ? ["wouldAdd", "alreadyThere", "refused", "notImportedYet"]
      : ["added", "alreadyThere", "refused"];
    const totals = shown.map(
      (outcome) => [outcome, answers.filter((a) => outcomeOf(a, dryRun) === outcome).length] as const,
    );
    const undated = undatedOf(answers, items);
    const repeatedDoses = answers.filter((a) => repeats.has(items[a.index]!));
    // Only an added record's: a write a racing run beat was undone, its warnings with it.
    const warningsOf = (a: ConnectorImportAnswer) =>
      (a.outcome === "added" && warned.get(items[a.index]!)) || [];
    const warningLines = answers.flatMap((a) => warningsOf(a).map((w) => `  - ${recordName(a)}: ${w}`));
    return {
      text: [
        ...(dryRun ? ["This was a trial: nothing was added."] : []),
        `${answers.length} records: ${totals.map(([outcome, n]) => `${n} ${COUNT_WORDS[outcome]}`).join(", ")}.`,
        ...answers.map((a) => answerLine(a, dryRun)),
        ...(undated.length
          ? [
              `${dryRun ? "Would be dated today, since they have no date" : "Dated today, since they had no date"} (check with the member): ${undated.map(recordName).join(", ")}`,
            ]
          : []),
        // The external id now names the dose already there, and only a different amount or note makes a dose separate.
        ...(repeatedDoses.length
          ? [`${dryRun ? REPEATED_DOSES_TRIAL : REPEATED_DOSES}: ${repeatedDoses.map(recordName).join(", ")}`]
          : []),
        ...(warningLines.length
          ? [`${dryRun ? "Would be added" : "Added"} with a warning (tell the member):`, ...warningLines]
          : []),
        ...(dryRun ? [] : viaLine(answers, ctx.clientName)),
        ...(imported.importId
          ? [
              `importId ${imported.importId}: send it in the next call of this same import, if there is one. undo_import takes the whole import back, for ${CONNECTOR_IMPORT_UNDO_DAYS} days from its first call.`,
            ]
          : []),
      ].join("\n"),
      structured: {
        ...(dryRun ? { dryRun } : {}),
        importId: imported.importId,
        ...Object.fromEntries(totals),
        records: answers.map((a) => ({
          index: a.index,
          kind: a.kind,
          externalId: a.externalId,
          outcome: outcomeOf(a, dryRun),
          id: a.id ?? null,
          ...(a.repeatInCall ? { repeatInCall: true } : {}),
          ...(a.deleted ? { deleted: true } : {}),
          ...(warningsOf(a).length ? { warnings: warningsOf(a) } : {}),
          ...(a.error
            ? {
                error: {
                  code: a.error.code,
                  message: a.error.message,
                  issues: issuesOf((a.error.meta as { issues?: unknown } | undefined)?.issues) ?? [],
                },
              }
            : {}),
        })),
        undated: undated.map((a) => a.index),
        repeatedDoses: repeatedDoses.map((a) => a.index),
        ...(dryRun ? {} : { via: ctx.clientName }),
      },
    };
  },
});
