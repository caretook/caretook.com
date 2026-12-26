import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const swift = readFileSync(new URL("../../apps/web/ios/App/App/Dictation.swift", import.meta.url), "utf8");
/** The file without its comments: they may say what it doesn't do. */
const code = swift.replace(/\/\/.*$/gm, "");

describe("the iPhone's listener", () => {
  it("keeps sound in memory only: no file, no recorder, no network, no log", () => {
    expect(code).not.toMatch(
      /AVAudioFile|AVAudioRecorder|FileManager|FileHandle|URLSession|write\(to|\bhttp|\bprint\(|NSLog|os_log|Logger\(/,
    );
    // A failure says its kind, never the error's own words; and the phone's own sureness isn't asked for.
    expect(code).not.toMatch(/localizedDescription|"\\\(error\)"|transcriptionConfidence/);
  });

  it("names Apple's newer speech classes only where iOS 26 is promised", () => {
    const speech = /SpeechAnalyzer|DictationTranscriber|AssetInventory|AnalyzerInput|AnalysisContext/;
    // Each top-level declaration ends at a brace in the first column.
    const [plugin, ...rest] = code
      .split(/\n}\n/)
      .filter((one) => speech.test(one) || /DictationTake/.test(one));
    // The plugin's own class is for every iPhone: it names none of them, and reaches the take only behind a check.
    expect(plugin).toMatch(/class Dictation: CAPPlugin/);
    expect(plugin).not.toMatch(speech);
    for (const part of plugin.split(/\n\n/).filter((one) => /DictationTake/.test(one)))
      expect(part, part.trim().slice(0, 60)).toMatch(/available\(iOS 26\.0, \*\)/);
    expect(rest.length).toBeGreaterThan(0);
    for (const one of rest) expect(one, one.trim().slice(0, 60)).toMatch(/^@available\(iOS 26\.0, \*\)$/m);
  });
});
