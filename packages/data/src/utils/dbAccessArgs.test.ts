import { describe, expect, it } from "vitest";
import {
  connectionStringFor,
  DB_ACCESS_USAGE,
  migrationsDatabaseUrl,
  parseDbAccessArgs,
} from "./dbAccessArgs";

/** A grant's command line, whole but for what each test leaves out or adds. */
const GRANT = ["grant", "sam@example.com", "--hours", "4"];
const REASON = ["--reason", "Case 12"];
const CASE = ["--case", "CASE-12"];

describe("parseDbAccessArgs", () => {
  it("reads grant, revoke and list", () => {
    expect(parseDbAccessArgs([...GRANT, ...REASON, ...CASE])).toEqual({
      command: "grant",
      email: "sam@example.com",
      hours: 4,
      reason: "Case 12",
      caseId: "CASE-12",
    });
    expect(
      parseDbAccessArgs([
        "--",
        "grant",
        "sam@example.com",
        "--hours=24",
        "--reason=Why = how",
        "--case= CASE=12 ",
      ]),
    ).toEqual({
      command: "grant",
      email: "sam@example.com",
      hours: 24,
      reason: "Why = how",
      caseId: "CASE=12",
    });
    expect(parseDbAccessArgs(["revoke", "sam@example.com"])).toEqual({
      command: "revoke",
      email: "sam@example.com",
    });
    expect(parseDbAccessArgs(["list"])).toEqual({ command: "list" });
  });

  it("needs 1 to 24 whole hours for a grant", () => {
    for (const hours of ["0", "25", "1.5", "-1", "x"]) {
      expect(
        parseDbAccessArgs(["grant", "sam@example.com", "--hours", hours, ...REASON, ...CASE]),
      ).toHaveProperty("error");
    }
    expect(parseDbAccessArgs(["grant", "sam@example.com", ...REASON, ...CASE])).toEqual({
      error: "grant needs --hours N (1–24)",
    });
  });

  it("needs a reason and a case id for a grant, and says so in the usage", () => {
    expect(parseDbAccessArgs([...GRANT, ...CASE])).toEqual({ error: 'grant needs --reason "why"' });
    expect(parseDbAccessArgs([...GRANT, ...REASON])).toEqual({ error: 'grant needs --case "id"' });
    expect(DB_ACCESS_USAGE).toContain('grant <email> --hours N --reason "why" --case "id"');
  });

  it.each([
    ["no value", []],
    ["an empty value", [""]],
    ["a blank value", ["  \t "]],
  ])("refuses --reason and --case with %s", (_, value) => {
    const reason = parseDbAccessArgs([...GRANT, ...CASE, "--reason", ...value]);
    expect(reason).toEqual({ error: expect.stringMatching(/^--reason /) as string });
    const caseId = parseDbAccessArgs([...GRANT, ...REASON, "--case", ...value]);
    expect(caseId).toEqual({ error: expect.stringMatching(/^--case /) as string });
    if (value.length === 0) return;
    expect(parseDbAccessArgs([...GRANT, ...REASON, `--case=${value[0]}`])).toEqual(caseId);
    expect(parseDbAccessArgs([...GRANT, ...CASE, `--reason=${value[0]}`])).toEqual(reason);
  });

  it("takes a reason of 500 characters and a case id of 100, after trimming, and no more", () => {
    const withLengths = (reason: number, caseId: number) =>
      parseDbAccessArgs([
        ...GRANT,
        "--reason",
        ` ${"r".repeat(reason)} `,
        "--case",
        ` ${"c".repeat(caseId)} `,
      ]);
    expect(withLengths(500, 100)).toMatchObject({ reason: "r".repeat(500), caseId: "c".repeat(100) });
    expect(withLengths(501, 100)).toEqual({ error: "--reason is 1–500 characters" });
    expect(withLengths(500, 101)).toEqual({
      error: "--case is 1–100 characters on one line, with no control characters",
    });
  });

  it.each([
    ["a line feed", "\n"],
    ["a carriage return", "\r"],
    ["a tab", "\t"],
    ["an escape", "\u001b"],
    ["a C1 control", "\u0085"],
    ["a line separator", "\u2028"],
    ["a zero-width space", "\u200b"],
    ["a direction override", "\u202e"],
    ["a lone surrogate", "\ud800"],
  ])("refuses a case id holding %s", (_, char) => {
    expect(parseDbAccessArgs([...GRANT, ...REASON, "--case", `CASE${char}12`])).toHaveProperty("error");
  });

  it("takes a case id only on a grant", () => {
    expect(parseDbAccessArgs(["revoke", "sam@example.com", "--reason", " done "])).toEqual({
      command: "revoke",
      email: "sam@example.com",
      reason: "done",
    });
    for (const option of [CASE, ["--case=CASE-12"]])
      expect(parseDbAccessArgs(["revoke", "sam@example.com", ...option])).toEqual({
        error: "revoke takes no --case",
      });
    for (const option of [REASON, CASE])
      expect(parseDbAccessArgs(["list", ...option])).toEqual({ error: "list takes no options" });
  });

  it("refuses what it doesn't know", () => {
    expect(parseDbAccessArgs([])).toHaveProperty("error");
    expect(parseDbAccessArgs(["drop", "sam@example.com"])).toHaveProperty("error");
    expect(parseDbAccessArgs(["grant", "--hours", "2", ...REASON, ...CASE])).toHaveProperty("error");
    expect(parseDbAccessArgs([...GRANT, "b@example.com", ...REASON, ...CASE])).toHaveProperty("error");
    expect(parseDbAccessArgs(["revoke", "a@example.com", "--hours", "2"])).toHaveProperty("error");
    expect(parseDbAccessArgs(["list", "a@example.com"])).toHaveProperty("error");
    expect(parseDbAccessArgs([...GRANT, ...REASON, ...CASE, "--force"])).toHaveProperty("error");
  });

  it.each([
    ["an unknown command", ["marker@example.com"]],
    ["an unknown option", ["revoke", "a@example.com", "--marker"]],
    ["an unknown option's value", ["revoke", "a@example.com", "--other=marker"]],
    ["a second email", ["revoke", "a@example.com", "marker@example.com"]],
    ["list's argument", ["list", "marker@example.com"]],
    ["wrong hours", ["grant", "a@example.com", "--hours", "marker", ...REASON, ...CASE]],
    ["a long reason", ["revoke", "a@example.com", "--reason", "marker".repeat(100)]],
    ["a long case id", [...GRANT, ...REASON, "--case", "marker".repeat(20)]],
    ["a case id on two lines", [...GRANT, ...REASON, "--case", "marker\nmarker"]],
    ["a revoke's case id", ["revoke", "a@example.com", "--case", "marker"]],
    ["a grant's case id without a reason", [...GRANT, "--case", "marker"]],
    ["a grant's reason without a case id", [...GRANT, "--reason", "marker"]],
  ])("doesn't repeat %s in its error", (_, argv) => {
    const res = parseDbAccessArgs(argv);
    expect(res).toHaveProperty("error");
    expect(JSON.stringify(res)).not.toContain("marker");
  });
});

