import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("the Android app may see a camera app: without that, a field that asks for the camera opens the photo picker", () => {
  const manifest = readFileSync(
    new URL("../../../android/app/src/main/AndroidManifest.xml", import.meta.url),
    "utf8",
  );
  expect(manifest).toMatch(
    /<queries>[\s\S]*<action android:name="android\.media\.action\.IMAGE_CAPTURE" \/>[\s\S]*<\/queries>/,
  );
});
