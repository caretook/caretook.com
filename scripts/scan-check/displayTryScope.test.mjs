import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { passes, report } from "./pullDisplayTry.mjs";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const files = ["DisplayTry.swift", "DisplayArms.swift"].map((name) => read(`apps/web/ios/App/App/${name}`));

describe("the display try", () => {
  it("is compiled into the label check's build alone", () => {
    for (const swift of files) {
      expect(swift.trimStart().startsWith("#if LABEL_CHECK\n")).toBe(true);
      expect(swift.trimEnd().endsWith("#endif")).toBe(true);
      expect(swift.match(/^#(if|endif)\b/gm)).toHaveLength(2);
    }
    const host = read("apps/web/ios/App/App/CapacitorView.swift");
    expect(host).toMatch(/#if LABEL_CHECK\n\s*bridge\?\.registerPluginInstance\(DisplayTry\(\)\)\n\s*#endif/);
    expect(host.match(/DisplayTry/g)).toHaveLength(1);
  });

  it("has ids of its own in the Xcode project: a shared one makes the project unreadable", () => {
    const project = read("apps/web/ios/App/App.xcodeproj/project.pbxproj");
    const defined = [...project.matchAll(/^\t\t([0-9A-F]{24}) \/\* .* \*\/ = \{/gm)].map((m) => m[1]);
    expect(defined.length).toBeGreaterThan(20);
    expect(defined.filter((id, i) => defined.indexOf(id) !== i)).toEqual([]);
  });

  it("sends nothing, never logs, and writes one thing: a counted photo with its note, into the app's own folder", () => {
    for (const swift of files) {
      expect(swift).not.toMatch(/\bprint\(|NSLog|os_log|Logger\(|URLSession|http/);
      expect(swift).not.toMatch(
        /UIImageWriteToSavedPhotosAlbum|PHPhotoLibrary|UserDefaults|documentDirectory/,
      );
      expect(swift).not.toMatch(/localizedDescription|"\\\(error\)"/);
    }
    const [plugin, arms] = files;
    expect(arms).not.toMatch(/\.write\(|FileManager/);
    // The photo as read, the whole photo and their note: three writes, all into the one folder.
    expect(plugin.match(/\.write\(\s*to: folder\./g)).toHaveLength(3);
    expect(plugin.match(/\.write\(/g)).toHaveLength(3);
    expect(plugin).toContain("for: .applicationSupportDirectory");
    expect(plugin).toContain("isExcludedFromBackup = true");
    expect(plugin).toContain('static let photos = "display-try/photos"');
  });

  it("prints counts, and marks a way that meets the bar on a real device only", () => {
    const tally = { allRight: 5, someMissing: 1, wrongNumber: 0, nothing: 0, failed: 0 };
    expect(passes(tally, 6, true)).toBe(true);
    expect(passes(tally, 6, false)).toBe(false);
    expect(passes({ ...tally, allRight: 4, wrongNumber: 1 }, 6, true)).toBe(false);
    expect(passes({ ...tally, allRight: 5, someMissing: 0 }, 5, true)).toBe(false);
    const text = report({
      build: "abc",
      snaps: { "cuff real": 6 },
      tallies: { "cuff real": { still: tally } },
      failed: { photo: 1 },
    });
    expect(text).toContain("cuff real: 6 snaps");
    expect(text).toContain(
      "still: all right 5, some missing 1, a wrong number 0, nothing 0, failed 0 · passes",
    );
    expect(text).toContain("no photo: photo 1");
  });
});
