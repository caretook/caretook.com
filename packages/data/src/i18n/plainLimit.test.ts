import { describe, expect, it } from "vitest";
import { z } from "zod";
import { plainLimit } from "./plainLimit";

const said = (schema: z.ZodType, value: unknown) =>
  plainLimit(schema.safeParse(value).error?.issues[0]?.message ?? "");

describe("plainLimit", () => {
  // Zod's wording is read from Zod itself; which words are used is free, but not the number or the direction.
  it.each([
    ["a text too long", z.string().max(1000), "x".repeat(1001), "1,000", /fewer/],
    ["a text too short", z.string().min(3), "a", "3", /at least/],
    ["a text of one length", z.string().length(5), "a", "5", /exactly/],
    ["a list too long", z.array(z.string()).max(2), ["a", "b", "c"], "2", /fewer/],
    ["a list too short", z.array(z.string()).min(2), [], "2", /at least/],
    ["a number too big", z.number().max(2.5), 3, "2.5", /less/],
    ["a number too small", z.number().min(-2), -3, "-2", /more/],
  ])("keeps the number and direction of %s", (_, schema, value, number, direction) => {
    const words = said(schema, value);
    expect(words).toContain(number);
    expect(words).toMatch(direction);
    expect(words).not.toMatch(/expected|[<>]=/);
  });

  it("leaves a message that isn't Zod's own", () => {
    expect(plainLimit("Enter a name")).toBe("Enter a name");
  });
});
