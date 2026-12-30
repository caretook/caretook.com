import type { ActionPreview, AppError, AssistantAction } from "@caretook/data";
import type { ToolContext, ToolOutput } from "../registry";

import { actionPreview, assistantActionService, isError, newError } from "@caretook/data";
import {
  drinkDetailsZSchema,
  foodDetailsZSchema,
  nutrientsText,
  nutritionTotalsShape,
  TIMELINE_LIMITS,
} from "@caretook/data/schema";
import { z } from "zod";
import { issuesOf } from "../protocol";
import { entryPath, linkTo } from "../links";
import { defineTool, WRITE_ANNOTATIONS } from "../registry";
import { asMember, loadGroup } from "./shared";
import { unitsOf, when } from "./writes";

// What the care recipient ate and drank: one nutrition entry for each food or
// drink, written together through the server's runner
// (`assistantActionService.run`), all or none. `log_nutrition` takes a list;
// `nutritionRecord` is the same for one item, for `import_records`, where an
// external id stands for one record. Neither takes a picture.

const ITEMS_MAX = 20;

const name = z
  .string()
  .trim()
  .min(1)
  .max(TIMELINE_LIMITS.title)
  .describe('What it was, in a few words: "Toast", "Water".');
const portion = foodDetailsZSchema.shape.portion.describe("How much of the food was eaten.");
const calories = nutritionTotalsShape.energy.describe(
  "The calories (kcal) in what was eaten or drunk, not in the whole plate or one serving. Only when known.",
);
const volume = drinkDetailsZSchema.shape.volume.describe("The drink's volume in mL.");
/** A Nutrition Facts label's other totals: the entry's own shape, with what each means. */
const labelTotals = {
  nutrients: nutritionTotalsShape.nutrients.describe(
    "The other totals of a Nutrition Facts label, each in the label's unit: the amounts in what was eaten or drunk, not in the whole plate or one serving. Give only the ones that are known.",
  ),
  serving: nutritionTotalsShape.serving.describe(
    'The serving the label\'s numbers are for, as it is printed: "1 bottle (237 mL)".',
  ),
  servings: nutritionTotalsShape.servings.describe(
    "How many of those servings were had. The totals must already be multiplied by it.",
  ),
};
const note = z.string().trim().max(TIMELINE_LIMITS.body).optional().describe("A short note on it.");

/**
 * A field only the other kind takes: refused when it holds a value, so the
 * value isn't dropped unsaid (null holds none).
 */
const onlyFor = (kind: "food" | "drink", field: string) => {
  const message = `Only a ${kind} takes ${field}: leave it out, or put it in the note.`;
  return z
    .unknown()
    .refine((value) => value == null, message)
    .optional()
    .describe(message);
};

const itemInput = z.discriminatedUnion("item", [
  z.object({
    item: z.literal("food"),
    name,
    portion,
    calories,
    ...labelTotals,
    volume: onlyFor("drink", "volume"),
    note,
  }),
  z.object({
    item: z.literal("drink"),
    name,
    volume,
    portion: onlyFor("food", "portion"),
    calories,
    ...labelTotals,
    note,
  }),
]);
type Item = z.output<typeof itemInput>;

const actionOf = (item: Item, occurredAt: string): Extract<AssistantAction, { type: "logNutrition" }> => {
  const shared = {
    type: "logNutrition" as const,
    title: item.name,
    note: item.note,
    occurredAt,
    energy: item.calories,
    nutrients: item.nutrients,
    serving: item.serving,
    servings: item.servings,
  };
  return item.item === "food"
    ? { ...shared, item: item.item, portion: item.portion }
    : { ...shared, item: item.item, volume: item.volume };
};

/** The action's fields the tool names differently. */
const TOOL_FIELDS: Record<string, string> = { title: "name", energy: "calories" };

/**
 * A refusal of one action, its issues on the tool's fields: under `prefix`,
 * but the time's, which the items share.
 */
