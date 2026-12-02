import type { z } from "zod";
import type { KeptSummary, ScrubTable } from "../domain";
import type { TimelineEntryDetails, Tx } from "../db";
import type { ServiceContext } from "./types";

import { isDeepStrictEqual } from "node:util";
import { SYSTEM_USER } from "../constants";
import { conditionChangeDetailsZSchema, medicationChangeDetailsZSchema } from "../db/schema";
import { SCRUB_SPECS, scrubEntryDetails, scrubKeptKeys } from "../domain";
import { isError } from "../errors";
import { timelineEntryModel } from "../models";

// A record's change entries (the timeline's summaries of it, `SCRUB_SPECS`'
// `summaries`) lose their wording when the record is deleted. Its Undo puts
// that wording back from what the deleting device kept (`KeptSummary`), for
// whichever table keeps summaries.

/** Each summary kind's details, as a writer stores them. */
const DETAILS_SCHEMAS: Record<string, z.ZodType<TimelineEntryDetails & Record<string, unknown>>> = {
  conditionChange: conditionChangeDetailsZSchema,
  medicationChange: medicationChangeDetailsZSchema,
};

type Json = Record<string, unknown>;

const record = (value: unknown): Json | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;

const sameId = (a: unknown, b: string) => typeof a === "string" && a.toLowerCase() === b.toLowerCase();

/**
 * After `restored` (a row of `table`) came back from the actor's own delete,
 * in the same transaction: put the kept wording back on each of its change
 * entries the delete stripped. An entry is written only when it is live, of
 * the table's summary kind and the record's group, its stored details name
 * the record and are exactly what the scrub leaves, its stored `change`
 * equals the kept one, and the kept details are valid for the kind. What is
 * written is the stored details with the kept ones laid over them, but every
 * key the scrub keeps stays the stored one (so a payload can't move an entry
 * to another record). Id, author, time and every other column stay;
 * `updated_by` is the actor. Anything else is left as it is. Returns how
 * many entries came back.
 */
export const restoreChangeSummaries = async (
  ctx: ServiceContext,
  tx: Tx,
  {
    table,
    restored,
    kept,
  }: {
    table: ScrubTable;
    restored: { id: string; groupId: string };
    kept: readonly KeptSummary[];
  },
) => {
  const spec = (SCRUB_SPECS[table] as { summaries?: { kind: string; idKey: string } }).summaries;
  const schema = spec && DETAILS_SCHEMAS[spec.kind];
  if (!spec || !schema) return 0;

  let written = 0;
  const seen = new Set<string>();
  for (const { id, details: keptDetails } of kept) {
    if (seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());

    const entry = await timelineEntryModel.getById(id, { authUser: SYSTEM_USER, tx });
    if (isError(entry)) return entry;
    if (!entry || entry.kind !== spec.kind || entry.groupId !== restored.groupId) continue;
    const stored = record(entry.details);
    if (!stored || !sameId(stored[spec.idKey], restored.id)) continue;
    // Stripped as a delete leaves it (the record was deleted: no carve-out).
    const stripped = scrubEntryDetails(entry.kind, stored, { medicationLive: false });
    if (!isDeepStrictEqual(stored, stripped)) continue;
    if (stored.change !== keptDetails.change || !schema.safeParse(keptDetails).success) continue;

    const keys = scrubKeptKeys(entry.kind, stored);
    const own = Object.fromEntries(keys.filter((k) => Object.hasOwn(stored, k)).map((k) => [k, stored[k]]));
    const next = schema.safeParse({ ...stored, ...keptDetails, ...own });
    if (!next.success) continue;

    const updated = await timelineEntryModel.update({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: entry.id } },
      data: { details: next.data },
    });
    if (isError(updated) && updated.code !== "baseModel:update:nothingUpdated") return updated;
    if (!isError(updated) && updated.length) written++;
  }
  return written;
};
