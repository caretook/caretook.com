// Only the label check keeps what a scan read: nothing of Caretook itself may reach the recordings' file writer.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CHECK_ROUTE = "apps/web/app/routes/dev/scan-check/";
const tracked = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "apps/web/app"], {
  cwd: ROOT,
  encoding: "utf8",
})
  .split("\n")
  .filter((path) => /\.tsx?$/.test(path));
const imports = (path) =>
  [...readFileSync(`${ROOT}${path}`, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map(
    ([, from]) => from,
  );

describe("the recordings' file writer", () => {
  it("is imported by the label check's route alone", () => {
    const users = tracked.filter((path) => imports(path).some((from) => /(^|\/)recordFiles$/.test(from)));
    expect(users.length).toBeGreaterThan(0);
    expect(users.filter((path) => !path.startsWith(CHECK_ROUTE))).toEqual([]);
  });

  it("is reached by no screen outside that route through the record screen either", () => {
    const users = tracked.filter((path) =>
      imports(path).some((from) => /scan-check\/(record|start|recordFiles)$/.test(from)),
    );
    expect(users.filter((path) => !path.startsWith(CHECK_ROUTE))).toEqual([]);
  });
});

describe("the recording's format", () => {
  it("imports no native module, so Node and the scripts can run it", () => {
    const from = imports("apps/web/app/lib/scan/recording.ts");
    expect(from.filter((one) => /capacitor|native|^~\//.test(one))).toEqual([]);
  });
});