const onToolFields = (error: AppError, prefix: (index: number) => string): AppError => {
  const meta = error.meta as { index?: number | null; issues?: unknown } | undefined;
  const issues = issuesOf(meta?.issues);
  const index = meta?.index;
  if (typeof index !== "number" || !issues) return error;
  return newError({
    code: error.code,
    message: error.message,
    meta: {
      ...meta,
      issues: issues.map(({ path, message }) => {
        const [field = "", ...rest] = path.split(".");
        const named = [TOOL_FIELDS[field] ?? field, ...rest].join(".");
        return { path: field === "occurredAt" ? named : `${prefix(index)}${named}`, message };
      }),
    },
  });
};

const log = async (
  ctx: ToolContext,
  items: readonly Item[],
  occurredAt: string | undefined,
  prefix: (index: number) => string,
): Promise<ToolOutput | AppError> => {
  const loaded = await loadGroup(ctx);
  if (isError(loaded)) return loaded;
  const at = occurredAt ?? ctx.now.toISOString();
  const actions = items.map((item) => actionOf(item, at));
  const res = await assistantActionService.run(asMember(ctx), ctx.groupId, actions, {
    via: ctx.clientName,
    now: ctx.now,
  });
  if (isError(res)) return onToolFields(res, prefix);

  const units = await unitsOf(ctx);
  if (isError(units)) return units;
  const previews: (ActionPreview & { others: string })[] = actions.map((action) => ({
    others: nutrientsText(action),
    ...actionPreview(action, {
      units,
      now: ctx.now,
      medications: new Map(),
      providers: new Map(),
      timeZone: loaded.timeZone,
      recipientTimeZone: loaded.timeZone,
      locale: "en-US",
    }),
  }));
  const first = res.ids[0];
  const url = first ? linkTo(ctx.origin, entryPath(ctx.groupId, { id: first, kind: "nutrition" })) : null;
  return {
    text: [
      ...previews.map((p) => `Logged: ${[p.title, p.detail, p.others, p.when].filter(Boolean).join(" · ")}`),
      ...(url ? [url] : []),
      `Shown as "via ${ctx.clientName}".`,
    ].join("\n"),
    structured: { entryIds: res.ids, url, via: ctx.clientName },
  };
};

export const logNutrition = defineTool({
  name: "log_nutrition",
  title: "Log food and drink",
  description:
    "Record what the care recipient ate and drank, one timeline entry for each food or drink. A food has its name and how much of it was eaten (none, quarter, half, threeQuarters or all), and a drink its name and volume in mL. Either can have its calories and the other totals of a Nutrition Facts label, only when known. Every total is for what was eaten or drunk, never the whole plate or one serving: for two servings, or half a plate, work it out before you log it. From photos of a plate before and after a meal, estimate how much of each food was eaten, call any calories an estimate, and show the member the list to correct before you log it. The photos stay in your chat: this tool takes no pictures. Ask the member before calling.",
  scope: "readWrite",
  input: z.object({
    items: z.array(itemInput).min(1).max(ITEMS_MAX).describe("The foods and drinks, one item each."),
    occurredAt: when,
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: ({ items, occurredAt }, ctx) => log(ctx, items, occurredAt, (index) => `items.${index}.`),
});

/** One food or drink as an import's record: flat, so it lists beside the record's kind and external id. */
export const nutritionRecord = defineTool({
  name: logNutrition.name,
  title: logNutrition.title,
  description: logNutrition.description,
  scope: "readWrite",
  input: z
    .object({
      item: z.enum(["food", "drink"]),
      name,
      portion: portion.optional().describe("How much of a food was eaten. Only a food takes it."),
      calories,
      ...labelTotals,
      volume: volume.optional().describe("A drink's volume in mL. Only a drink takes it."),
      note,
      occurredAt: when,
    })
    .superRefine((record, check) => {
      const parsed = itemInput.safeParse(record);
      for (const issue of parsed.error?.issues ?? []) check.addIssue({ ...issue });
    }),
  annotations: WRITE_ANNOTATIONS,
  handler: ({ occurredAt, ...record }, ctx) => log(ctx, [itemInput.parse(record)], occurredAt, () => ""),
});
