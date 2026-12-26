import type { DisplaySetsPlugin, SetAnswers, SetAsker, SheetAnswers, TextAnswers } from "./displaySetRun";

import { describe, expect, it } from "vitest";
import {
  doneLine,
  makeFolders,
  readSet,
  readSheetSet,
  readTextSet,
  SHEET_STRIPS,
  sheetQuestion,
  unmadeLine,
} from "./displaySetRun";

// Every answer here is made up, and a made-up string stands for a picture.
const A = "0f8fad5b-d9cb-469f-a165-70867728950e";
const B = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

function phone(waiting: string[], pictures = waiting.length, missing: string[] = []) {
  const kept = new Map<string, SetAnswers | TextAnswers | SheetAnswers>();
  const asked: unknown[] = [];
  const awake: boolean[] = [];
  const plugin: DisplaySetsPlugin = {
    pictures: (options) => Promise.resolve((asked.push(options.answers), { pictures, waiting })),
    picture: ({ id }) =>
      Promise.resolve(missing.includes(id) ? { failed: "photo" } : { data: `picture ${id}`, device: "cuff" }),
    keep: ({ id, said, answers }) =>
      Promise.resolve((asked.push(answers), { ok: true as const, set: kept.set(id, said) })),
    awake: ({ on }) => Promise.resolve(void awake.push(on)),
  };
  return { plugin, kept, awake, asked };
}

/** A reader whose asks take a second each; `silent` names pictures it says nothing of. */
function reader(silent: string[] = []) {
  const log: string[] = [];
  let clock = 0;
  let held = "";
  const asker: SetAsker = {
    hold: (base64) => Promise.resolve(((held = base64), log.push(`hold ${base64}`), true)),
    ask: (what) => {
      clock += 1;
      log.push(what);
      if (silent.some((id) => held.endsWith(id))) return Promise.resolve(null);
      return Promise.resolve(what === "kind" ? "cuff" : "120\n80\n72");
    },
    drop: () => Promise.resolve(void log.push("drop")),
    now: () => clock,
  };
  return { asker, log };
}
const hooks = { say: () => undefined, left: () => false };

describe("reading a set with the app's own reader", () => {
  it("asks each waiting picture the kind twice and the list three times, and keeps the answers with their time", async () => {
    const { plugin, kept, awake } = phone([A, B], 3);
    const { asker, log } = reader();
    const done = await readSet(plugin, asker, "display-try/picture-sets/unseen", hooks);
    expect(done).toEqual({
      pictures: 3,
      skipped: 1,
      read: 2,
      failures: 0,
      unread: 0,
      unwritten: 0,
      seconds: 10,
      stopped: false,
    });
    expect(log.slice(0, 7)).toEqual([`hold picture ${A}`, "kind", "kind", "list", "list", "list", "drop"]);
    expect(kept.get(A)).toEqual({
      kind: "caretook-display-model",
      asks: "display-photo-2",
      device: "cuff",
      kindRuns: [
        { text: "cuff", seconds: 1 },
        { text: "cuff", seconds: 1 },
      ],
      listRuns: Array.from({ length: 3 }, () => ({ text: "120\n80\n72", seconds: 1 })),
    });
    // The screen is kept on for the read, and let sleep after.
    expect(awake).toEqual([true, false]);
  });

  it("asks the same picture with more told, twice each, the list told the note's device", async () => {
    const { plugin, kept } = phone([A]);
    const { asker } = reader();
    const hints: string[] = [];
    await readSet(
      plugin,
      {
        ...asker,
        hint: (what, device) => Promise.resolve((hints.push(`${what} ${device}`), `hinted ${what}`)),
      },
      "display-try/picture-sets/unseen",
      hooks,
    );
    expect(hints).toEqual(["kind cuff", "kind cuff", "list cuff", "list cuff"]);
    expect(kept.get(A)).toMatchObject({
      listRuns: { length: 3 },
      kindHintRuns: [{ text: "hinted kind" }, { text: "hinted kind" }],
      listHintRuns: [{ text: "hinted list" }, { text: "hinted list" }],
    });
  });

  it("keeps nothing for a picture no ask answered or that couldn't be opened: it waits for the next read", async () => {
    const { plugin, kept } = phone([A, B], 2, [B]);
    const { asker, log } = reader([A]);
    const done = await readSet(plugin, asker, "display-try/photos", hooks);
    expect(done).toMatchObject({ read: 0, unread: 2 });
    expect(kept.size).toBe(0);
    // The picture is let go all the same.
    expect(log.at(-1)).toBe("drop");
    if (!("failed" in done)) expect(doneLine(done)).toContain("2 still wait");
  });

  it("stops after the picture in hand when the page is left, and says a folder that isn't guarded", async () => {
    const { plugin, kept, awake } = phone([A, B]);
    let asked = 0;
    const done = await readSet(plugin, reader().asker, "display-try/photos", {
      say: () => undefined,
      left: () => (asked += 1) > 1,
    });
    expect(done).toMatchObject({ read: 1, stopped: true });
    expect([...kept.keys()]).toEqual([A]);
    expect(awake.at(-1)).toBe(false);
    const unguarded = { ...plugin, pictures: () => Promise.resolve({ failed: "backup" }) };
    expect(await readSet(unguarded, reader().asker, "display-try/photos", hooks)).toEqual({
      failed: "backup",
    });
  });
});

