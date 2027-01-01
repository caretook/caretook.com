import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { labelCheckStep } from "../build/native.mjs";
import { report } from "./pullModelTry.mjs";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const swift = read("apps/web/ios/App/App/ModelPicker.swift");
const project = read("apps/web/ios/App/App.xcodeproj/project.pbxproj");

describe("the phone's own model's try", () => {
  it("is compiled into the label check's build alone", () => {
    // The whole file is inside the fence, and so is its one registration.
    expect(swift.trimStart().startsWith("#if LABEL_CHECK\n")).toBe(true);
    expect(swift.trimEnd().endsWith("#endif")).toBe(true);
    expect(swift.match(/^#(if|endif)\b/gm)).toHaveLength(2);
    const host = read("apps/web/ios/App/App/CapacitorView.swift");
    expect(host).toMatch(
      /#if LABEL_CHECK\n\s*bridge\?\.registerPluginInstance\(ModelPicker\(\)\)\n\s*#endif/,
    );
    expect(host.match(/ModelPicker/g)).toHaveLength(1);
    // Only the label check's own build step says the word; a release takes its conditions from the build
    // script too, which never gives it this one (scripts/build/native.test.mjs).
    const given = labelCheckStep("ios", "/web/")[1].find((arg) => arg.startsWith("APP_SWIFT_CONDITIONS="));
    expect(given).toMatch(/\bLABEL_CHECK\b/);
    const conditions = [...project.matchAll(/SWIFT_ACTIVE_COMPILATION_CONDITIONS = (.*);/g)].map((m) => m[1]);
    expect(conditions.sort()).toEqual([
      '"$(APP_SWIFT_CONDITIONS)"',
      '"DEBUG $(APP_SWIFT_CONDITIONS)"',
      '"DEBUG $(APP_SWIFT_CONDITIONS)"',
    ]);
    expect(project).not.toMatch(/APP_SWIFT_CONDITIONS = /);
    for (const path of ["scripts/build/native.mjs", "scripts/scan-check/installCheck.mjs"])
      expect(read(path).match(/LABEL_CHECK"/g) ?? [], path).toHaveLength(path.includes("native") ? 1 : 0);
  });

  it("asks the model on the phone and no other, and never logs", () => {
    expect(swift.match(/LanguageModelSession\(model: [^,)]+/g)).toEqual([
      "LanguageModelSession(model: SystemLanguageModel.default",
    ]);
    expect(swift).not.toMatch(/\bprint\(|NSLog|os_log|Logger\(|URLSession|http/);
    // A failure says its kind, never the error's own words.
    expect(swift).not.toMatch(/localizedDescription|"\\\(error\)"/);
  });

  it("is imported by the label check's route alone", () => {
    const names = ["modelPicker", "modelTryScreen", "modelCases.fixture"];
    const out = [];
    const walk = (dir) => {
      for (const entry of readdirSyncSafe(dir)) {
        const path = `${dir}${entry.name}`;
        if (entry.isDirectory()) walk(`${path}/`);
        else if (/\.(ts|tsx)$/.test(entry.name) && !path.includes("routes/dev/scan-check/")) {
          const text = read(path);
          if (names.some((name) => text.includes(`/${name}"`))) out.push(path);
        }
      }
    };
    walk("apps/web/app/");
    expect(out).toEqual([]);
  });

  it("is reported by counts and fixed words", () => {
    const tally = {
      asked: 2,
      answered: 1,
      refused: { guardrail: 1 },
      right: 1,
      wrong: 0,
      controlNone: 0,
      controlPointed: 0,
      seconds: [1.2, 0.1],
    };
    const said = report({
      build: "abc",
      system: "27.0.0",
      model: true,
      done: true,
      tallies: { "plain find": tally },
      outcomes: { plain: { "k3-5-quantity": "right" } },
    });
    expect(said).toContain("plain find: asked 2, answered 1, refused 1 (guardrail 1); right 1, wrong 0");
    expect(said).toContain("plain: k3-5-quantity right");
  });
});

import { readdirSync } from "node:fs";
function readdirSyncSafe(dir) {
  return readdirSync(new URL(dir, root), { withFileTypes: true });
}
