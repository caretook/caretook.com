import { describe, expect, it } from "vitest";
import { z } from "zod";

import { invalid, issuesOf } from "./invalid";

describe("invalid", () => {
  const parsed = z.object({ name: z.object({ first: z.string() }) }).safeParse({ name: { first: 1 } });
  if (parsed.success) throw new Error("the fixture should fail to parse");

  it("builds the service's invalid error with the issues' paths joined by dots", () => {
    const error = invalid("providerService:invalid", parsed.error);
    expect(error.code).toBe("providerService:invalid");
    expect(error.meta).toEqual({
      issues: [{ path: "name.first", message: parsed.error.issues[0]?.message }],
    });
  });

  it("takes a Zod error, anything carrying its issues, or the issues themselves alike", () => {
    expect(issuesOf({ issues: parsed.error.issues })).toEqual(issuesOf(parsed.error));
    expect(issuesOf(parsed.error.issues)).toEqual(issuesOf(parsed.error));
    expect(issuesOf([{ path: ["a", 0], message: "m" }])).toEqual([{ path: "a.0", message: "m" }]);
  });
});
