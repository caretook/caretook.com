import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const source = (path: string) =>
  readFileSync(new URL(`../../../android/app/src/main/${path}`, import.meta.url), "utf8");

it("the Android app may ask for the microphone, and a device without one still gets the app", () => {
  const manifest = source("AndroidManifest.xml");
  expect(manifest).toContain('<uses-permission android:name="android.permission.RECORD_AUDIO" />');
  expect(manifest).toContain(
    '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
  );
});

it("the Android app may see the phone's own listener: without that, none is there to ask", () => {
  expect(source("AndroidManifest.xml")).toMatch(
    /<queries>[\s\S]*<action android:name="android\.speech\.RecognitionService" \/>[\s\S]*<\/queries>/,
  );
});

it("the page can reach the listener: the plugin is registered before the page's bridge starts", () => {
  const activity = source("java/com/caretook/app/MainActivity.java");
  const at = activity.indexOf("registerPlugin(DictationPlugin.class)");
  expect(at).toBeGreaterThan(0);
  expect(at).toBeLessThan(activity.indexOf("super.onCreate("));
});
