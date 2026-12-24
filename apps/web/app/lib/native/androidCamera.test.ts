import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const source = (path: string) =>
  readFileSync(new URL(`../../../android/app/src/main/${path}`, import.meta.url), "utf8");

it("a phone with no camera, or none that focuses, still gets the app: the permission's implied features are optional", () => {
  const manifest = source("AndroidManifest.xml");
  for (const feature of ["camera.any", "camera", "camera.autofocus"])
    expect(manifest).toContain(
      `<uses-feature android:name="android.hardware.${feature}" android:required="false" />`,
    );
  expect(manifest).not.toMatch(/<uses-feature[^>]*camera[^>]*required="true"/);
});

it("a barcode outside the part of the picture shown, or with no place, is left out as a line there is", () => {
  const plugin = source("java/com/caretook/app/TextCapturePlugin.kt");
  expect(plugin).toMatch(
    /val codes = page\.codes\.filter \{ it\.box\?\.let \{ box -> seen\.contains\(box\.centerX\(\), box\.centerY\(\)\) \} == true \}/,
  );
  expect(plugin).toContain('notifyListeners("text", said(lines, codes))');
  expect(source("java/com/caretook/app/LabelReader.kt")).toContain("code.boundingBox");
});

it("the Android app may see a camera app: without that, a field that asks for the camera opens the photo picker", () => {
  const manifest = readFileSync(
    new URL("../../../android/app/src/main/AndroidManifest.xml", import.meta.url),
    "utf8",
  );
  expect(manifest).toMatch(
    /<queries>[\s\S]*<action android:name="android\.media\.action\.IMAGE_CAPTURE" \/>[\s\S]*<\/queries>/,
  );
});
