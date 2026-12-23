// The staging sign-in helper (staging.mjs): what keeps the password private. No network, no browser.
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  STAGING,
  assertStaging,
  fillSecret,
  readPassword,
  refuseDebugLog,
  rotate,
  seededEmail,
  signInOnStaging,
  writePrivate,
} from "./staging.mjs";

const SECRET = "a-long-fictional-staging-password";
let dir;
let file;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "staging-"));
  file = join(dir, "private", "password");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const messageOf = (fn) => {
  try {
    fn();
  } catch (e) {
    return e.message;
  }
  return undefined;
};

describe("the password file", () => {
  it("is written and read back, for its owner only", () => {
    writePrivate(file, SECRET);
    expect(readPassword(file)).toBe(SECRET);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(statSync(join(dir, "private")).mode & 0o777).toBe(0o700);
  });

  it("is refused when others can read it, without its text", () => {
    writePrivate(file, SECRET);
    for (const mode of [0o640, 0o604]) {
      chmodSync(file, mode);
      expect(messageOf(() => readPassword(file))).toMatch(/others can read/);
      expect(messageOf(() => readPassword(file))).not.toContain(SECRET);
    }
  });

  it("is refused as a link, and named when missing or empty", () => {
    expect(() => readPassword(file)).toThrow(/no staging password on this machine/);
    writePrivate(file, "\n");
    expect(() => readPassword(file)).toThrow(/is empty/);
    const target = join(dir, "target");
    writeFileSync(target, SECRET, { mode: 0o600 });
    const link = join(dir, "link");
    symlinkSync(target, link);
    expect(() => readPassword(link)).toThrow(/not a plain file/);
  });
});

describe("where the password may go", () => {
  it("is staging's own origin only", () => {
    expect(() => assertStaging(`${STAGING}/sign-in`)).not.toThrow();
    for (const url of [
      "https://caretook.com/sign-in",
      "https://demo.caretook.com/sign-in",
      "http://staging.caretook.com/sign-in",
      "https://staging.caretook.com.example.com/",
      "http://localhost:5173/sign-in",
    ])
      expect(() => assertStaging(url), url).toThrow(/is not staging/);
  });

  it("never reaches a page that left staging", async () => {
    writePrivate(file, SECRET);
    const filled = [];
    let url = "about:blank";
    const locator = (selector) => ({
      fill: async (text) => void filled.push([selector, text]),
      click: async () => void (url = "https://caretook.com/sign-in"),
      waitFor: async () => undefined,
    });
    const page = {
      goto: async (to) => ((url = to), { headers: () => ({}), ok: () => true }),
      url: () => url,
      locator,
    };
    await expect(signInOnStaging(page, { passwordFile: file })).rejects.toThrow(/is not staging/);
    expect(filled).toEqual([['input[name="email"]', "member@example.com"]]);
  });

  it("is a seeded account's form only", () => {
    expect(seededEmail("member")).toBe("member@example.com");
    expect(() => seededEmail("someone@caretook.com")).toThrow(/seeded account/);
  });
});

describe("what a failure says", () => {
  it("leaves the password out of a failed fill (Playwright's own error quotes it)", async () => {
    const locator = { fill: async (text) => Promise.reject(new Error(`Call log: fill("${text}")`)) };
    const error = await fillSecret(locator, SECRET).catch((e) => e);
    expect(error.message).toMatch(/couldn't fill/);
    expect(`${error.stack} ${JSON.stringify(error)} ${String(error.cause)}`).not.toContain(SECRET);
  });

  it("refuses to sign in with Playwright's debug log on", () => {
    for (const env of [{ DEBUG: "pw:api" }, { DEBUG: "*" }, { PWDEBUG: "1" }])
      expect(() => refuseDebugLog(env)).toThrow(/refused/);
    expect(() => refuseDebugLog({ DEBUG: "vite:deps" })).not.toThrow();
    expect(() => refuseDebugLog({})).not.toThrow();
  });
});

describe("rotate", () => {
  it("hands a new password to GitHub by stdin, then the file, then seeds staging", () => {
    const calls = [];
    rotate({ file, gh: (args, input) => calls.push({ args, input }) });
    const password = readFileSync(file, "utf8");
    expect(password.length).toBeGreaterThanOrEqual(40);
    expect(calls.map((c) => c.args.slice(0, 3))).toEqual([
      ["secret", "set", "SEED_USER_PASSWORD"],
      ["workflow", "run", "seed-staging.yml"],
    ]);
    expect(calls[0].input).toBe(password);
    expect(calls[0].args).toEqual(expect.arrayContaining(["--env", "staging"]));
    expect(calls.flatMap((c) => c.args)).not.toContain(password);
  });

  it("keeps the old password when GitHub refuses the new one", () => {
    writePrivate(file, SECRET);
    const gh = () => {
      throw new Error("HTTP 403");
    };
    expect(() => rotate({ file, gh })).toThrow("HTTP 403");
    expect(readPassword(file)).toBe(SECRET);
  });
});
