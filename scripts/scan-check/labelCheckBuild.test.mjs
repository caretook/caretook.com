import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { labelCheckStep, parseArgs, startsFirst, tryStep } from "../build/native.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
// What it does, without what its comments say.
const workflow = read(".github/workflows/label-check-build.yml")
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("#"))
  .join("\n");

test("GitHub's build of the label check runs on the free runner, for one branch or by hand, and holds no secret", () => {
  // A larger runner is billed even for a public repo.
  expect(workflow.match(/runs-on: (.+)/g)).toEqual(["runs-on: xcode-27"]);
  expect(workflow).not.toMatch(/-x?large/);
  // Never for a pull request: a stranger's branch would run it.
  expect(workflow).not.toMatch(/pull_request/);
  expect(workflow).toMatch(/workflow_dispatch:/);
  expect(workflow).toMatch(/push:\n {4}branches:\n {6}- prd\/scan-displays\n/);
  expect(workflow).not.toMatch(/secrets\./);
  expect(workflow).toMatch(/permissions:\n {2}contents: read\n/);
});

test("Xcode's version alone compiles the image call, and the unsigned build makes no signature", () => {
  const [, signed] = labelCheckStep("ios", "web", { xcode: 26 });
  const [, unsigned] = labelCheckStep("ios", "web", { unsigned: true, xcode: 27 });
  expect(signed).toContain("APP_SWIFT_CONDITIONS=LABEL_CHECK");
  expect(signed).toContain("-allowProvisioningUpdates");
  expect(unsigned).toContain("APP_SWIFT_CONDITIONS=LABEL_CHECK IMAGE_MODEL");
  expect(unsigned).toContain("CODE_SIGNING_ALLOWED=NO");
  expect(unsigned).not.toContain("-allowProvisioningUpdates");
  // Signed on a Mac that has Xcode 27, it compiles the call too; unsigned by an older one, it doesn't.
  expect(labelCheckStep("ios", "web", { xcode: 27 })[1]).toContain(
    "APP_SWIFT_CONDITIONS=LABEL_CHECK IMAGE_MODEL",
  );
  expect(labelCheckStep("ios", "web", { unsigned: true, xcode: 26 })[1]).toContain(
    "APP_SWIFT_CONDITIONS=LABEL_CHECK",
  );
  expect(workflow).toMatch(/LABEL_CHECK_UNSIGNED: "1"/);
});

test("the try is the whole app under its own id, unsigned on GitHub, with a placeholder where the sync address goes", () => {
  const [, shell] = tryStep("web", { unsigned: true, xcode: 27 });
  expect(shell).toContain("APP_ID=com.caretook.app.scantry");
  expect(shell).toContain("APP_DISPLAY_NAME=Caretook try");
  expect(shell).toContain("CODE_SIGNING_ALLOWED=NO");
  // The label check's own Swift is never in it; the model's call is, by Xcode's version alone.
  expect(shell).toContain("APP_SWIFT_CONDITIONS=IMAGE_MODEL");
  expect(tryStep("web", { xcode: 26 })[1]).toContain("APP_SWIFT_CONDITIONS=");
  expect(workflow).toMatch(/native\.mjs ios --try --server staging/);
  // The real address is not public: no workflow may hold it.
  expect(workflow.match(/VITE_POWERSYNC_URL: (.+)/g)).toEqual([
    "VITE_POWERSYNC_URL: https://placeholder.invalid",
  ]);
  expect(workflow).toMatch(/try-commit\.txt/);
});

test("an iPhone build made to install by cable is started in the simulator first, unasked; GitHub's unsigned one on the Mac that signs it", () => {
  const starts = (args, how) => startsFirst(parseArgs(args), how);
  const tried = ["ios", "--try", "--server", "staging"];
  for (const args of [tried, ["ios", "--label-check"]]) {
    expect(starts(args)).toBe(true);
    expect(starts(args, { unsigned: true })).toBe(false);
    expect(starts([...args, "--start-only"], { unsigned: true })).toBe(true);
  }
  expect(starts(["android", "--label-check"])).toBe(false);
  expect(starts(["ios"])).toBe(false);
  expect(() => parseArgs(["ios", "--start-only"])).toThrow(/--start-only/);
});

test("a try names a deployed server, on iOS, and is never a release nor the label check", () => {
  expect(parseArgs(["ios", "--try", "--server", "staging"])).toMatchObject({ try: true, server: "staging" });
  expect(() => parseArgs(["ios", "--try"])).toThrow(/--server/);
  expect(() => parseArgs(["android", "--try", "--server", "staging"])).toThrow(/ios only/);
  expect(() => parseArgs(["ios", "--try", "--release", "--server", "staging"])).toThrow(/never a release/);
  expect(() => parseArgs(["ios", "--try", "--label-check", "--server", "staging"])).toThrow(
    /never a release/,
  );
});
