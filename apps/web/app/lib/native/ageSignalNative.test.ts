import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const source = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
const swift = source("ios/App/App/AgeSignal.swift");
const kotlin = source("android/app/src/main/java/com/caretook/app/AgeSignalPlugin.kt");

it("both apps register the plugin, under the name the wrapper asks for", () => {
  expect(source("app/lib/native/ageSignal.ts")).toContain('registerPlugin<AgeSignalPlugin>("AgeSignal")');
  expect(swift).toContain('let jsName = "AgeSignal"');
  expect(source("ios/App/App/CapacitorView.swift")).toContain("registerPluginInstance(AgeSignal())");
  expect(source("ios/App/App.xcodeproj/project.pbxproj")).toContain("AgeSignal.swift in Sources */,");
  expect(kotlin).toContain('@CapacitorPlugin(name = "AgeSignal")');
  expect(source("android/app/src/main/java/com/caretook/app/MainActivity.java")).toContain(
    "registerPlugin(AgeSignalPlugin.class);",
  );
});

it("the iPhone app has the right to ask: without it the question may never answer", () => {
  expect(source("ios/App/App/App.entitlements")).toMatch(
    /<key>com\.apple\.developer\.declared-age-range<\/key>\s*<true\/>/,
  );
});

it("the test apps, signed without that right, never ask: Apple's question would hang there; the store's app asks", () => {
  expect(source("ios/App/App/ScanCheck.entitlements")).not.toContain("declared-age-range");
  const testApps = [...source("../../scripts/build/native.mjs").matchAll(/_ID = ("[\w.]+")/g)].map(
    ([, id]) => id,
  );
  expect(testApps).not.toEqual([]);
  expect(testApps).not.toContain('"com.caretook.app"');
  expect(swift).toContain(`withoutTheRight = [${testApps.join(", ")}]`);
  expect(swift).toMatch(/#available\(iOS 26\.0, \*\), !Self\.withoutTheRight\.contains\(/);
});

it("Apple's notAvailable is a no: as an error, that person would be asked again at every start", () => {
  expect(swift).toMatch(/catch AgeRangeService\.Error\.notAvailable \{[^}]*"declined": true/);
});

it("neither plugin logs: an answer says how old someone is", () => {
  expect(swift).not.toMatch(/\bprint\(|NSLog|os_log|Logger\(|CAPLog/);
  expect(kotlin).not.toMatch(/\bLog\b|Logger|println/);
});

it("Google's push library doesn't register the phone at the app's first start", () => {
  expect(source("android/app/src/main/AndroidManifest.xml")).toMatch(
    /android:name="firebase_messaging_auto_init_enabled"\s+android:value="false"/,
  );
});
