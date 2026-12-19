import type {
  AppError,
  ConnectorImportKind,
  ConnectorImportUndoAnswer,
  ConnectorImportUndoKeptReason,
} from "@caretook/data";

import { connectorImportUndoService, isError, newError } from "@caretook/data";
import { CONNECTOR_IMPORT_UNDO_DAYS } from "@caretook/data/schema";
import { z } from "zod";
import { defineTool, OVERWRITE_ANNOTATIONS, READ_ANNOTATIONS } from "../registry";
import { zonedIso } from "../time";
import { asMember, loadGroup } from "./shared";
import { idSuffix } from "./textIds";

// What import_records added, as whole imports: list_imports names those the
// member could undo now, undo_import takes one back. Who may, for how long
// and what is kept are connectorImportUndoService's rules.

/** How a text names one record of a kind, and several. */
const KIND_WORDS: Record<ConnectorImportKind, readonly [one: string, several: string]> = {
  note: ["note", "notes"],
  event: ["event", "events"],
  todo: ["todo", "todos"],
  condition: ["condition", "conditions"],
  provider: ["provider", "providers"],
  allergy: ["allergy", "allergies"],
  medication: ["medication", "medications"],
  nutrition: ["nutrition entry", "nutrition entries"],
  labResults: ["lab results entry", "lab results entries"],
  vitals: ["vitals entry", "vitals entries"],
  symptom: ["symptom", "symptoms"],
  dose: ["dose", "doses"],
  outsideContact: ["outside contact", "outside contacts"],
  carePeriod: ["care period", "care periods"],
  medTime: ["med time", "med times"],
};

const recordsText = (n: number) => `${n} ${n === 1 ? "record" : "records"}`;

export const listImports = defineTool({
  name: "list_imports",
  title: "List imports",
  description: `The imports (import_records) of the last ${CONNECTOR_IMPORT_UNDO_DAYS} days that this member could take back with undo_import, newest first: their own, and for the care group's owners and admins everyone's. Each has its id (undo_import's importId), when it began (in the care recipient's time zone), who ran it, the assistant it ran through, and how many records it added, by kind. One that was taken back whole is no longer listed.`,
  scope: "read",
  input: z.object({}),
  annotations: READ_ANNOTATIONS,
  handler: async (_args, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const { timeZone } = loaded;
    const found = await connectorImportUndoService.list(asMember(ctx), ctx.groupId);
    if (isError(found)) return found;
    const imports = found.map(({ id, createdAt, clientName, importedBy, counts }) => ({
      id,
      createdAt: zonedIso(createdAt, timeZone),
      // Null once they left the group.
      importedBy: importedBy && (importedBy.name ?? "Someone"),
      clientName,
      records: counts.reduce((sum, c) => sum + c.count, 0),
      counts: Object.fromEntries(counts.map((c) => [c.kind, c.count])),
    }));
    const lines = imports.map((i, n) => {
      const kinds = found[n]!.counts.map((c) => `${c.count} ${KIND_WORDS[c.kind][c.count === 1 ? 0 : 1]}`);
      return `- ${i.createdAt}, by ${i.importedBy ?? "previous member"} via ${i.clientName}: ${kinds.join(", ")}${idSuffix(i.id)}`;
    });
    return {
      text: imports.length
        ? [`${imports.length} ${imports.length === 1 ? "import" : "imports"} (${timeZone}):`, ...lines].join(
            "\n",
          )
        : `No imports this member could undo from the last ${CONNECTOR_IMPORT_UNDO_DAYS} days.`,
      structured: { timeZone, imports },
    };
  },
});

/** What to do about an `importId` that can't be undone, by the refusal. */
const IMPORT_ID_REFUSALS: Partial<Record<AppError["code"], string>> = {
  "connectorImportUndoService:notFound":
    "Use an id from list_imports: an import this member ran in this care group, or any for an owner or admin",
  "connectorImportUndoService:tooOld": `An import can be undone for ${CONNECTOR_IMPORT_UNDO_DAYS} days from its first call`,
};

/** Why a record stayed, in words. A contact has no time of its own, so nothing says that a person changed it. */
const keptWords = (kind: ConnectorImportKind, reason: ConnectorImportUndoKeptReason) => {
  if (reason === "neededBy") return "another record still here depends on it";
  if (reason === "managersOnly")
    return "only the care group's owners and admins can remove an outside contact";
  return kind === "outsideContact"
    ? "the care recipient's details were saved again after it was added, so it can't be told whether it was changed"
    : "it, or something attached to it, was changed or added since the import";
};

type Kept = Extract<ConnectorImportUndoAnswer, { outcome: "kept" }>;

export const undoImport = defineTool({
  name: "undo_import",
  title: "Undo an import",
  description: `Take back a whole import (import_records): delete every record it added, over all its calls. Ask the member first, and say what it does: it removes the records for the whole care group, and it can't be undone. Records that were already there before the import are never touched. Kept, and listed with the reason: a record that was changed or added to since, one that another record still depends on (such as a medication with doses logged since), and an outside contact, unless an owner or admin undoes the import and the care recipient's details weren't saved since it was added. Tell the member what was kept. A member undoes their own imports; owners and admins any. An import can be undone for ${CONNECTOR_IMPORT_UNDO_DAYS} days from its first call. list_imports gives the ids.`,
  scope: "readWrite",
  input: z.object({
    importId: z.uuid().describe("The import's id, from list_imports or import_records' answer."),
  }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async ({ importId }, ctx) => {
    const undone = await connectorImportUndoService.undo(asMember(ctx), ctx.groupId, importId);
    if (isError(undone)) {
      const message = IMPORT_ID_REFUSALS[undone.code];
      return message
        ? newError({ code: undone.code, meta: { issues: [{ path: "importId", message }] } })
        : undone;
    }
    const { records, allergyRemoved, conditionRemoved } = undone;
    const kept = records.filter((r): r is Kept => r.outcome === "kept");
    const removed = records.filter((r) => r.outcome === "removed");
    const gone = records.length - kept.length - removed.length;
    const notSetAgain = [
      ...(allergyRemoved ? ["No known allergies"] : []),
      ...(conditionRemoved ? ["No known conditions"] : []),
    ];
    return {
      text: [
        records.length
          ? `${recordsText(removed.length)} removed, ${kept.length} kept, ${gone} already deleted before.`
          : "Nothing was left to undo: no record of this import remains.",
        ...(kept.length ? ["Kept (tell the member):"] : []),
        ...kept.map(
          (r) =>
            `- ${KIND_WORDS[r.kind][0]} ${JSON.stringify(r.externalId)}${idSuffix(r.recordId)}: ${keptWords(r.kind, r.reason)}`,
        ),
        ...notSetAgain.map(
          (words) =>
            `If the care recipient's profile said "${words}" before the import, it isn't set again: ask the member whether it should be.`,
        ),
        ...(removed.some((r) => r.kind === "symptom")
          ? ["A symptom name the import added to the care group's list of symptoms stays in the list."]
          : []),
        ...(kept.length < records.length
          ? [
              `The import can be sent again, with the same externalIds${kept.length ? "; what was kept then answers as already there" : ""}.`,
            ]
          : []),
      ].join("\n"),
      structured: {
        importId,
        removed: removed.length,
        kept: kept.map((r) => ({
          kind: r.kind,
          externalId: r.externalId,
          id: r.recordId,
          reason: r.reason,
          why: keptWords(r.kind, r.reason),
        })),
        alreadyDeleted: gone,
        noKnownAllergiesNotSetAgain: allergyRemoved,
        noKnownConditionsNotSetAgain: conditionRemoved,
      },
    };
  },
});