describe("the kind's third ask", () => {
  it("is made, as the app makes it, when the first two answers differ", async () => {
    const { plugin, kept } = phone([A]);
    let asks = 0;
    const asker: SetAsker = {
      hold: () => Promise.resolve(true),
      ask: (what) => Promise.resolve(what === "list" ? "120\n80\n72" : ["cuff", "oximeter", "cuff"][asks++]!),
      drop: () => Promise.resolve(),
      now: () => 0,
    };
    await readSet(plugin, asker, "folder", hooks);
    const said = kept.get(A) as SetAnswers;
    expect(said.kindRuns.map((one) => ("text" in one ? one.text : null))).toEqual([
      "cuff",
      "oximeter",
      "cuff",
    ]);
    expect(said.listRuns).toHaveLength(3);
  });
});

describe("reading a set of made-up pages with the still reader", () => {
  it("keeps each page's whole answer with its seconds, a failed read too, under the text mark", async () => {
    const { plugin, kept, awake, asked } = phone(["page-one", "page-two", "page-three"], 4);
    let clock = 0;
    const read = (data: string) => {
      clock += 2;
      if (data.endsWith("page-three")) return Promise.reject(new Error("gone"));
      if (data.endsWith("page-two")) return Promise.resolve({ failed: "unreadable" });
      return Promise.resolve({ lines: [{ text: "Made-up line", tilt: 0.1, confidence: 0.9 }], barcodes: [] });
    };
    const done = await readTextSet(plugin, { read, now: () => clock }, "folder", hooks);
    expect(done).toEqual({
      pictures: 4,
      skipped: 1,
      read: 2,
      failures: 1,
      unread: 1,
      unwritten: 0,
      seconds: 4,
      stopped: false,
    });
    expect(kept.get("page-one")).toEqual({
      kind: "caretook-still-text",
      asks: "read-picture-1",
      seconds: 2,
      read: { lines: [{ text: "Made-up line", tilt: 0.1, confidence: 0.9 }], barcodes: [] },
    });
    expect(kept.get("page-two")).toMatchObject({ read: { failed: "unreadable" } });
    expect(kept.has("page-three")).toBe(false);
    expect(asked).toEqual(["text", "text", "text"]);
    expect(awake).toEqual([true, false]);
    await readTextSet(plugin, { read, now: () => clock }, "folder", hooks, "full.text");
    expect(asked.slice(3)).toEqual(["full.text", "full.text", "full.text"]);
    // The reader of documents goes the same way, its answers under a name of their own.
    await readTextSet(plugin, { read, now: () => clock }, "folder", hooks, "doc");
    expect(asked.slice(6)).toEqual(["doc", "doc", "doc"]);
  });
});

describe("making the sets' folders", () => {
  it("counts a folder the phone couldn't guard and one whose call threw", async () => {
    const { plugin } = phone([]);
    expect(await makeFolders(plugin, ["one", "two"])).toBe(0);
    const answers = [
      () => Promise.resolve({ failed: "backup" }),
      () => Promise.reject(new Error("no plugin")),
      () => Promise.resolve({ pictures: 0, waiting: [] }),
    ];
    const shaky: DisplaySetsPlugin = { ...plugin, pictures: () => answers.shift()!() };
    expect(await makeFolders(shaky, ["one", "two", "three"])).toBe(2);
    // The first screen's one line says how many, so a person knows a send would go nowhere.
    expect(unmadeLine(2).startsWith("2 ")).toBe(true);
    expect(unmadeLine(2)).not.toBe(unmadeLine(1));
  });
});

