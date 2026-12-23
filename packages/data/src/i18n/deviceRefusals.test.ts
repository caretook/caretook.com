import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import * as schema from "../db/schema";
import { errors } from "./en/errors";
import { messageKey } from "./messageKey";
import { translatedMessage } from "./messageText";
import { plainLimit } from "./plainLimit";
import { serverText } from "./server";

// What a device refuses without asking the server (the local writes, `*.sync.ts`), and what Zod says where a schema
// gives no message of its own, read from the code and from Zod: a screen in Spanish finds its words by the English. A
// message reworded in one place only fails here, as schemaMessages.test.ts does for the schemas, rules and services.

const spanish = serverText("es", { throwOnMissing: true });
const inSpanish = (message: string) => translatedMessage(spanish, message, "es");

const lib = fileURLToPath(new URL("../../../../apps/web/app/lib", import.meta.url));

/** Sentences in those files that are no refusal, each with why. One that's reworded or gone must leave the list. */
const NOT_REFUSALS: Record<string, string> = {
  "This med time": "a name; the refusals that hold it are read with it inside",
};

/** What stands for a value known only as the app runs (a name, a number). */
const VALUE = "7";
const SENTENCE = /^([A-Z][a-z']* \S|(7 )+[a-z]).*[a-z]/;
/** The words a parameter can be, where a refusal says them. */
const WORDS: Record<string, readonly string[]> = { type: schema.PRACTICE_TYPES };
/** The calls and properties that make a refusal: a message of one word there counts too. */
const REFUSES = /^(refuse|refuseAt|invalid|invalidAs|failed|\w+Refusal)$/;
const MESSAGE = /^(error|message)$/;

/** The texts an expression can be: a name's are its constant's, anything else's is `VALUE`. */
const textsOf = (node: ts.Expression, constants: Map<string, ts.Expression>): string[] => {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node))
    return textsOf(node.expression, constants);
  if (ts.isConditionalExpression(node))
    return [node.whenTrue, node.whenFalse].flatMap((e) => textsOf(e, constants));
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
    return [node.left, node.right].flatMap((e) => textsOf(e, constants));
  if (ts.isTemplateExpression(node))
    return node.templateSpans.reduce(
      (texts, span) =>
        texts.flatMap((text) =>
          textsOf(span.expression, constants).map((value) => text + value + span.literal.text),
        ),
      [node.head.text],
    );
  const name = ts.isIdentifier(node) ? node.text : "";
  const constant = constants.get(name);
  return constant ? textsOf(constant, constants) : [...(WORDS[name] ?? [VALUE])];
};

/** The sentences a file can show, but what it logs or throws. */
const sentencesIn = (file: string) => {
  const source = ts.createSourceFile(
    file,
    readFileSync(path.join(lib, file), "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const constants = new Map<string, ts.Expression>();
  const declared = new Set<string>();
  const collect = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.name)) {
      const { text } = node.name;
      // Two constants of one name could be either: neither is read.
      if (declared.has(text)) constants.delete(text);
      else constants.set(text, node.initializer);
      declared.add(text);
    }
    ts.forEachChild(node, collect);
  };
  collect(source);

  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isNewExpression(node) && node.expression.getText(source) === "Error") return;
    if (ts.isCallExpression(node) && node.expression.getText(source).startsWith("console.")) return;
    if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) {
      const { parent } = node;
      const refusal =
        (ts.isCallExpression(parent) && REFUSES.test(parent.expression.getText(source))) ||
        (ts.isPropertyAssignment(parent) && MESSAGE.test(parent.name.getText(source)));
      found.push(
        ...textsOf(node, constants).filter((text) => SENTENCE.test(text) || (refusal && /^[A-Z]/.test(text))),
      );
      if (ts.isTemplateExpression(node)) return;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
};

const written = [...new Set(globSync("**/*.sync.ts", { cwd: lib }).flatMap(sentencesIn))].sort();

describe("the refusals the local writes make", () => {
  it.each(written.filter((m) => !(m in NOT_REFUSALS)))("has its Spanish: %s", (message) => {
    const match = messageKey(errors.text, message);
    expect(match, message).not.toBeNull();
    // No English in a placeholder: it would come out as it is.
    for (const value of Object.values(match?.values ?? {})) expect(value).toBe(VALUE);
    expect(inSpanish(message)).not.toBeNull();
  });

  it("are read from the source, in each shape they're written in", () => {
    expect(written).toContain("This event was already rescheduled"); // refuse("…")
    expect(written).toContain("This repeat has no visits"); // { path, message: "…" }
    expect(written).toContain("This isn't a repeating visit"); // a file's own helper
    expect(written).toContain("Check the provider's name"); // what `??` falls back to
    expect(written).toContain("Choose conditions on this care recipient's profile"); // a constant
    expect(written).toContain("The new pharmacy is invalid"); // a template, its constant's words in it
    expect(written).toContain("7 has no medications."); // a template, a name in it
    expect(written).toContain("The dose is invalid"); // either side of a condition
  });

  it("exempts only sentences that are still written", () => {
    expect(Object.keys(NOT_REFUSALS).filter((m) => !written.includes(m))).toEqual([]);
  });
});

