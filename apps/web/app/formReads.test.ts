import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// A form's text is read with lib/core/form.ts's formString, so a fix to the
// read is made once: `formString(form, "name")`, never a local
// `typeof form.get("name") === "string"` check.

const app = new URL("./", import.meta.url);

const FORM_MODULE = "lib/core/form.ts";

/** Whether a node is a one-argument `.get(…)` call. */
const isGetCall = (node: ts.Node | undefined): boolean =>
  node !== undefined &&
  ts.isCallExpression(node) &&
  node.arguments.length === 1 &&
  ts.isPropertyAccessExpression(node.expression) &&
  node.expression.name.text === "get";

/** The closest function around a node, or its file when it's in none. */
const functionAround = (node: ts.Node): ts.Node => {
  let around = node.parent;
  while (!ts.isFunctionLike(around) && !ts.isSourceFile(around)) around = around.parent;
  return around;
};

/** What a `typeof … === "string"` (or `!==`) comparison tests, if the node is one. */
const stringTested = (node: ts.Node): ts.Expression | undefined =>
  ts.isBinaryExpression(node) &&
  (node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken ||
    node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken) &&
  ts.isTypeOfExpression(node.left) &&
  ts.isStringLiteralLike(node.right) &&
  node.right.text === "string"
    ? node.left.expression
    : undefined;

/** Whether a source checks for itself that a form's value is text. */
const ownFormRead = (source: string): boolean => {
  // Other things have a `get` too (a map, a query), so only a source with form data counts.
  if (!source.includes("FormData") && !source.includes("formData(")) return false;
  const file = ts.createSourceFile("module.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const tested: ts.Expression[] = [];
  const reads: ts.VariableDeclaration[] = [];
  const visit = (node: ts.Node): void => {
    const expression = stringTested(node);
    if (expression) tested.push(expression);
    if (ts.isVariableDeclaration(node) && isGetCall(node.initializer)) reads.push(node);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return tested.some(
    (expression) =>
      isGetCall(expression) ||
      (ts.isIdentifier(expression) &&
        reads.some(
          (read) =>
            ts.isIdentifier(read.name) &&
            read.name.text === expression.text &&
            functionAround(read) === functionAround(expression),
        )),
  );
};

/** Every TypeScript module under app/ but tests, test worlds and the form module, by its path there. */
const appSources = () =>
  readdirSync(app, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !/World\.tsx?$/.test(f))
    .filter((f) => f !== FORM_MODULE)
    .map((f) => ({ path: f, source: readFileSync(new URL(f, app), "utf8") }));

describe("a form's text", () => {
  it("is read with lib/core/form's formString, never checked in the module", () => {
    const sources = appSources();
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.filter(({ source }) => ownFormRead(source)).map(({ path }) => path)).toEqual([]);
  });

  it.each([
    [
      "a text helper",
      `const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};`,
    ],
    [
      "a trimming helper",
      `function trimmed(form: FormData, name: string) {
  const value = form.get(name);
  if (typeof value !== "string") return null;
  return value.trim() || null;
}`,
    ],
    [
      "an inline read into a local",
      `export async function clientAction({ request }: Args) {
  const form = await request.formData();
  const raw = form.get("name");
  const name = typeof raw === "string" ? raw : "";
  return save(name);
}`,
    ],
    ["a direct check of the call", `const has = (form: FormData) => typeof form.get("a") === "string";`],
  ])("catches %s", (_, source) => {
    expect(ownFormRead(source)).toBe(true);
  });

  it.each([
    [
      "formString calls",
      `const parse = (form: FormData) => ({ name: formString(form, "name"), note: formString(form, "note").trim() || null });`,
    ],
    [
      "a getAll read",
      `const ids = (form: FormData) => form.getAll("id").flatMap((v) => (typeof v === "string" && v ? [v] : []));`,
    ],
    ["a comparison with a fixed value", `const ticked = (form: FormData) => form.get("a") === "on";`],
    [
      "a typeof of another value",
      `const parse = (form: FormData, value: unknown) => {
  const intent = form.get("intent");
  return intent === "save" && typeof value === "string" ? value : "";
};`,
    ],
    [
      "a value of the same name in another function",
      `const intentOf = (form: FormData) => {
  const value = form.get("intent");
  return value === "save";
};
const text = (value: unknown) => (typeof value === "string" ? value : "");`,
    ],
    [
      "the same code with no form data",
      `const text = (values: Map<string, unknown>, name: string) => {
  const value = values.get(name);
  return typeof value === "string" ? value : "";
};`,
    ],
  ])("leaves %s", (_, source) => {
    expect(ownFormRead(source)).toBe(false);
  });
});
