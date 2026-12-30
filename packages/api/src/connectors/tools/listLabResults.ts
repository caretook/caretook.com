import type { LabResult } from "@caretook/data";

import {
  isError,
  isLabResultsDetails,
  LAB_VALUE_LIMITS,
  labFlag,
  labRange,
  labResultLine,
  labTestKey,
  timelineEntryService,
} from "@caretook/data";
import { labHistoryKey } from "@caretook/data/domain";
import { z } from "zod";
import { defineTool, READ_ANNOTATIONS } from "../registry";
import { zonedIso } from "../time";
import { asMember, loadGroup } from "./shared";
import { idSuffix } from "./textIds";

/** At most this many results in an answer. */
export const LAB_RESULTS_MAX = 200;
/** At most this many test names when the one asked for isn't there. */
const TEST_NAMES_MAX = 50;
/** Entries read at a time. */
const ENTRY_PAGE = 100;

const instant = z.iso.datetime({ offset: true });

const input = z.object({
  test: z
    .string()
    .trim()
    .min(1)
    .max(LAB_VALUE_LIMITS.name)
    .optional()
    .describe(
      "A test's name, in any case. Its other common names count too ('Na' for 'Sodium'), and each value keeps the name it was saved under. Default: every test.",
    ),
  from: instant.optional().describe("Earliest time to include (ISO 8601 with an offset). Default: no limit."),
  to: instant
    .optional()
    .describe("Include reports before this time (ISO 8601 with an offset). Default: no limit."),
});

type Found = LabResult & { takenAt: string; entryId: string };

const line = (result: Found) => {
  const range = labRange(result);
  return `- ${result.takenAt} ${labResultLine(result)}${range ? `; ${range}` : ""}${idSuffix(result.entryId, "entry")}`;
};

/** The tests there are, the newest reports' first, and how many more beyond those named. */
const testList = (names: string[]) => {
  const more = names.length - TEST_NAMES_MAX;
  return `Tests there are: ${names.slice(0, TEST_NAMES_MAX).join("; ")}${more > 0 ? `; and ${more} more` : ""}.`;
};

/** The group's lab values, newest first: every test's, or one's, to see how it has changed. */
export const listLabResults = defineTool({
  name: "list_lab_results",
  title: "List lab results",
  description:
    "Lab values over time, newest first: each with its unit, the report's normal range and flag, and its date. Give a test's name for how it has changed. Values are as each report gave them: compare only the same unit. One test's values may be saved under several names: when they differ, say which name each has.",
  scope: "read",
  input,
  annotations: READ_ANNOTATIONS,
  handler: async (args, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const { timeZone } = loaded;
    const wanted = args.test ? labHistoryKey(args.test) : null;

    const found: Found[] = [];
    // Each test's name as its newest report writes it, for when the one asked for isn't there.
    const names = new Map<string, string>();
    let cursor: string | null = null;
    do {
      const page = await timelineEntryService.list(asMember(ctx), {
        groupId: ctx.groupId,
        kinds: ["labResults"],
        from: args.from,
        to: args.to,
        cursor,
        limit: ENTRY_PAGE,
        skipDocumentText: true,
      });
      if (isError(page)) return page;
      for (const entry of page.data) {
        if (!isLabResultsDetails(entry.details)) continue;
        for (const result of entry.details.results) {
          const key = labTestKey(result.name);
          if (!names.has(key)) names.set(key, result.name);
          if (wanted !== null && labHistoryKey(result.name) !== wanted) continue;
          found.push({
            ...result,
            flag: labFlag(result),
            takenAt: zonedIso(entry.occurredAt, timeZone),
            entryId: entry.id,
          });
        }
      }
      cursor = page.nextCursor;
    } while (cursor && found.length <= LAB_RESULTS_MAX);

    const results = found.slice(0, LAB_RESULTS_MAX);
    const more = found.length > LAB_RESULTS_MAX;
    const none = [
      args.test ? `No values for "${args.test}" found.` : "No lab values found.",
      ...(names.size ? [testList([...names.values()])] : []),
    ];
    const text = results.length
      ? [
          `Lab values, newest first (${timeZone}):`,
          ...results.map(line),
          ...(more ? [`More than ${LAB_RESULTS_MAX}: narrow from and to for the rest.`] : []),
        ].join("\n")
      : none.join("\n");
    return { text, structured: { timeZone, results, more } };
  },
});
