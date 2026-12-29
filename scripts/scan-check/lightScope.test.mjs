// How dark the scanner's camera found it is shown in a debug build alone (B-4658).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const swift = (name) =>
  readFileSync(new URL(`../../apps/web/ios/App/App/${name}.swift`, import.meta.url), "utf8");
/** The file as a release compiles it. */
const released = (text) => text.replace(/^ *#if DEBUG\n[\s\S]*?^ *#endif\n/gm, "");

describe("the scanner's light", () => {
  it("shows its reading in a debug build alone", () => {
    for (const name of ["TextCapture", "CaptureHost"]) {
      expect(swift(name)).toMatch(/showWeighed\(/);
      expect(released(swift(name))).not.toMatch(/showWeighed\(|\bweighed\.text/);
    }
  });
});
