import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";

import { sql } from "drizzle-orm";
import { check, integer, jsonb, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { SHEET_CODE_LENGTH } from "../../../domain/booklet/sheetCode";
import { PLAIN_CODE_ALPHABET } from "../../../domain/core/plainCode";
import { careGroupSchema } from "../care-groups/careGroup";
import { audits, enumCheck, id, timestamps } from "../core/columns";
import { SYMPTOM_NAME_MAX } from "../timeline/symptomCatalog";
import { UNIT_OPTIONS, VITAL_TYPES, VITALS } from "../timeline/vitals";

// The sheets to fill in by hand that a group printed (the booklet's Timeline
// and to-do pages): a row a print of a page, with the code printed on it and
// what it showed. A filled sheet comes back weeks later, when the symptoms,
// people and to-dos are others, so the row says it all: where every box of
// the sheet is can be worked out from `layout_version` and `shown` alone,
// never from today's catalog, members or settings. Whatever is the same on
// every sheet of a layout is fixed by `layout_version`.
//
// Made on the device by the print, then never changed.

export const PRINTED_SHEET_KINDS = ["timeline", "todos"] as const;
export type PrintedSheetKind = (typeof PRINTED_SHEET_KINDS)[number];

const SHEET_CODE = `^[${PLAIN_CODE_ALPHABET}]{${SHEET_CODE_LENGTH}}$`;

export const printedSheetSchema = pgTable(
  "printed_sheet",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: PRINTED_SHEET_KINDS }).notNull(),
    // As printed, without a side's or a further sheet's ending ("-B", "-2").
    code: text("code").notNull(),
    layoutVersion: integer("layout_version").notNull(),
    shown: jsonb("shown").$type<PrintedSheetShown>().notNull(),
    ...timestamps,
    ...audits,
  },
  (t) => [
    unique("printed_sheet_group_id_code_unique").on(t.groupId, t.code),
    enumCheck("printed_sheet_kind_check", t.kind, PRINTED_SHEET_KINDS),
    check("printed_sheet_code_check", sql`${t.code} ~ ${sql.raw(`'${SHEET_CODE}'`)}`),
  ],
);

export type PrintedSheetSchema = typeof printedSheetSchema;
export type PrintedSheetSelect = InferSelectModel<PrintedSheetSchema>;
export type PrintedSheetInsert = Omit<InferInsertModel<PrintedSheetSchema>, ProtectedField>;
export type PrintedSheet = PrintedSheetSelect;

// ---------------------------------------------------------------------------
// What a sheet showed. Lists are capped so that an upload can't be huge, and
// hold any number below that: none of them has a count of its own.
// ---------------------------------------------------------------------------

/** Words as printed. Half an emoji is refused: the database takes none in JSON, so its upload would fail for ever. */
const printedTextZSchema = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((text) => !/\p{Surrogate}/u.test(text), { error: "The text holds half a character" });

const localeZSchema = z.string().min(2).max(35);

/** Whose initials the squares stand for, by place. */
const peopleZSchema = z.array(z.strictObject({ userId: z.uuid(), initials: printedTextZSchema(12) })).max(50);

/** A strip of a check-in that is printed or left out as one. */
export const PRINTED_CHECK_IN_PARTS = ["when", "symptoms", "vitals", "nutrition", "void"] as const;

/** The measure a vital is printed in a unit of; null where its unit is fixed (mmHg, %). */
const measureOf = (type: (typeof VITAL_TYPES)[number]) =>
  VITALS[type].fields.flatMap(({ unit }) => (typeof unit === "string" ? [unit] : []))[0] ?? null;

const printedVitalZSchema = z.strictObject({ type: z.enum(VITAL_TYPES), unit: z.string().nullable() }).refine(
  ({ type, unit }) => {
    const measure = measureOf(type);
    return measure ? (UNIT_OPTIONS[measure] as readonly (string | null)[]).includes(unit) : unit === null;
  },
  { path: ["unit"], error: "The unit must be one the vital is printed in" },
);

const noneTwice = <T>(of: (item: T) => unknown) =>
  [
    (items: readonly T[]) => new Set(items.map(of)).size === items.length,
    { error: "Each may be there once" },
  ] as const;

export const printedTimelineZSchema = z.strictObject({
  locale: localeZSchema,
  people: peopleZSchema,
  /** By place. `typeId`: the catalog's row; null when the group has none for it. */
  symptoms: z
    .array(
      z.strictObject({
        typeId: z.uuid().nullable(),
        name: printedTextZSchema(SYMPTOM_NAME_MAX),
        /** One square, or a strip of 0 to 10. */
        box: z.enum(["square", "scale"]),
      }),
    )
    .max(40),
  /** By place. `unit`: the one printed, null where it is fixed. */
  vitals: z.array(printedVitalZSchema).refine(...noneTwice((v: { type: string }) => v.type)),
  sides: z
    .array(
      z.strictObject({
        side: z.enum(["front", "back"]),
        checkIns: z
          .array(
            z.strictObject({
              parts: z.array(z.enum(PRINTED_CHECK_IN_PARTS)).refine(...noneTwice((part: string) => part)),
            }),
          )
          .max(12),
        handoff: z.boolean(),
        newTodos: z.int().min(0).max(12),
      }),
    )
    .min(1)
    .refine(...noneTwice((s: { side: string }) => s.side)),
});
export type PrintedTimeline = z.infer<typeof printedTimelineZSchema>;

/** A place down the sheet, or a height, in the sheet map's units. */
const unitsZSchema = z.number().min(0).max(2112);

export const printedTodosZSchema = z.strictObject({
  locale: localeZSchema,
  people: peopleZSchema,
  /** Each sheet of paper, in order. */
  sheets: z
    .array(
      z.strictObject({
        rows: z.array(z.strictObject({ todoId: z.uuid(), top: unitsZSchema, height: unitsZSchema })).max(60),
        /** Where the boxes for new to-dos start; null on a sheet without them. */
        newTodosTop: unitsZSchema.nullable(),
      }),
    )
    .min(1)
    .max(200),
});
export type PrintedTodos = z.infer<typeof printedTodosZSchema>;

export type PrintedSheetShown = PrintedTimeline | PrintedTodos;

/** The most a sheet's `shown` may be, as JSON text. */
export const PRINTED_SHEET_SHOWN_MAX = 200_000;

const sheetBase = {
  id: z.uuid(),
  groupId: z.uuid(),
  code: z.string().regex(new RegExp(SHEET_CODE)),
  layoutVersion: z.int().min(1).max(10_000),
};

/** A printed sheet as its device saves it: `shown` is its kind's own shape. */
export const printedSheetCreateZSchema = z
  .discriminatedUnion("kind", [
    z.strictObject({ ...sheetBase, kind: z.literal("timeline"), shown: printedTimelineZSchema }),
    z.strictObject({ ...sheetBase, kind: z.literal("todos"), shown: printedTodosZSchema }),
  ])
  .refine(({ shown }) => JSON.stringify(shown).length <= PRINTED_SHEET_SHOWN_MAX, {
    path: ["shown"],
    error: "The sheet holds too much",
  });
export type PrintedSheetCreateInput = z.input<typeof printedSheetCreateZSchema>;