/** Values that between them fail every kind of check. */
const WRONG: unknown[] = [
  undefined,
  null,
  true,
  "",
  "x",
  "x".repeat(200_000),
  0,
  -1,
  0.5,
  -1e300,
  1e300,
  NaN,
  [],
  [null],
  Array.from({ length: 2_000 }, () => null),
  {},
  { unknown: 1 },
  { one: 1, two: 2 },
  new Date(NaN),
];

/** A schema and every schema inside it. */
const schemasIn = (value: unknown, seen: Set<unknown>): z.core.$ZodType[] => {
  if (typeof value !== "object" || value === null || seen.has(value)) return [];
  seen.add(value);
  if (!("_zod" in value)) return Array.isArray(value) ? value.flatMap((item) => schemasIn(item, seen)) : [];
  const node = value as z.core.$ZodType;
  const { shape, getter, ...rest } = node._zod.def as object as Record<string, object>;
  const inside: unknown[] = [
    ...Object.values(rest),
    ...Object.values<unknown>({ ...shape }),
    typeof getter === "function" ? (getter as () => unknown)() : null,
  ];
  return ["run" in node._zod ? [node] : [], ...inside.map((part) => schemasIn(part, seen))].flat();
};

/** What Zod itself says of values that are wrong for a schema: a message of the schema's own isn't Zod's. */
const defaultsOf = (node: z.core.$ZodType) =>
  WRONG.flatMap((value) => {
    const issues = () => {
      try {
        return z.core.safeParse(node, value, { reportInput: true }).error?.issues ?? [];
      } catch {
        return []; // a refinement that only takes its own kind of value
      }
    };
    return issues()
      .filter((issue) => z.config().localeError?.(issue as z.core.$ZodRawIssue) === issue.message)
      .map((issue) => issue.message);
  });

const defaults = [...new Set(schemasIn(Object.values(schema), new Set()).flatMap(defaultsOf))];

describe("what Zod says where a schema has no message", () => {
  it("has its Spanish, for everything a schema can raise", () => {
    expect(defaults.filter((message) => !messageKey(errors.text, message))).toEqual([]);
    expect(defaults.filter((message) => !inSpanish(message))).toEqual([]);
  });

  it("is said plainly in English where it's a limit, whichever schema raises it", () => {
    const limits = defaults.filter((message) => /^Too (big|small)/.test(message));
    expect(limits).not.toEqual([]);
    expect(limits.filter((message) => plainLimit(message) === message)).toEqual([]);
  });

  it("leaves no English in it: a placeholder holds a number", () => {
    const held = defaults.flatMap((message) => Object.values(messageKey(errors.text, message)?.values ?? {}));
    expect(held).not.toEqual([]);
    expect(held.filter((value) => !/^-?\d+(\.\d+)?$/.test(value))).toEqual([]);
  });

  it("is read from Zod, of each kind", () => {
    expect(defaults).toContain("Invalid input"); // a union
    expect(defaults).toContain("Invalid input: expected string, received undefined"); // a type
    expect(defaults).toContain('Invalid option: expected one of "c"|"f"'); // an enum
    expect(defaults).toContain("Invalid UUID"); // a format
    expect(defaults).toContain('Unrecognized keys: "one", "two"'); // a strict object
    expect(defaults).toContain("Too small: expected array to have >=1 items"); // a size
  });

  it("drops the technical part, whatever the values", () => {
    const says = (type: z.ZodType, value: unknown) =>
      inSpanish(type.safeParse(value).error?.issues[0]?.message ?? "");
    expect(says(z.string(), 1)).toBe("Este valor no es válido");
    expect(says(z.union([z.string(), z.boolean()]), 1)).toBe("Este valor no es válido");
    expect(says(z.enum(["a", "b\nc"]), "c")).toBe("Elige una de las opciones");
    expect(says(z.literal(true), false)).toBe("Este valor no es válido");
    expect(says(z.array(z.string()).length(2), ["a"])).toBe("Exactamente 2 elementos");
  });
});
