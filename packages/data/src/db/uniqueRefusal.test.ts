import { describe, expect, it } from "vitest";
import { isUniqueRefusal } from "./uniqueRefusal";

const KEYS = ["first_unique", "second_unique"];

const pgError = (code: string, constraint: string) =>
  Object.assign(new Error("refused"), { code, constraint });

describe("isUniqueRefusal", () => {
  it("knows a refusal by any of the constraints, direct or under other errors", () => {
    const refusal = pgError("23505", "second_unique");
    expect(isUniqueRefusal(refusal, KEYS)).toBe(true);
    const query = new Error("query failed", { cause: refusal });
    const wrapped = Object.assign(new Error("not created", { cause: query }), { code: "baseModel:create" });
    expect(isUniqueRefusal(wrapped, KEYS)).toBe(true);
  });

  it.each([
    ["another constraint's refusal", pgError("23505", "other_unique")],
    ["another code", pgError("23503", "first_unique")],
    ["an error of neither", new Error("refused", { cause: "23505" })],
    ["a plain object", { code: "23505", constraint: "first_unique" }],
    ["nothing", undefined],
  ])("is false for %s", (_, res) => {
    expect(isUniqueRefusal(res, KEYS)).toBe(false);
  });
});
