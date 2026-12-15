import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// A route whose shouldRevalidate only skips submissions re-exports the one in
// lib/core/revalidate.ts, so a fix to the rule is made once:
// `export { shouldRevalidate } from "~/lib/core/revalidate";`. A route that
// also decides on something else (the query, the action's result) keeps its own.

const routes = new URL("./", import.meta.url);

const SUBMIT_ONLY = "if(formMethod)returnfalse;returndefaultShouldRevalidate;";

/** Whether a source defines its own `shouldRevalidate` (function or const) with the submit-only body. */
const ownSubmitOnlyCopy = (source: string): boolean => {
  // Parsing is slow, and few modules mention it at all.
  if (!source.includes("shouldRevalidate")) return false;
  const file = ts.createSourceFile("route.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const bodies = file.statements.flatMap((statement): (ts.Node | undefined)[] => {
    if (ts.isFunctionDeclaration(statement))
      return statement.name?.text === "shouldRevalidate" ? [statement.body] : [];
    if (!ts.isVariableStatement(statement)) return [];
    return statement.declarationList.declarations
      .filter(({ name }) => ts.isIdentifier(name) && name.text === "shouldRevalidate")
      .map(({ initializer }) =>
        initializer && (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))
          ? initializer.body
          : undefined,
      );
  });
  return bodies.some(
    (body) =>
      body !== undefined &&
      ts.isBlock(body) &&
      // A statement's own text leaves out the comments before it.
      body.statements.map((s) => s.getText(file).replace(/\s/g, "")).join("") === SUBMIT_ONLY,
  );
};

/** Every non-test TypeScript module under routes/, by its path relative to it. */
const routeSources = () =>
  readdirSync(routes, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => ({ path: f, source: readFileSync(new URL(f, routes), "utf8") }));

describe("the submit-only shouldRevalidate", () => {
  it("is re-exported from lib/core/revalidate, never copied into a route", () => {
    const sources = routeSources();
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.filter(({ source }) => ownSubmitOnlyCopy(source)).map(({ path }) => path)).toEqual([]);
  });

  it("catches a copy, as a function or a const, however it is laid out", () => {
    const body = "if (formMethod) return false;\n  return defaultShouldRevalidate;";
    const params = "{ formMethod, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs";
    expect(ownSubmitOnlyCopy(`export function shouldRevalidate(${params}) {\n  ${body}\n}`)).toBe(true);
    expect(
      ownSubmitOnlyCopy(
        `/** Live queries keep it current. */\nexport function shouldRevalidate({\n  formMethod,\n  defaultShouldRevalidate,\n}: ShouldRevalidateFunctionArgs): boolean {\n  // Saved locally.\n  if (formMethod)\n    return false;\n\n  return defaultShouldRevalidate;\n}`,
      ),
    ).toBe(true);
    expect(ownSubmitOnlyCopy(`export const shouldRevalidate = (${params}) => {\n  ${body}\n};`)).toBe(true);
    expect(
      ownSubmitOnlyCopy(
        `export const shouldRevalidate: ShouldRevalidateFunction = function (args) {\n  ${body}\n};`,
      ),
    ).toBe(true);
  });

  it("leaves a rule that also skips when only the query changed", () => {
    expect(
      ownSubmitOnlyCopy(
        `export function shouldRevalidate({ formMethod, defaultShouldRevalidate, currentUrl, nextUrl }: ShouldRevalidateFunctionArgs) {
  if (formMethod) return false;
  if (onlyQueryChanged(currentUrl, nextUrl)) return false;
  return defaultShouldRevalidate;
}`,
      ),
    ).toBe(false);
  });

  it("leaves a re-export", () => {
    expect(ownSubmitOnlyCopy('export { shouldRevalidate } from "~/lib/core/revalidate";')).toBe(false);
  });
});
