import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { labelCheckStep } from "../build/native.mjs";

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
