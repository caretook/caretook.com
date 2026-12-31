import { describe, expect, it } from "vitest";
import { fillRefusal, parseReviewFillArgs } from "./reviewAccountArgs";

const parse = (server: string) => parseReviewFillArgs(["--server", server, "--email", "a@example.com"]);

describe("parseReviewFillArgs", () => {
  it("takes a server on this Mac", () => {
    expect(parse("http://localhost:6373/")).toEqual({
      server: "http://localhost:6373",
      email: "a@example.com",
    });
    expect(parse("http://127.0.0.1:6373")).toHaveProperty("server");
  });

  it.each([
    "https://caretook.com",
    "https://staging.caretook.com",
    "http://localhost.example.com",
    "http://localhost@caretook.com",
    "http://192.168.1.4:6373",
    "file://localhost/x",
    "localhost:6373",
    "caretook.com",
  ])("refuses %s", (server) => {
    expect(parse(server)).toHaveProperty("error");
  });

  it("refuses a missing value, a missing argument and an unknown one", () => {
    expect(parseReviewFillArgs(["--server", "http://localhost:1"])).toHaveProperty("error");
    expect(parseReviewFillArgs(["--email"])).toHaveProperty("error");
    expect(parseReviewFillArgs(["--password", "x"])).toHaveProperty("error");
  });
});

describe("fillRefusal", () => {
  const refusal = (of: Parameters<typeof fillRefusal>[0]) => fillRefusal(of, ["Morning"]);
  const group = {
    members: [{}],
    tables: { careGroupMemberSchema: [{}], medicationPassSchema: [{ name: "Morning" }], todoSchema: [] },
  };
  it("lets only a group of one with nothing recorded be filled", () => {
    expect(refusal(group)).toBeNull();
    expect(refusal({ ...group, members: [{}, {}] })).toMatch(/other people/);
    expect(refusal({ ...group, tables: { ...group.tables, todoSchema: [{}] } })).toMatch(/todo/);
    const passes = [{ name: "Morning" }, { name: "After lunch" }];
    expect(refusal({ ...group, tables: { ...group.tables, medicationPassSchema: passes } })).toMatch(
      /medicationPass/,
    );
  });
});
