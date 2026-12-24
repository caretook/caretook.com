import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { labelCheckStep } from "../build/native.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
// What it does, without what its comments say.
const workflow = read(".github/workflows/label-check-build.yml")
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("#"))
  .join("\n");
const swift = read("apps/web/ios/App/App/DisplayModel.swift");

test("GitHub's build of the label check runs on the free runner, for this branch or by hand, and holds no secret", () => {
  // A larger runner is billed even for a public repo.
  expect(workflow.match(/runs-on: (.+)/g)).toEqual(["runs-on: xcode-27"]);
  expect(workflow).not.toMatch(/-x?large/);
  // Never for a pull request: a stranger's branch would run it.
  expect(workflow).not.toMatch(/pull_request/);
  expect(workflow).toMatch(/workflow_dispatch:/);
  expect(workflow).toMatch(/push:\n {4}branches:\n {6}- try\/display-model\n/);
  expect(workflow).not.toMatch(/secrets\./);
  expect(workflow).toMatch(/permissions:\n {2}contents: read\n/);
});

test("only the unsigned build compiles the image call, and it makes no signature", () => {
  const [, signed] = labelCheckStep("ios", "web");
  const [, unsigned] = labelCheckStep("ios", "web", true);
  expect(signed).toContain("APP_SWIFT_CONDITIONS=LABEL_CHECK");
  expect(signed).toContain("-allowProvisioningUpdates");
  expect(unsigned).toContain("APP_SWIFT_CONDITIONS=LABEL_CHECK IMAGE_MODEL");
  expect(unsigned).toContain("CODE_SIGNING_ALLOWED=NO");
  expect(unsigned).not.toContain("-allowProvisioningUpdates");
});

test("the phone's own model is the only one asked, in the label check alone", () => {
  expect(swift.startsWith("#if LABEL_CHECK && IMAGE_MODEL\n")).toBe(true);
  expect(swift.trimEnd().endsWith("#endif")).toBe(true);
  expect(swift).toMatch(/SystemLanguageModel\.default/);
  // Apple's own cloud is still off the phone.
  expect(swift).not.toMatch(/PrivateCloudCompute/);
  expect(swift).not.toMatch(/URLSession|print\(|NSLog|os_log|Logger\(/);
});
