import { describe, expect, it } from "vitest";
import { parseAdminGrantArgs } from "./adminGrantArgs";

describe("parseAdminGrantArgs", () => {
  it("defaults to admin", () => {
    expect(parseAdminGrantArgs(["sam@example.com"])).toEqual({ email: "sam@example.com", role: "admin" });
  });

  it("takes --role in either form, before or after the email", () => {
    expect(parseAdminGrantArgs(["--role", "support", "sam@example.com"])).toEqual({
      email: "sam@example.com",
      role: "support",
    });
    expect(parseAdminGrantArgs(["sam@example.com", "--role=admin"])).toEqual({
      email: "sam@example.com",
      role: "admin",
    });
    expect(parseAdminGrantArgs(["--", "sam@example.com"])).toEqual({
      email: "sam@example.com",
      role: "admin",
    });
  });

  it("refuses a missing email, another role, a second email and unknown options", () => {
    expect(parseAdminGrantArgs([])).toHaveProperty("error");
    expect(parseAdminGrantArgs(["sam@example.com", "--role", "member"])).toHaveProperty("error");
    expect(parseAdminGrantArgs(["sam@example.com", "--role"])).toHaveProperty("error");
    expect(parseAdminGrantArgs(["a@example.com", "b@example.com"])).toHaveProperty("error");
    expect(parseAdminGrantArgs(["a@example.com", "--force"])).toHaveProperty("error");
  });

  it.each([
    ["an unknown option", ["a@example.com", "--marker"]],
    ["an unknown option's value", ["a@example.com", "--other=marker"]],
    ["a second email", ["a@example.com", "marker@example.com"]],
    ["another role", ["a@example.com", "--role", "marker"]],
  ])("doesn't repeat %s in its error", (_, argv) => {
    const res = parseAdminGrantArgs(argv);
    expect(res).toHaveProperty("error");
    expect(JSON.stringify(res)).not.toContain("marker");
  });
});
