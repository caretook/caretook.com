import { describe, expect, it } from "vitest";
import { parseRemovePasskeysArgs } from "./removePasskeysArgs";

describe("parseRemovePasskeysArgs", () => {
  it("takes the email and the reason, in either form and order", () => {
    const parsed = { email: "sam@example.com", reason: "Lost phone" };
    expect(parseRemovePasskeysArgs(["sam@example.com", "--reason", " Lost phone "])).toEqual(parsed);
    expect(parseRemovePasskeysArgs(["--reason=Lost phone", "--", "sam@example.com"])).toEqual(parsed);
  });

  it.each([
    ["no email", ["--reason", "marker"]],
    ["an empty email", ["", "--reason", "marker"]],
    ["no reason", ["marker@example.com"]],
    ["a reason with no value", ["marker@example.com", "--reason"]],
    ["a blank reason", ["marker@example.com", "--reason", "  "]],
    ["a second word", ["a@example.com", "marker", "--reason", "Lost"]],
    ["an unknown option", ["a@example.com", "--marker", "--reason", "Lost"]],
  ])("refuses %s, and doesn't repeat what was typed", (_, argv) => {
    const res = parseRemovePasskeysArgs(argv);
    expect(res).toHaveProperty("error");
    expect(JSON.stringify(res)).not.toContain("marker");
  });
});
