import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PAPER_FOLDER } from "../../apps/web/app/routes/dev/scan-check/paperSummaryNames.ts";
import { labelCheckStep } from "../build/native.mjs";
import { PAPER_ASKS, asksOf, asksToSend, paperLine, sendArgs, sendPapers } from "./paperSummaries.mjs";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const swift = read("apps/web/ios/App/App/PaperSummary.swift");

describe("the phone's own model's summaries of made-up papers", () => {
  it("is compiled into the label check's build alone", () => {
    expect(swift.trimStart().startsWith("#if LABEL_CHECK\n")).toBe(true);
    expect(swift.trimEnd().endsWith("#endif")).toBe(true);
    expect(swift.match(/^#(if|endif)\b/gm)).toHaveLength(2);
    const host = read("apps/web/ios/App/App/CapacitorView.swift");
    expect(host).toMatch(
      /#if LABEL_CHECK\n\s*bridge\?\.registerPluginInstance\(PaperSummary\(\)\)\n\s*#endif/,
    );
    expect(host.match(/PaperSummary/g)).toHaveLength(1);
    expect(labelCheckStep("ios", "/web/")[1]).toContain("APP_SWIFT_CONDITIONS=LABEL_CHECK NO_AGE_QUESTION");
    expect(read("apps/web/ios/App/App.xcodeproj/project.pbxproj").match(/PaperSummary\.swift/g)).toHaveLength(
      6,
    );
  });

  it("asks the model on the phone and no other, and never logs", () => {
    expect(swift.match(/LanguageModelSession\(model: [^,)]+/g)).toEqual([
      "LanguageModelSession(model: SystemLanguageModel.default",
    ]);
    expect(swift).not.toMatch(/\bprint\(|NSLog|os_log|Logger\(|URLSession|http/);
    // A failure says its kind, never the error's own words.
    expect(swift).not.toMatch(/localizedDescription|"\\\(error\)"/);
    // Papers and answers only in the folder the phone confirmed is out of its backups.
    expect(swift.match(/DisplayTry\.guarded\(name\)/g)).toHaveLength(3);
  });

  it("is imported by the label check's route alone", () => {
    const out = [];
    const walk = (dir) => {
      for (const entry of readdirSync(new URL(dir, root), { withFileTypes: true })) {
        const path = `${dir}${entry.name}`;
        if (entry.isDirectory()) walk(`${path}/`);
        else if (/\.(ts|tsx)$/.test(entry.name) && !path.includes("routes/dev/scan-check/"))
          if (/\/paperSummary(Names|Run|Read)"/.test(read(path))) out.push(path);
      }
    };
    walk("apps/web/app/");
    expect(out).toEqual([]);
  });

  it("sends questions the phone's page takes", () => {
    expect(PAPER_ASKS.mark).toMatch(/^[a-z0-9-]+$/);
    expect(PAPER_ASKS.asks.map((ask) => ask.name)).toEqual([
      "summary",
      "medications",
      "conditions",
      "events",
    ]);
    for (const ask of PAPER_ASKS.asks) {
      expect(ask.name).toMatch(/^[a-z-]{1,32}$/);
      expect(ask.instruction.length).toBeGreaterThan(100);
      expect(ask.join.length).toBeGreaterThan(50);
      // No date is ever to be made up, where a date can be answered.
      if (ask.name !== "medications" && ask.name !== "conditions")
        expect(ask.instruction).toContain("Never make up a date");
    }
  });

  it("sends the whole set three times over, in turn, under names the phone's page takes", () => {
    const names = asksToSend().asks.map((ask) => ask.name);
    expect(names.slice(0, 5)).toEqual([
      "summary-a",
      "medications-a",
      "conditions-a",
      "events-a",
      "summary-b",
    ]);
    expect(names).toHaveLength(12);
    expect(new Set(names).size).toBe(12);
    for (const name of names) expect(name).toMatch(/^[a-z-]{1,32}$/);
  });

  describe("with a file of questions", () => {
    let folder;
    beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), "paper-asks-"))));
    afterEach(() => rmSync(folder, { recursive: true, force: true }));
    const OWN = { mark: "paper-9", asks: [{ name: "summary", instruction: "Say it shorter." }] };
    const written = (what) => {
      const file = join(folder, "own.json");
      writeFileSync(file, what);
      return file;
    };

    it("takes only what the phone's page would", () => {
      expect(asksOf(written(JSON.stringify(OWN)))).toEqual(OWN);
      expect(() => asksOf(written(JSON.stringify({ ...OWN, mark: "" })))).toThrow(/wouldn't take/);
      expect(() => asksOf(written(JSON.stringify({ ...OWN, asks: [...OWN.asks, ...OWN.asks] })))).toThrow(
        /one name/,
      );
      expect(() => asksOf(written(JSON.stringify({ ...OWN, partChars: 10 })))).toThrow(/partChars/);
      expect(() => asksOf(written("{"))).toThrow(/can't be read/);
      expect(() => asksOf(join(folder, "none.json"))).toThrow(/can't be read/);
    });

    it("is told from the ids wherever it stands", () => {
      const all = { from: "papers", ids: ["v-01"], asks: "own.json" };
      expect(sendArgs(["papers", "--asks", "own.json", "v-01"])).toEqual(all);
      expect(sendArgs(["papers", "v-01", "--asks", "own.json"])).toEqual(all);
      expect(sendArgs(["papers", "v-01"])).toEqual({ ...all, asks: undefined });
      expect(sendArgs(["papers", "--asks"])).toBeNull();
      expect(sendArgs(["--asks", "own.json"])).toBeNull();
    });

    it("sends the papers first and those questions last, as they stand", () => {
      for (const id of ["v-01", "v-02"]) writeFileSync(join(folder, `${id}.txt`), "A made-up paper.");
      const copied = [];
      const isFolder = (name) => ({
        name,
        resources: { isDirectory: true },
        metadata: {
          ownerUid: 501,
          extendedAttributes: { "com.apple.metadata:com_apple_backup_excludeItem": "" },
        },
      });
      // A phone that lists what was copied to it.
      const run = (_, args) => {
        const after = (flag) => args[args.indexOf(flag) + 1];
        if (args.includes("copy"))
          copied.push({
            name: after("--destination").split("/").at(-1),
            text: readFileSync(after("--source"), "utf8"),
          });
        else {
          const files = after("--subdirectory").endsWith(PAPER_FOLDER)
            ? copied.map(({ name }) => ({ name }))
            : ["paper-sets", "papers"].map(isFolder);
          writeFileSync(after("--json-output"), JSON.stringify({ result: { files } }));
        }
        return { status: 0 };
      };
      const temp = mkdtempSync(join(folder, "temp-"));
      expect(sendPapers(run, { id: "phone" }, folder, [], temp, OWN)).toMatchObject({ sent: 2, asks: true });
      expect(copied.map(({ name }) => name)).toEqual(["v-01.txt", "v-02.txt", "asks.json"]);
      expect(JSON.parse(copied.at(-1).text)).toEqual(OWN);
    });
  });

  it("reports counts, seconds and a refusal's kind, never a word the model said", () => {
    const line = paperLine("v-00", {
      kind: "caretook-paper-summary",
      asks: "paper-1",
      chars: 7000,
      parts: 2,
      answers: {
        summary: {
          text: "MADE-UP WORDS",
          seconds: 12.34,
          runs: [
            { text: "a", seconds: 6 },
            { text: "b", seconds: 6.34 },
          ],
        },
        events: { text: null, seconds: 3, runs: [{ failed: "guardrail", seconds: 3 }] },
      },
    });
    expect(line).toBe(
      "v-00 [paper-1]: 7000 chars, read in 2 parts (too long whole); summary 13 chars in 12.3 s; " +
        "events no answer in 3 s (guardrail)",
    );
    expect(paperLine("v-00", { kind: "other" })).toBe("v-00: not a file of answers");
  });
});
