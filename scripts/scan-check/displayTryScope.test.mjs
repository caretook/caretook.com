import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ANSWER_FILES } from "../../apps/web/app/routes/dev/scan-check/displaySetNames.ts";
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

  it("reads a set of pictures with the app's own reader in the label check alone, writing only its answers", () => {
    const sets = read("apps/web/ios/App/App/DisplaySets.swift");
    // The answer files' names are written once for the page and the Mac; the phone's own list is held to them.
    const named = sets.match(/return \[([^\]]*)\]\.contains\(named\)/)?.[1];
    expect(named?.split(",").map((one) => one.trim().replace(/"/g, ""))).toEqual([...ANSWER_FILES]);
    expect(sets.trimStart().startsWith("#if LABEL_CHECK\n")).toBe(true);
    expect(sets.trimEnd().endsWith("#endif")).toBe(true);
    expect(sets.match(/^#(if|endif)\b/gm)).toHaveLength(2);
    const host = read("apps/web/ios/App/App/CapacitorView.swift");
    expect(host).toMatch(
      /#if LABEL_CHECK\n\s*bridge\?\.registerPluginInstance\(DisplaySets\(\)\)\n\s*#endif/,
    );
    expect(host.match(/DisplaySets/g)).toHaveLength(1);
    expect(sets).not.toMatch(/\bprint\(|NSLog|os_log|Logger\(|URLSession|http/);
    expect(sets).not.toMatch(/UIImageWriteToSavedPhotosAlbum|PHPhotoLibrary|UserDefaults|documentDirectory/);
    expect(sets).not.toMatch(/localizedDescription|"\\\(error\)"/);
    // One write, into a folder the phone has confirmed stays out of its backups; no method works without it.
    // Two writes, both into the guarded folder: a picture's answers, and a photo the camera guide took.
    expect(sets.match(/\.write\(/g)).toHaveLength(2);
    expect(sets.match(/\.write\(\s*to: folder\./g)).toHaveLength(2);
    expect(sets.match(/guard let folder = DisplayTry\.guarded\(name\) else/g)).toHaveLength(4);
    // The screen that asks is the label check's own: no screen of the app imports it.
    const screen = read("apps/web/app/routes/dev/scan-check/displayTryScreen.tsx");
    expect(screen).toMatch(/from "\.\/displaySetRead"/);
  });

  it("keeps a photo with no words in a test build alone, in one file of the caches", () => {
    const log = read("apps/web/ios/App/App/CameraLog.swift");
    const keep = log.slice(log.indexOf("static func read(words"), log.indexOf("private static let queue"));
    expect(keep).toMatch(/^static func read\(words: Bool\) \{\n\s*#if DEBUG\n[\s\S]*#endif\n\s*\}/);
    expect(keep.match(/\.write\(/g)).toHaveLength(1);
    expect(keep).toMatch(/\.cachesDirectory[\s\S]*completeFileProtection/);
    expect(log).not.toMatch(
      /URLSession|http|PHPhotoLibrary|UIImageWriteToSavedPhotosAlbum|documentDirectory/,
    );
  });

  it("asks the phone's model about a sheet in the label check alone, writing and sending nothing", () => {
    const sheet = read("apps/web/ios/App/App/SheetRead.swift");
    expect(sheet.trimStart().startsWith("#if LABEL_CHECK\n")).toBe(true);
    expect(sheet.trimEnd().endsWith("#endif")).toBe(true);
    const host = read("apps/web/ios/App/App/CapacitorView.swift");
    expect(host).toMatch(/#if LABEL_CHECK\n\s*bridge\?\.registerPluginInstance\(SheetRead\(\)\)\n\s*#endif/);
    expect(host.match(/SheetRead/g)).toHaveLength(1);
    expect(sheet).not.toMatch(/\bprint\(|NSLog|os_log|Logger\(|URLSession|http|PrivateCloudCompute/);
    expect(sheet).not.toMatch(
      /\.write\(|FileManager|UserDefaults|PHPhotoLibrary|UIImageWriteToSavedPhotosAlbum/,
    );
    expect(sheet).not.toMatch(/localizedDescription|"\\\(error\)"/);
    // The model's kit only where the build has it.
    const open = sheet.replace(/#if IMAGE_MODEL[\s\S]*?#e(lse|ndif)/g, "");
    expect(open).not.toMatch(/FoundationModels|SheetEyes\./);
  });

  it("reads a page as a document in the label check alone, writing and sending nothing", () => {
    const reader = read("apps/web/ios/App/App/DocumentRead.swift");
    expect(reader.trimStart().startsWith("#if LABEL_CHECK\n")).toBe(true);
    expect(reader.trimEnd().endsWith("#endif")).toBe(true);
    const host = read("apps/web/ios/App/App/CapacitorView.swift");
    expect(host).toMatch(
      /#if LABEL_CHECK\n\s*bridge\?\.registerPluginInstance\(DocumentRead\(\)\)\n\s*#endif/,
    );
    expect(host.match(/DocumentRead/g)).toHaveLength(1);
    expect(reader).not.toMatch(/\bprint\(|NSLog|os_log|Logger\(|URLSession|http|PrivateCloudCompute/);
    expect(reader).not.toMatch(
      /\.write\(|FileManager|UserDefaults|PHPhotoLibrary|UIImageWriteToSavedPhotosAlbum/,
    );
    expect(reader).not.toMatch(/localizedDescription|"\\\(error\)"/);
    // Every use of the reader is behind the system that has it.
    expect(reader.match(/#?available\(iOS 26, \*\)/g)).toHaveLength(3);
  });

  it("takes a still from the live view in the label check alone, kept in a guarded folder", () => {
    const live = read("apps/web/ios/App/App/LivePhoto.swift");
    expect(live.trimStart().startsWith("#if LABEL_CHECK\n")).toBe(true);
    expect(live.trimEnd().endsWith("#endif")).toBe(true);
    expect(live.match(/^#(if|endif)\b/gm)).toHaveLength(2);
    const host = read("apps/web/ios/App/App/CapacitorView.swift");
    expect(host).toMatch(/#if LABEL_CHECK\n\s*bridge\?\.registerPluginInstance\(LivePhoto\(\)\)\n\s*#endif/);
    expect(live).not.toMatch(/\bprint\(|NSLog|os_log|Logger\(|URLSession|http/);
    expect(live).not.toMatch(/UIImageWriteToSavedPhotosAlbum|PHPhotoLibrary|UserDefaults|documentDirectory/);
    expect(live.match(/\.write\(/g)).toHaveLength(1);
    expect(live).toContain("guard let folder = DisplayTry.guarded(name) else");
    // The shipped plugin hands its still to the page alone: it keeps none, in a file or in the phone's photos.
    const capture = read("apps/web/ios/App/App/TextCapture.swift");
    // Nor does it ever ask Apple's scanner for a photo, which can hang and keep the camera (B-4491): the one
    // `capturePhoto` is our own session's.
    expect(capture.match(/(?<!`)capturePhoto\(/g)).toHaveLength(1);
    expect(capture).toContain("self.output.capturePhoto(with:");
    expect(capture).not.toMatch(
      /\.write\(|FileManager|UserDefaults|PHPhotoLibrary|UIImageWriteToSavedPhotosAlbum|URLSession/,
    );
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
    // Every write goes into the one folder the phone has confirmed stays out of its backups, read back.
    expect(plugin.match(/\.write\(/g)).toHaveLength(plugin.match(/\.write\(\s*to: folder\./g).length);
    expect(plugin).toContain("guard let folder = Self.guarded(name) else");
    expect(plugin).toContain("resourceValues(forKeys: [.isExcludedFromBackupKey])");
    expect(plugin).toContain("for: .applicationSupportDirectory");
  });

  it("prints counts, and marks a way that meets the bar on a real device only", () => {
    const tally = { allRight: 5, someMissing: 1, wrongNumber: 0, nothing: 0, failed: 0 };
    expect(passes(tally, 6, true)).toBe(true);
    expect(passes(tally, 6, false)).toBe(false);
    expect(passes({ ...tally, allRight: 4, wrongNumber: 1 }, 6, true)).toBe(false);
    expect(passes({ ...tally, allRight: 5, someMissing: 0 }, 5, true)).toBe(false);
    // Whether the phone confirmed the photos stay out of its backups is said, a no in capitals.
    const counted = { build: "abc", snaps: { "cuff real": 6 }, tallies: { "cuff real": { still: tally } } };
    expect(report({ ...counted, photosOutOfBackups: false })).toMatch(/backups, as the phone says: NO$/m);
    expect(report({ ...counted, photosOutOfBackups: true })).toMatch(/backups, as the phone says: yes$/m);
    expect(report(counted)).not.toMatch(/backups/);
  });
});