describe("reading the sheets with the phone's model", () => {
  const hooks = { say: () => undefined, left: () => false };
  const note = { sheet: "timeline", columns: ["Time", "Meals"] };

  it("asks a table's question from its columns, or the note's own", () => {
    expect(sheetQuestion(note)).toContain("left to right, are: Time, Meals.");
    expect(sheetQuestion({ ...note, ask: " Which boxes are ticked? " })).toBe("Which boxes are ticked?");
    expect(sheetQuestion({ sheet: "todos" })).toBeNull();
    expect(sheetQuestion(undefined)).toBeNull();
  });

  it("asks the whole sheet three times and each strip three times, and keeps every answer", async () => {
    const { plugin, kept, asked } = phone(["sheet-one", "sheet-two"]);
    const notes: Record<string, Record<string, unknown>> = { "sheet-one": note, "sheet-two": {} };
    const sheets: DisplaySetsPlugin = {
      ...plugin,
      picture: ({ id }) => Promise.resolve({ data: `picture ${id}`, device: "", note: notes[id] }),
    };
    let clock = 0;
    const calls: { top?: number; bottom?: number; question: string }[] = [];
    const done = await readSheetSet(
      sheets,
      {
        ask: ({ picture, question, top, bottom }) => {
          clock += 2;
          calls.push({ top, bottom, question });
          // The second ask of the whole sheet fails; made-up words stand for an answer.
          return Promise.resolve(
            calls.length === 2
              ? { failed: "timeout" }
              : { text: `made-up row of ${picture}`, width: 30, height: top === undefined ? 40 : 16 },
          );
        },
        now: () => clock,
      },
      "folder",
      hooks,
    );
    // The sheet whose note names neither columns nor a question waits.
    expect(done).toMatchObject({ pictures: 2, read: 1, unread: 1, failures: 1, seconds: 24 });
    expect(calls).toHaveLength(3 + 3 * SHEET_STRIPS.length);
    expect(calls.slice(3).map(({ top, bottom }) => [top, bottom])).toEqual(
      SHEET_STRIPS.flatMap((strip) => [strip, strip, strip]),
    );
    const said = kept.get("sheet-one") as SheetAnswers;
    expect(said).toMatchObject({
      kind: "caretook-sheet-model",
      asks: "sheet-1",
      sheet: "timeline",
      columns: ["Time", "Meals"],
      size: { width: 30, height: 40 },
    });
    expect(said.runs).toEqual([
      { text: "made-up row of picture sheet-one", seconds: 2 },
      { failed: "timeout", seconds: 2 },
      { text: "made-up row of picture sheet-one", seconds: 2 },
    ]);
    expect(said.strips).toHaveLength(SHEET_STRIPS.length);
    expect(said.strips[1]?.question).toContain("strip 2 of 3");
    expect(said.strips.every((strip) => strip.runs.length === 3)).toBe(true);
    expect(asked).toEqual(["sheet", "sheet"]);
  });

  it("asks a cut the Mac made whole, by its note's own question, and never in strips", async () => {
    const { plugin, kept } = phone(["cut-one"]);
    const questions: (string | undefined)[] = [];
    const done = await readSheetSet(
      {
        ...plugin,
        picture: () =>
          Promise.resolve({
            data: "picture",
            device: "",
            note: { sheet: "cut", whole: true, ask: "What is here?" },
          }),
      },
      {
        ask: ({ question, top }) => {
          questions.push(top === undefined ? question : undefined);
          return Promise.resolve({ text: "made-up word", width: 9, height: 3 });
        },
        now: () => 0,
      },
      "folder",
      hooks,
    );
    expect(done).toMatchObject({ pictures: 1, read: 1, failures: 0 });
    expect(questions).toEqual(["What is here?", "What is here?", "What is here?"]);
    expect((kept.get("cut-one") as SheetAnswers).strips).toEqual([]);
  });

  it("keeps nothing and asks no strip when the model is away", async () => {
    const { plugin, kept } = phone(["sheet-one"]);
    let asks = 0;
    const done = await readSheetSet(
      { ...plugin, picture: () => Promise.resolve({ data: "picture", device: "", note }) },
      { ask: () => Promise.resolve(((asks += 1), { failed: "unavailable" })), now: () => 0 },
      "folder",
      hooks,
    );
    expect(done).toMatchObject({ read: 0, unread: 1 });
    expect(asks).toBe(3);
    expect(kept.size).toBe(0);
  });
});
