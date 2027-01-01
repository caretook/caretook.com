import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import * as schema from "../db/schema";
import * as admin from "../db/schema/admin";
import * as apps from "../db/schema/apps";
import * as connectors from "../db/schema/connectors";
import * as marketing from "../db/schema/marketing";
import * as notifications from "../db/schema/notifications";
import { errors } from "./en/errors";
import esLabels from "./es/labels";
import { messageKey } from "./messageKey";
import { translatedMessage } from "./messageText";
import { serverText } from "./server";

// Every message a schema or a shared rule can refuse a form with, read from the code that writes it (its source,
// and the schemas as they run), has its entry in `errors`: a screen in Spanish finds its words by the English. A
// message reworded in one place only fails here.

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

/** Folders whose messages no translated screen shows. */
const ELSEWHERE = {
  "db/schema/admin": "staff screens stay English",
  "db/schema/apps": "staff screens stay English",
  "db/schema/connectors": "the connector stays English",
  "db/schema/marketing": "the public site's forms",
  "db/schema/notifications": "staff screens stay English",
} as const;

/** Messages no form can cause or show, each with why. One that's reworded or gone must leave the list. */
const UNSEEN: Record<string, string> = {
  "A link's id comes from its condition and contact": "the app makes the id",
  "A link's id comes from its medication and condition": "the app makes the id",
  "A link's id comes from its entry and contact": "the app makes the id",
  "A link's id comes from its tag and record": "the app makes the id",
  "A link's id comes from its entry and todo": "the app makes the id",
  "A link's id comes from its entry and event": "the app makes the id",
  "A link's id comes from its entry and medication": "the app makes the id",
  "A link's id comes from its contact and place": "the app makes the id",
  "A link's id comes from its entry, role and person": "the app makes the id",
  "A link has a member, a saved person or a name": "the app makes the link",
  "Only a member can have claimed a role": "the app makes the link",
  "A need's id comes from its entry and role": "the app makes the id",
  "A series role names one person": "the app makes the row",
  "A series role's id comes from its series, role and person": "the app makes the id",
  "Only a person's row is copied from another series": "the app makes the row",
  "A tag's id comes from its group and name": "the app makes the id",
  "A tag goes on exactly one record": "the app makes the link",
  "The unit must be one the vital is printed in": "a print makes the record",
  "Each may be there once": "a print makes the record",
  "Each symptom may be there once": "the app makes the choice",
  "Each vital may be there once": "the app makes the choice",
  "The sheet holds too much": "a print makes the record",
  "The text holds half a character": "a print makes the record",
  "Duplicate id": "the app makes the ids",
  "Already used": "the app makes the id",
  "Not a JPEG": "the app redraws a report's picture as one",
  "The id must be the one derived from the group and the name": "the app makes the id",
  "The id must be the built-in's row id in the group": "the app makes the id",
  "A series makes events": "no form sends another kind",
  "A series visit needs its series and its day": "the app writes both",
  "Not a valid document update": "the editor makes it",
  "Its text is its live document, not a body": "no form sends a body",
  "It has no title: its medication names it": "no form sends a title",
  "It has no body: a dose's note is in its details": "no form sends a body",
  "At most ${} characters at a time": "the connector's",
  "Give a new title, a new time or results": "the connector's",
  "Give at least one thing to change": "the connector's",
  "Give results, a text or both": "the connector's",
  "${} stopped on ${}. Doses can be logged up to that day.": "the connector's",
  "${} has stopped. Only doses from before today can be logged.": "the connector's",
  "Give a title or a text": "quick entry's parser always gives one",
  "Give the code a label": "staff's",
  "At least 1": "staff's",
  "At least 1 day": "staff's",
  "At most 2 years": "staff's",
  Required: "staff's",
};

/** Messages put together from words: their catalog entries hold the result, so they're made and read below. */
const COMPOSED = [
  "${} ${} also given at other times. Take out those times first.",
  "${} ${} also given at set times, so this med time can't be as needed. Take out those times first.",
  "Only one plan can be ${}",
];

const sources = (dir: string): string[] =>
  readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const at = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return at in ELSEWHERE ? [] : sources(at);
    return at.endsWith(".ts") && !at.endsWith(".test.ts") ? [at] : [];
  });

/** The calls that take a message as a string: Zod's checks, and the schemas' own helpers. */
const TAKES_MESSAGE = /^(min|max|length|regex|refine|email|int|gte|lte|issue|fail|required)$/;

/** A template's text, each `${…}` in it as `${}`. */
const textOf = (node: ts.Expression): string[] => {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isTemplateExpression(node))
    return [node.head.text + node.templateSpans.map((s) => "${}" + s.literal.text).join("")];
  if (ts.isConditionalExpression(node)) return [...textOf(node.whenTrue), ...textOf(node.whenFalse)];
  return ts.isAsExpression(node) || ts.isParenthesizedExpression(node) ? textOf(node.expression) : [];
};

