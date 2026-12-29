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
      imports(path).some((from) => /scan-check\/(record|recordSession|start|recordFiles)$/.test(from)),
    );
    expect(users.filter((path) => !path.startsWith(CHECK_ROUTE))).toEqual([]);
  });
});

describe("what the scanner tells of a scan", () => {
  it("is asked for by no screen of the app, nor is a scan with no end: the label check's route alone", () => {
    const code = (path) => readFileSync(`${ROOT}${path}`, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    const own = ["apps/web/app/components/scan/ScanScreen.tsx", "apps/web/app/lib/scan/useScan.ts"];
    const users = tracked.filter((path) => /\b(onSaw|OnSaw|endless)\b/.test(code(path)));
    expect(users).toEqual(expect.arrayContaining([...own, `${CHECK_ROUTE}record.tsx`]));
    const others = users.filter((path) => !path.startsWith(CHECK_ROUTE) && !own.includes(path));
    expect(others).toEqual(["apps/web/app/lib/scan/scanSaw.ts"]);
    // The scanner hands them on to its own hook, and gives neither a value of its own.
    expect(code(own[0]).match(/\bonSaw=|\bendless=/g)).toBeNull();
    // Whatever is spread into the scanner could hold one unseen.
    for (const path of tracked.filter((one) => !/\.test\./.test(one)))
      expect(code(path), path).not.toMatch(/<ScanScreen\b[^>]*\{\.\.\./);
  });

  it("is kept by nothing outside that route: only it makes a recording", () => {
    const users = tracked.filter(
      (path) =>
        !/\.test\./.test(path) &&
        /import (?!type)[^;]*\brecorder\b[^;]*\/recording"/.test(readFileSync(`${ROOT}${path}`, "utf8")),
    );
    expect(users).toEqual([`${CHECK_ROUTE}recordSession.ts`]);
  });

  it("is in the label check's build alone: no other has the route", () => {
    const routes = readFileSync(`${ROOT}apps/web/app/routes.ts`, "utf8");
    expect(routes.match(/index\("[^"]*scan-check[^"]*"\)/g)).toHaveLength(1);
    expect(routes).toMatch(/labelCheck\s*\? checkRoutes/);
    expect(routes).toMatch(/composeRoutes\(isNative, process\.env\.LABEL_CHECK === "1"\)/);
  });
});

describe("the recording's format", () => {
  it("imports no native module, so Node and the scripts can run it", () => {
    const from = imports("apps/web/app/lib/scan/recording.ts");
    expect(from.filter((one) => /capacitor|native|^~\//.test(one))).toEqual([]);
  });
});
