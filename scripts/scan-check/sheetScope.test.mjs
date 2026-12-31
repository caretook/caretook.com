// The filled sheets' reading is the label check's alone, and a photo of one goes nowhere but its guarded folder.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (path) => readFileSync(`${ROOT}${path}`, "utf8");
const [eye, scan] = ["SheetEye.swift", "SheetScan.swift"].map((name) => read(`apps/web/ios/App/App/${name}`));

describe("the filled sheets' reader", () => {
  it("is compiled into the label check's build alone, its plugin registered there once", () => {
    for (const swift of [eye, scan]) {
      expect(swift.trimStart().startsWith("#if LABEL_CHECK\n")).toBe(true);
      expect(swift.trimEnd().endsWith("#endif")).toBe(true);
      expect(swift.match(/^#(if|endif)\b/gm)).toHaveLength(2);
    }
    const host = read("apps/web/ios/App/App/CapacitorView.swift");
    expect(host).toMatch(/#if LABEL_CHECK\n\s*bridge\?\.registerPluginInstance\(SheetScan\(\)\)\n\s*#endif/);
    expect(host.match(/SheetScan/g)).toHaveLength(1);
  });

  it("sends nothing and never logs; the part the Mac shares writes nothing either", () => {
    for (const swift of [eye, scan]) {
      expect(swift).not.toMatch(/\bprint\(|NSLog|os_log|Logger\(|URLSession|http/);
      expect(swift).not.toMatch(
        /UIImageWriteToSavedPhotosAlbum|PHPhotoLibrary|UserDefaults|documentDirectory|cachesDirectory/,
      );
      expect(swift).not.toMatch(/localizedDescription|"\\\(error\)"/);
    }
    expect(eye).not.toMatch(/\.write\(|FileManager/);
  });

  it("writes only into the folder the phone confirms stays out of its backups", () => {
    const writes = scan.match(/\.write\(/g);
    expect(writes).toHaveLength(2);
    expect(scan.match(/\.write\(\s*to: folder\./g)).toHaveLength(writes.length);
    // Every folder there is comes from the guard.
    expect(scan.match(/\bfolder = /g)).toEqual(
      scan.match(/\bfolder = (?=DisplayTry\.guarded\(name\) else)/g),
    );
  });

  it("is imported by nothing of the app outside the label check's route", () => {
    const route = "apps/web/app/routes/dev/scan-check/";
    const users = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "apps/web/app", "packages"], {
      cwd: ROOT,
      encoding: "utf8",
    })
      .split("\n")
      .filter((path) => /\.tsx?$/.test(path))
      .filter((path) =>
        /["'][^"']*\/(scan-check\/sheet\/|sheet\/sheet(Map|Reader|Note|Names|Phone|Try)\b)/.test(read(path)),
      );
    expect(users.filter((path) => !path.startsWith(route))).toEqual([]);
  });
});
