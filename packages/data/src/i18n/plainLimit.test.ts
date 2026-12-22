import { describe, expect, it } from "vitest";
import { z } from "zod";
import { plainLimit } from "./plainLimit";

const said = (schema: z.ZodType, value: unknown) =>
  plainLimit(schema.safeParse(value).error?.issues[0]?.message ?? "");

describe("plainLimit", () => {
  it("keeps each limit's number and direction, as this version of Zod words them", () => {
    expect(said(z.string().max(1000), "x".repeat(1001))).toBe("Keep this to 1,000 characters or fewer");
    expect(said(z.string().min(3), "a")).toBe("Use at least 3 characters");
    expect(said(z.string().min(1), "")).toBe("Fill this in");
    expect(said(z.string().length(5), "a")).toBe("Use exactly 5 characters");
    expect(said(z.array(z.string()).max(1), ["a", "b"])).toBe("Keep this to 1 or fewer");
    expect(said(z.array(z.string()).min(2), [])).toBe("Add at least 2");
    expect(said(z.number().max(2.5), 3)).toBe("Enter 2.5 or less");
    expect(said(z.number().min(-2), -3)).toBe("Enter -2 or more");
  });

  it("leaves a message that isn't Zod's own", () => {
    expect(plainLimit("Enter a name")).toBe("Enter a name");
  });
});