/** The messages a file writes. */
const messagesIn = (file: string) => {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAssignment(node) && /^(message|error)$/.test(node.name.getText(source)))
      found.push(...textOf(node.initializer));
    if (ts.isVariableDeclaration(node) && /_MESSAGE$/.test(node.name.getText(source)) && node.initializer)
      found.push(...textOf(node.initializer));
    if (ts.isCallExpression(node)) {
      const name = ts.isPropertyAccessExpression(node.expression)
        ? node.expression.name.text
        : node.expression.getText(source);
      if (TAKES_MESSAGE.test(name))
        found.push(...node.arguments.slice(name === "fail" ? 0 : 1).flatMap(textOf));
    }
    ts.forEachChild(node, visit);
  };
  const source = ts.createSourceFile(
    file,
    readFileSync(path.join(root, file), "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  visit(source);
  return found;
};

const written = [
  ...new Set([...sources("db/schema"), ...sources("domain"), ...sources("services")].flatMap(messagesIn)),
];

type Def = { error?: (issue: object) => unknown; checks?: unknown[] } & Record<string, unknown>;

/** Every message a schema was given, as it runs: its own, its checks' and those of every schema inside it. */
const messagesOf = (value: unknown, seen: Set<unknown>): string[] => {
  if (typeof value !== "object" || value === null || seen.has(value)) return [];
  seen.add(value);
  const def = (value as { _zod?: { def: Def } })._zod?.def;
  if (!def) return Array.isArray(value) ? value.flatMap((item) => messagesOf(item, seen)) : [];
  const own = def.error?.({});
  const inside = Object.values(def).flatMap((part): unknown[] =>
    typeof part === "object" && part !== null && !("_zod" in part) && !Array.isArray(part)
      ? Object.values(part)
      : [part],
  );
  return [...(typeof own === "string" ? [own] : []), ...inside.flatMap((part) => messagesOf(part, seen))];
};

const seen = new Set<unknown>();
/** The schemas of the folders in `ELSEWHERE`: their messages aren't a translated screen's. */
const elsewhere = [admin, apps, connectors, marketing, notifications].flatMap((module): unknown[] =>
  Object.values(module),
);
/** Whether a message as it runs is on the list, its numbers filled in. */
const unseen = (message: string) => message.replace(/[\d,]+/, "${}") in UNSEEN || message in UNSEEN;
const given = [
  ...new Set(
    Object.values(schema)
      .filter((value) => !elsewhere.includes(value))
      .flatMap((value) => messagesOf(value, seen)),
  ),
];

const medication = (name: string) => ({
  name,
  schedule: {
    type: "scheduled" as const,
    slots: [{ passId: "00000000-0000-4000-8000-000000000001" }, { time: "08:00" }],
  },
});
const otherSlots = (...names: string[]) =>
  schema.passOtherSlotsIssue(names.map(medication), "00000000-0000-4000-8000-000000000001")?.message ?? "";
const otherSlotsAsNeeded = (...names: string[]) =>
  schema.passOtherSlotsIssue(names.map(medication), "00000000-0000-4000-8000-000000000001", {
    type: "asNeeded",
  })?.message ?? "";
const passMix = (name: string, asNeeded = false) => {
  const id = "00000000-0000-4000-8000-000000000001";
  const timing = asNeeded
    ? ({ type: "asNeeded", maxPerDay: 4 } as const)
    : ({
        type: "interval",
        everyMinutes: 240,
        from: "given",
        startsAt: "2026-11-19T16:00:00Z",
      } as const);
  return (
    schema.intervalPassMixIssue(medication("Lisinopril").schedule, [{ id, name, timing }])?.message ?? ""
  );
};
const planRanks = (rank: "primary" | "secondary") => {
  const plan = { rank, insurer: "Example Health", memberId: "1" };
  return schema.insurancePlansZSchema.safeParse([plan, plan]).error?.issues[0]?.message ?? "";
};

const spanish = serverText("es", { throwOnMissing: true });
const inSpanish = (message: string) => translatedMessage(spanish, message, "es");

describe("the messages schemas and shared rules write", () => {
  it.each(written.filter((m) => !(m in UNSEEN) && !COMPOSED.includes(m)))("has an entry: %s", (message) => {
    // A placeholder's English words come out translated only under a name that says they're words.
    expect(inSpanish(message.replaceAll("${}", "7"))).not.toBeNull();
  });

  it("are read from the source: the list isn't empty, and names messages of each shape", () => {
    expect(written).toContain("Enter a name"); // { error }
    expect(written).toContain("Enter their name"); // a check's second argument
    expect(written).toContain("Must be after the start"); // addIssue, through a helper
    expect(written).toContain("Enter the insurer"); // a schema helper
    expect(written).toContain("At most ${} characters"); // a template
    expect(written).toContain("Choose at least one day"); // a rule's problem
  });

  it.each(given.filter((m) => !unseen(m)))(
    "has an entry as its schema runs, with no English left in it: %s",
    (message) => {
      const match = messageKey(errors.text, message);
      expect(match, message).not.toBeNull();
      for (const value of Object.values(match?.values ?? {})) expect(value).toMatch(/^[\d.,-]+$/);
    },
  );

  it("exempts only messages that are still written", () => {
    expect([...Object.keys(UNSEEN), ...COMPOSED].filter((m) => !written.includes(m))).toEqual([]);
  });
});

describe("the messages put together from words", () => {
  it("names the medications given at other times, as a Spanish list", () => {
    expect(inSpanish(otherSlots("Lisinopril"))).toBe(
      "Lisinopril también se da a otras horas. Primero quita esas horas.",
    );
    expect(inSpanish(otherSlots("Metformin", "Lisinopril"))).toBe(
      "Lisinopril y Metformin también se dan a otras horas. Primero quita esas horas.",
    );
    expect(inSpanish(otherSlots("Aspirin", "Baclofen", "Insulin"))).toBe(
      "Aspirin, Baclofen e Insulin también se dan a otras horas. Primero quita esas horas.",
    );
    // A name with "and" in it is still one medication.
    expect(inSpanish(otherSlots("Salt and pepper"))).toBe(
      "Salt and pepper también se da a otras horas. Primero quita esas horas.",
    );
  });

  it("names the every-few-hours med time that can't have other times", () => {
    expect(inSpanish(passMix("Comfort"))).toBe(
      "Comfort es cada ciertas horas, así que no puede tener también otras horas.",
    );
  });

  it("names the medications given at set times when a med time would be as needed", () => {
    expect(inSpanish(otherSlotsAsNeeded("Lisinopril"))).toBe(
      "Lisinopril también se da a horas fijas, así que esta ronda no puede ser según se necesite. Primero quita esas horas.",
    );
    expect(inSpanish(otherSlotsAsNeeded("Metformin", "Lisinopril"))).toBe(
      "Lisinopril y Metformin también se dan a horas fijas, así que esta ronda no puede ser según se necesite. Primero quita esas horas.",
    );
  });

  it("names the as-needed med time that can't have other times", () => {
    expect(passMix("Comfort kit", true)).toBe("Comfort kit is as needed, so it can't have other times too.");
    expect(inSpanish(passMix("Comfort kit", true))).toBe(
      "Comfort kit se da según se necesite, así que no puede tener también otras horas.",
    );
  });

  it("names an insurance plan's rank", () => {
    expect(inSpanish(planRanks("primary"))).toBe("Solo un plan puede ser el principal");
    expect(inSpanish(planRanks("secondary"))).toBe("Solo un plan puede ser el secundario");
  });

  const QUICK_ENTRY: schema.QuickEntryContext = {
    now: new Date("2026-11-19T16:00:00Z"),
    timeZone: "America/Los_Angeles",
    units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
    medications: [],
    providers: [],
  };
  const said = (text: string) =>
    schema
      .parseQuickEntry(text, QUICK_ENTRY)
      .parts.flatMap((part) => part.readings.flatMap((r) => r.warnings.map((w) => w.message)));

  it("names the vital in Jot's warnings", () => {
    expect(said("temp 200").map(inSpanish)).toContainEqual(
      expect.stringMatching(/^Temperatura: escribe un número de [\d.]+ a [\d.]+ °F\.$/),
    );
    expect(said("bp 900/80").map(inSpanish)).toContainEqual(
      expect.stringMatching(/^Sistólica \(alta\): escribe un número entero de \d+ a \d+ mmHg\.$/),
    );
    expect(said("hr 190").map(inSpanish)).toContainEqual(
      "Frecuencia cardíaca: es un valor poco común. Revísalo antes de guardar.",
    );
  });

  it("gives Jot's food and drink limits their catalog words", () => {
    const drink = said("drank 6000 ml water").find((m) => m.startsWith("A drink"));
    const calories = said("ate lunch 6000 kcal").find((m) => m.startsWith("Calories"));
    expect(messageKey(errors.text, drink ?? "")?.key).toBe("validation.drinkAtMost");
    expect(messageKey(errors.text, calories ?? "")?.key).toBe("validation.caloriesAtMost");
    expect(inSpanish(drink ?? "")).toBe("Una bebida puede ser de 5,000 mL como máximo.");
    expect(inSpanish(calories ?? "")).toBe("Las calorías pueden ser 5,000 kcal como máximo.");
  });

  const kindOf = (label: string) =>
    Object.entries(schema.KIND_LABELS).find(([, l]) => l === label)?.[0] as schema.QuickEntryKind;

  it("names the kind Jot couldn't read", () => {
    for (const kind of Object.values(schema.KIND_LABELS)) {
      // Said in its own words: "a lab results" is none.
      if (kindOf(kind) === "labResults") continue;
      const message = `Couldn't read a ${kind.toLowerCase()} in this, so it's a note.`;
      expect(written).toContain("Couldn't read a ${} in this, so it's a note.");
      const spanishKind = esLabels.text.quickEntryKind[kindOf(kind)].toLowerCase();
      expect(inSpanish(message)).toBe(`No se pudo leer esto como ${spanishKind}, así que es una nota.`);
    }
    expect(said("labs: sodium").map(inSpanish)).toEqual([
      "No se pudieron leer resultados de laboratorio en esto, así que es una nota.",
    ]);
    expect(inSpanish("Couldn't read a todo in this, so it's a note.")).toBe(
      "No se pudo leer esto como tarea, así que es una nota.",
    );
  });
});