describe("migrationsDatabaseUrl", () => {
  it("prefers the migrations URL, and falls back to DATABASE_URL only in development", () => {
    expect(
      migrationsDatabaseUrl({ MIGRATIONS_DATABASE_URL: "postgres://m", DATABASE_URL: "postgres://a" }),
    ).toEqual({
      url: "postgres://m",
    });
    expect(migrationsDatabaseUrl({ DATABASE_URL: "postgres://a" })).toEqual({ url: "postgres://a" });
    expect(migrationsDatabaseUrl({ DATABASE_URL: "postgres://a", APP_ENV: "production" })).toHaveProperty(
      "error",
    );
    expect(migrationsDatabaseUrl({})).toHaveProperty("error");
  });
});

describe("connectionStringFor", () => {
  it("swaps in the role and password, keeping host, database and options", () => {
    const url = connectionStringFor(
      "postgresql://caretook_migrations:secret@db.example.com:5432/caretook?sslmode=verify-full",
      "staff_sam_example_com",
      "p/w+=",
    );
    const parsed = new URL(url);
    expect(parsed.username).toBe("staff_sam_example_com");
    expect(decodeURIComponent(parsed.password)).toBe("p/w+=");
    expect(parsed.host).toBe("db.example.com:5432");
    expect(parsed.pathname).toBe("/caretook");
    expect(parsed.searchParams.get("sslmode")).toBe("verify-full");
    expect(url).not.toContain("secret");
  });
});
