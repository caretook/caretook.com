import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const app = (path: string) => readFileSync(new URL(`../../../ios/App/App/${path}`, import.meta.url), "utf8");

// iOS ends an app that opens the camera (a file field does) or the microphone without saying why. Each is one
// question for every use, so a second entry would win or lose silently; a language's own file wins over the plist.
it.each(["NSCameraUsageDescription", "NSMicrophoneUsageDescription", "NSSpeechRecognitionUsageDescription"])(
  "the iPhone app says why, once and in both languages: %s",
  (key) => {
    const plist = app("Info.plist");
    expect(plist).toMatch(new RegExp(`<key>${key}</key>\\s*<string>[^<]+</string>`));
    expect(plist.match(new RegExp(`<key>${key}<`, "g"))).toHaveLength(1);
    for (const language of ["en", "es"])
      expect(
        app(`${language}.lproj/InfoPlist.strings`).match(new RegExp(`^"${key}" = ".+";$`, "gm")),
      ).toHaveLength(1);
  },
);
