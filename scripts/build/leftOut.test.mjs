import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isStoreBuild, leftOutWords, SAID, stillThere, withoutMarked } from "./leftOut.mjs";

// What the store apps leave out (B-5300): the marks in the sources, and the check of the finished files.

describe("the marks", () => {
  it("take the lines between them out, for what the first one names, and keep every other line in its place", () => {
    const code = [
      "a",
      "  // store-build: const ask = false;",
      "  const ask = useFlag();",
      "  // store-build end",
      "  {/* store-build: */}",
      "  {seen && <Seen />}",
      "  {/* store-build end */}",
      "b",
    ].join("\n");
    expect(withoutMarked(code, "x.ts").code.split("\n")).toEqual(["a", "const ask = false;", "", "", "", "", "", "b"]);
    expect(withoutMarked(code, "x.ts").out).toBe("  const ask = useFlag();\n  {seen && <Seen />}");
  });

  it("made for one phone's app leave the other's whole", () => {
    const code = "// store-build(ios): b\na\n// store-build end";
    expect(withoutMarked(code, "x.ts", "ios")).toEqual({ code: "b\n\n", out: "a" });
    expect(withoutMarked(code, "x.ts", "android")).toEqual({ code: "\na\n", out: "" });
  });

  it("made for one phone's app stop a build that doesn't say which phone it is for", () => {
    const code = "// store-build(ios): b\na\n// store-build end";
    for (const platform of [undefined, "web"]) {
      expect(() => withoutMarked(code, "x.ts", platform)).toThrow(/ios or android/);
      expect(() => leftOutWords(platform)).toThrow(/ios or android/);
    }
  });

  it.each([
    ["no end", "// store-build:\na"],
    ["no start", "a\n// store-build end"],
    ["one in another", "// store-build:\n// store-build:\n// store-build end"],
  ])("stop the build with %s", (_, code) => {
    expect(() => withoutMarked(code, "x.ts")).toThrow(/x\.ts/);
  });
});

it("is the store's build only for production on a phone: never the web's, staging's or the demo's", () => {
  expect(isStoreBuild({ BUILD_TARGET: "native", APP_ENV: "production" })).toBe(true);
  for (const env of [
    { APP_ENV: "production" },
    { BUILD_TARGET: "web", APP_ENV: "production" },
    { BUILD_TARGET: "native", APP_ENV: "staging" },
    { BUILD_TARGET: "native" },
    { APP_ENV: "demo" },
  ])
    expect(isStoreBuild(env)).toBe(false);
});

describe("the check of the finished files", () => {
  const words = leftOutWords("ios");
  const built = (text) => {
    const client = mkdtempSync(join(tmpdir(), "left-out-"));
    mkdirSync(join(client, "assets"));
    writeFileSync(join(client, "assets", "scan.js"), text);
    return client;
  };
  const BESIDE = `"Doesn't change these medications","No cambia estos medicamentos"`;

  it("knows the switches, the counts' events and words of each marked file", () => {
    expect(words).toEqual(expect.arrayContaining(["listAsk", "usageCounts", "page.opened"]));
    for (const file of SAID) {
      const marked = withoutMarked(readFileSync(new URL(`../../${file}`, import.meta.url), "utf8"), file, "ios").out;
      expect(words.filter((word) => word.includes(" ") && marked.includes(word)), file).not.toEqual([]);
    }
  });

  it("knows each sentence that says Google Calendar is coming, whole, whichever quotes it is in", () => {
    const soon = words.filter((word) => /Google Calendar.*(?:coming soon|próximamente)/.test(word));
    for (const language of [/coming soon/, /próximamente/]) expect(soon.some((word) => language.test(word))).toBe(true);
    expect(soon.filter((word) => word.includes('"Event for {{recipient}}"'))).toHaveLength(1);
    expect(words).not.toContain("Event for {{recipient}}");
  });

  it("knows Android's microphone switch and its description in the iPhone app alone", () => {
    const more = words.filter((word) => !leftOutWords("android").includes(word));
    expect(more).toEqual(["jotMicAndroid", expect.stringContaining("in the Android app")]);
  });

  it("names the file and what it holds, written with escapes too", () => {
    expect(stillThere(built(BESIDE), words)).toEqual([]);
    const madeUp = ["madeUpSwitch", "Una frase añadida"];
    expect(stillThere(built(`${BESIDE},"Una frase a\\u00f1adida",{madeUpSwitch:1}`), madeUp)).toEqual([
      "assets/scan.js: madeUpSwitch",
      "assets/scan.js: Una frase añadida",
    ]);
  });

  it("fails where it finds none of the app's words, so it can't pass by looking in the wrong place", () => {
    expect(() => stillThere(built("nothing"), words)).toThrow(/isn't reading/);
  });
});
