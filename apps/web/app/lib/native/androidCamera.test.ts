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
  expect(plugin).toContain("seen.contains(box.centerX(), box.centerY())");
  expect(plugin).toContain('notifyListeners("text", said(lines, codes))');
  expect(source("java/com/caretook/app/LabelReader.kt")).toContain("code.boundingBox");
});

it("a camera allowed after its scan was closed isn't opened: the answer is held to the turn it was asked in", () => {
  const plugin = source("java/com/caretook/app/TextCapturePlugin.kt");
  expect(plugin).toMatch(/asking = turn\s+requestPermissionForAlias\("camera"/);
  const answered = /fun cameraAnswered[\s\S]*?\n {4}\}\n/.exec(plugin)?.[0] ?? "";
  expect(answered).toContain('asking != turn -> call.fail("stopped")');
  expect(answered.indexOf("asking != turn")).toBeLessThan(answered.indexOf("open(call)"));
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
