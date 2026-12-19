import type {
  AppError,
  ConnectorImportAnswer,
  ConnectorImportItem,
  ConnectorImportKind,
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
  providerModel,
  recipientAllergyModel,
  recipientConditionModel,
  timelineEntryModel,
  todoModel,
} from "@caretook/data";
import { CONNECTOR_IMPORT_EXTERNAL_ID_MAX } from "@caretook/data/schema";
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
import { asMember, eq } from "./shared";
import { addCondition, addEvent, addNote, addTodo, logDose, logSymptom, logVitals } from "./writes";

// import_records: many records of mixed kinds in one call, each under the
// assistant's own id for it (its external id). Each record is checked
// against its kind's own tool input and added by that tool's handler, in a
// savepoint of one import (connectorImportService.importEach), so it gets
// the same checks, duplicate rules, refusals and "via" tag as a single
// call. A known external id adds nothing and answers with its record. One
// record's refusal leaves the rest; a server fault fails the whole call.

/** The most records one call takes. */
export const IMPORT_RECORDS_MAX = 100;

type ImportKind = {
  /** Today's tool for the kind: its input checks a record, its handler adds it. */
  tool: Tool;
  /** The added record's id in the tool's structured answer. */
  idOf: (structured: Record<string, unknown>) => unknown;
  /** Whether the added record is shown as "via" the client. */
  via: boolean;
  /** Whether the tool takes an optional `occurredAt`, without which its record is dated now. */
  dated?: boolean;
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

const KINDS = {
  note: { tool: addNote, idOf: firstEntryId, via: true, dated: true, live: liveEntries },
  event: { tool: addEvent, idOf: firstEntryId, via: true, live: liveEntries },
  todo: {
    tool: addTodo,
    idOf: (s) => s.todoId,
    via: true,
    live: async (ctx, ids) => idsOf(await todoModel.list(byIds(ctx, ids))),
  },
  condition: {
    tool: addCondition,
    idOf: (s) => s.conditionId,
    via: true,
    live: async (ctx, ids) => idsOf(await recipientConditionModel.list(byIds(ctx, ids))),
  },
  provider: {
    tool: addProvider,
    idOf: (s) => s.providerId,
    via: false,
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
    live: async (ctx, ids) => idsOf(await medicationModel.list(byIds(ctx, ids))),
  },
  vitals: { tool: logVitals, idOf: firstEntryId, via: true, dated: true, live: liveEntries },
  symptom: { tool: logSymptom, idOf: firstEntryId, via: true, dated: true, live: liveEntries },
  labResults: { tool: addLabResults, idOf: firstEntryId, via: true, dated: true, live: liveEntries },
  dose: { tool: logDose, idOf: firstEntryId, via: true, dated: true, live: liveEntries },
  carePeriod: {
    tool: addCarePeriod,
    idOf: idIn("period"),
    via: false,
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

/** What tools/list shows a record as: its kind, its external id and that kind's tool's arguments. */
const listedRecord = z.discriminatedUnion(
  "kind",
  IMPORT_KINDS.map((kind) =>
    z.object({
      kind: z.literal(kind).describe(`Added as ${KINDS[kind].tool.name} adds it, with its arguments.`),
      externalId: externalIdInput,
      ...objectInput(KINDS[kind].tool).shape,
    }),
  ) as unknown as [z.ZodObject<{ kind: z.ZodLiteral<Kind> }>],
);

type Item = ConnectorImportItem & { kind: Kind; input?: unknown };

/** One record's check: its external id and its kind's tool input, the issues of both. */
const itemOf = ({ kind, externalId, ...rest }: { kind: Kind; externalId: string }): Item => {
  const ownId = externalIdInput.safeParse(externalId);
  const parsed = KINDS[kind].tool.input.safeParse(rest);
  const issues = [
    ...(ownId.success ? [] : ownId.error.issues.map((i) => ({ ...i, path: ["externalId", ...i.path] }))),
    ...(parsed.success ? [] : parsed.error.issues),
  ];
  if (issues.length)
    return {
      kind,
      externalId,
      error: newError({ code: "connectorTool:invalid", meta: { issues: issuesOf(issues) } }),
    };
  return { kind, externalId, input: parsed.data };
};

const OUTCOME_WORDS = { added: "added", alreadyThere: "already there", refused: "refused" } as const;

/** How an answer names a record: its index, kind and external id. */
const recordName = (a: ConnectorImportAnswer) =>
  `records[${a.index}] ${a.kind} ${JSON.stringify(a.externalId)}`;

/** A record's line: its name, then what happened and its id or the reasons. */
const answerLine = (a: ConnectorImportAnswer) => {
  const head = `${recordName(a)}: ${OUTCOME_WORDS[a.outcome]}`;
  if (a.outcome !== "refused") return `${head}, id ${a.id}${a.deleted ? " (since deleted in Caretook)" : ""}`;
  const issues = issuesOf((a.error?.meta as { issues?: unknown } | undefined)?.issues) ?? [];
  return [
    `${head}: ${a.error?.message ?? "Refused"}`,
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

/** The added records that took today's date because they came without one. */
const undatedOf = (answers: ConnectorImportAnswer[], items: Item[]) =>
  answers.filter(
    (a) =>
      a.outcome === "added" &&
      isImportKind(a.kind) &&
      kindOf(a.kind).dated &&
      !(items[a.index]?.input as { occurredAt?: string } | undefined)?.occurredAt,
  );

export const importRecords = defineTool({
  name: "import_records",
  title: "Import records",
  description: `Add up to ${IMPORT_RECORDS_MAX} records in one call, of mixed kinds: ${IMPORT_KINDS.map((k) => `${k} (as ${KINDS[k].tool.name})`).join(", ")}. Use it to move a care document or a list into Caretook. Import in this order, since records link by the ids earlier calls answer with: providers (practices first), med times, conditions, medications, then everything else. Give the date the source has. If it has none, leave it out and never guess: a timeline entry is then dated today and listed in the answer, so the member can check it, and a stopped medication's stop date stays unknown. An event needs a date. Each record has its kind, your own externalId for it and that tool's arguments, checked and added exactly as that tool would. A record whose externalId (of its kind) this care group already has is not added again: it answers "already there" with the record's id, so running the same import again, after a stop or to be sure, adds nothing twice. Each record gets its own answer, one line each, in order: added (with its id), already there (with its id), or refused with the reasons; a refused one doesn't stop the rest, so fix and send only those. A dose taken for one already logged is listed at the end, to check with the member. A dose added with a warning is listed with it: tell the member. Ask the member before calling.`,
  scope: "readWrite",
  input: z.object({
    records: z
      .array(z.looseObject({ kind: z.enum(IMPORT_KINDS), externalId: z.string() }))
      .min(1)
      .max(IMPORT_RECORDS_MAX),
  }),
  listedInput: z.object({
    records: z
      .array(listedRecord)
      .min(1)
      .max(IMPORT_RECORDS_MAX)
      .describe(`The records, at most ${IMPORT_RECORDS_MAX} a call.`),
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async ({ records }, ctx) => {
    const items = records.map(itemOf);
    // The doses log_dose took for one already logged. A known external id never reaches `write`, so a rerun's aren't here.
    const repeats = new Set<Item>();
    // What log_dose warned of as it added each dose.
    const warned = new Map<Item, string[]>();
    const answers = await connectorImportService.importEach(asMember(ctx), ctx.groupId, items, {
      write: async (txCtx, item) => {
        const kind = KINDS[item.kind];
        const out = await kind.tool.handler(item.input, { ...ctx, tx: txCtx.tx });
        if (isError(out)) {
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
    if (isError(answers)) return answers;

    const count = (outcome: ConnectorImportAnswer["outcome"]) =>
      answers.filter((a) => a.outcome === outcome).length;
    const totals = { added: count("added"), alreadyThere: count("alreadyThere"), refused: count("refused") };
    const undated = undatedOf(answers, items);
    const repeatedDoses = answers.filter((a) => repeats.has(items[a.index]!));
    // Only an added record's: a write a racing run beat was undone, its warnings with it.
    const warningsOf = (a: ConnectorImportAnswer) =>
      (a.outcome === "added" && warned.get(items[a.index]!)) || [];
    const warningLines = answers.flatMap((a) => warningsOf(a).map((w) => `  - ${recordName(a)}: ${w}`));
    return {
      text: [
        `${answers.length} records: ${totals.added} added, ${totals.alreadyThere} already there, ${totals.refused} refused.`,
        ...answers.map(answerLine),
        ...(undated.length
          ? [
              `Dated today, since they had no date (check with the member): ${undated.map(recordName).join(", ")}`,
            ]
          : []),
        // The external id now names the dose already there, and only a different amount or note makes a dose separate.
        ...(repeatedDoses.length
          ? [
              `Taken for a dose already logged near the same scheduled time (check with the member whether each was a separate dose; if it was, send it again with a new externalId and a note of its own saying so): ${repeatedDoses.map(recordName).join(", ")}`,
            ]
          : []),
        ...(warningLines.length ? ["Added with a warning (tell the member):", ...warningLines] : []),
        ...viaLine(answers, ctx.clientName),
      ].join("\n"),
      structured: {
        ...totals,
        records: answers.map((a) => ({
          index: a.index,
          kind: a.kind,
          externalId: a.externalId,
          outcome: a.outcome,
          id: a.id ?? null,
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
        via: ctx.clientName,
      },
    };
  },
});
