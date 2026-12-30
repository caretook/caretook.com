// How dark the scanner's camera found it is told to the label check's recorder alone, and drawn by no build (B-4681).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const swift = (name) =>
  readFileSync(new URL(`../../apps/web/ios/App/App/${name}.swift`, import.meta.url), "utf8");
/** The file without its comments. */
const code = (text) => text.replace(/^ *\/\/.*\n/gm, "");
/** The file as the app compiles it, debug and release alike. */
const app = (text) => code(text.replace(/^ *#if LABEL_CHECK\n[\s\S]*?^ *#endif\n/gm, ""));

describe("the scanner's light", () => {
  it("draws its reading in no build", () => {
    expect(code(swift("CaptureHost"))).not.toMatch(/weighed|brightness/i);
  });

  it("tells its reading in the label check alone", () => {
    expect(swift("TextCapture")).toMatch(/notifyListeners\("weighed"/);
    expect(app(swift("TextCapture"))).not.toMatch(/tellChosen|tellWeighed|"weighed"/);
  });

  it("keeps its readings on the phone in a debug build alone", () => {
    const released = code(swift("TextCapture"))
      .replace(/^ *#if DEBUG && !LABEL_CHECK\n[\s\S]*?^ *#endif\n/gm, "")
      .replace(/^ *#if LABEL_CHECK\n(?:(?!^ *#endif)[\s\S])*?^ *#elseif DEBUG\n[\s\S]*?^ *#endif\n/gm, "");
    expect(swift("TextCapture")).toMatch(/light-weighed/);
    expect(released).not.toMatch(/keepWeighed|light-weighed/);
  });
});
