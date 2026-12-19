import { addLabResultsActionZSchema, assistantActionService, isError, whenText } from "@caretook/data";
import { dayStart, localDate } from "@caretook/data/domain";
import { entryKind } from "@caretook/data/labels/timeline";
import { z } from "zod";
import { entryPath, linkTo } from "../links";
import { defineTool, WRITE_ANNOTATIONS } from "../registry";
import { asMember, loadGroup } from "./shared";
import { shapeOf, when, withNoteRefusal } from "./writes";

// add_lab_results: a lab report's values (the entry's details), its text
// (written like a note's: a live document, with its providers mentioned and
// linked) or both, through the server's runner, with `via` set to the connection's client name.

export const addLabResults = defineTool({
  name: "add_lab_results",
  title: "Add lab results",
  description:
    "Add lab results that have come back, as values (results), as text or both, with an optional title and providers. They can't be in the future. Give each test on the report as a result: its name, its value as a number, or as text when it isn't one, and the unit, range and flag the report prints. Never work out, convert or guess one. Use the same name for a test each time, so its values line up. Ask the member before calling.",
  scope: "readWrite",
  input: z.object({
    ...shapeOf(addLabResultsActionZSchema),
    text: addLabResultsActionZSchema.shape.text.describe(
      "The entry's text, in plain text (new lines for paragraphs). Needed only without results.",
    ),
    results: addLabResultsActionZSchema.shape.results.describe(
      "One item per test, each test once. Its value is a number in `value` or words in `text`, never both; its range is numbers in `low` and `high` (or just one of them) or words in `rangeText`. Leave out what the report doesn't print.",
    ),
    occurredAt: when,
    allDay: addLabResultsActionZSchema.shape.allDay.describe(
      "True when only the day is known: dated at the start of that day in the recipient's time zone.",
    ),
    providerIds: addLabResultsActionZSchema.shape.providerIds.describe("Ids from the provider directory."),
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async (input, ctx) => {
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const { timeZone } = loaded;
    const at = input.occurredAt ?? ctx.now.toISOString();
    const occurredAt = input.allDay
      ? new Date(dayStart(localDate(at, timeZone), timeZone)).toISOString()
      : at;
    const res = withNoteRefusal(
      await assistantActionService.run(
        asMember(ctx),
        ctx.groupId,
        [{ type: "addLabResults", ...input, occurredAt }],
        { via: ctx.clientName, now: ctx.now },
      ),
      "labResults",
    );
    if (isError(res)) return res;

    const id = res.ids[0]!;
    const url = linkTo(ctx.origin, entryPath(ctx.groupId, { id, kind: "labResults" }));
    const time = whenText(occurredAt, { now: ctx.now, locale: "en-US", timeZone, allDay: !!input.allDay });
    const count = input.results?.length ?? 0;
    return {
      text: [
        `Logged: ${input.title || entryKind.labResults} · ${time}`,
        ...(count ? [`${count} ${count === 1 ? "value" : "values"} added.`] : []),
        url,
        `Shown as "via ${ctx.clientName}".`,
      ].join("\n"),
      structured: { entryIds: res.ids, url, via: ctx.clientName },
    };
  },
});
