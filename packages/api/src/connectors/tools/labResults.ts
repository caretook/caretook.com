import { addLabResultsActionZSchema, assistantActionService, isError, whenText } from "@caretook/data";
import { dayStart, localDate } from "@caretook/data/domain";
import { entryKind } from "@caretook/data/labels/timeline";
import { z } from "zod";
import { entryPath, linkTo } from "../links";
import { defineTool, WRITE_ANNOTATIONS } from "../registry";
import { asMember, loadGroup } from "./shared";
import { shapeOf, when, withNoteRefusal } from "./writes";

// add_lab_results: a lab report's values as text, written like a note (a
// live document, with its providers mentioned and linked) through the
// server's runner, with `via` set to the connection's client name.

export const addLabResults = defineTool({
  name: "add_lab_results",
  title: "Add lab results",
  description:
    "Add lab results that have come back, as text: the values as the report gives them, with an optional title and providers. They can't be in the future. Ask the member before calling.",
  scope: "readWrite",
  input: z.object({
    ...shapeOf(addLabResultsActionZSchema),
    text: addLabResultsActionZSchema.shape.text.describe("Plain text (new lines for paragraphs)."),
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
    return {
      text: [
        `Logged: ${input.title || entryKind.labResults} · ${time}`,
        url,
        `Shown as "via ${ctx.clientName}".`,
      ].join("\n"),
      structured: { entryIds: res.ids, url, via: ctx.clientName },
    };
  },
});
