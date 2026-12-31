import type { PaperAnswers, PaperAsks, PaperSummaryPlugin } from "./paperSummaryRun";

import { expect, it } from "vitest";
import { PAPER_PART_FLOOR } from "./paperSummaryNames";
import { paperAsks, papersLine, partsOf, summarize, summarizePapers } from "./paperSummaryRun";

const ASKS: PaperAsks = {
  mark: "try-1",
  asks: [
    { name: "summary", instruction: "Summarize.", join: "Make one." },
    { name: "events", instruction: "List." },
  ],
};
/** A made-up paper of `chars` characters, in short paragraphs. */
const paper = (chars: number) =>
  "A made-up line of a made-up paper.\n\n".repeat(Math.ceil(chars / 36)).slice(0, chars);

/** A phone holding `papers`, whose model answers by `model` and whose clock moves a second an ask. */
function phone(
  papers: Record<string, string>,
  model: (instruction: string, request: string) => string | null,
) {
  const kept: Record<string, PaperAnswers> = {};
  const asked: { instruction: string; request: string }[] = [];
  let clock = 0;
  const plugin: PaperSummaryPlugin = {
    papers: () =>
      Promise.resolve({
        papers: Object.keys(papers),
        kept: Object.fromEntries(Object.entries(kept).map(([id, said]) => [id, said.asks])),
        asks: ASKS,
        ready: "ready",
        phone: { model: "iPhone0,0", system: "26.0" },
      }),
    paper: ({ id }) => Promise.resolve(id in papers ? { text: papers[id]! } : { failed: "paper" }),
    ask: (options) => {
      asked.push(options);
      clock += 1;
      const text = model(options.instruction, options.request);
      return Promise.resolve(text === null ? { failed: "tooLong" } : { text });
    },
    keep: ({ id, said }) => {
      kept[id] = said;
      return Promise.resolve({ ok: true });
    },
  };
  return {
    plugin,
    kept,
    asked,
    hooks: { say: () => undefined, left: () => false, now: () => clock, build: "test" },
  };
}

it("cuts a long text between paragraphs and drops nothing", () => {
  const text = paper(5000);
  const parts = partsOf(text, 2000);
  expect(parts.join("")).toBe(text);
  expect(parts.length).toBe(3);
  for (const part of parts.slice(0, -1)) expect(part.endsWith("\n\n")).toBe(true);
  expect(partsOf("short", 2000)).toEqual(["short"]);
  // One line longer than a part is cut inside itself.
  expect(partsOf("x".repeat(4500), 2000).map((part) => part.length)).toEqual([2000, 2000, 500]);
});

it("takes the questions' file only as the Mac writes it", () => {
  expect(paperAsks(ASKS)).toEqual(ASKS);
  expect(paperAsks({ ...ASKS, partChars: 3000 })?.partChars).toBe(3000);
  expect(paperAsks({ ...ASKS, partChars: 10 })?.partChars).toBeUndefined();
  expect(paperAsks(undefined)).toBeNull();
  expect(paperAsks({ mark: "", asks: ASKS.asks })).toBeNull();
  expect(paperAsks({ mark: "a", asks: [] })).toBeNull();
  expect(paperAsks({ mark: "a", asks: [{ name: "Bad Name", instruction: "x" }] })).toBeNull();
  expect(paperAsks({ mark: "a", asks: [{ name: "ok", instruction: "" }] })).toBeNull();
});

it("asks a short paper whole, once a question", async () => {
  const { plugin, hooks, asked } = phone({}, (instruction) => `said of ${instruction}`);
  const said = await summarize({ ask: (options) => plugin.ask(options), now: hooks.now }, ASKS, paper(900));
  expect(said.parts).toBe(1);
  expect(asked.map((one) => one.instruction)).toEqual(["Summarize.", "List."]);
  expect(said.answers.summary).toEqual({
    text: "said of Summarize.",
    runs: [{ text: "said of Summarize.", seconds: 1 }],
    seconds: 1,
  });
});

it("reads a long paper in parts, says so, and makes one answer of them", async () => {
  const { plugin, hooks, asked } = phone({}, (instruction, request) =>
    instruction === "Make one." ? "one of all" : `p${/^Part (\d)/.exec(request)?.[1]}`,
  );
  const said = await summarize(
    { ask: (options) => plugin.ask(options), now: hooks.now },
    { ...ASKS, partChars: 2000 },
    paper(5000),
  );
  expect(said.parts).toBe(3);
  expect(asked[0]!.request.startsWith("Part 1 of 3 of the paper:\n\nA made-up")).toBe(true);
  // The question with a joining ask is joined by the model; the one without, set one under another.
  expect(said.answers.summary!.text).toBe("one of all");
  expect(said.answers.summary!.runs).toHaveLength(4);
  expect(asked[3]!.request).toBe("Part 1:\np1\n\nPart 2:\np2\n\nPart 3:\np3");
  expect(said.answers.events!.text).toBe("p1\np2\np3");
});

it("cuts smaller when the model says a text is too long, down to the floor and no further", async () => {
  const fits = phone({}, (_, request) => (request.length > 1800 ? null : "ok"));
  const said = await summarize(
    { ask: (options) => fits.plugin.ask(options), now: fits.hooks.now },
    ASKS,
    paper(5000),
  );
  expect(said.parts).toBeGreaterThan(1);
  expect(said.answers.summary!.text).toBe("ok");
  expect(said.answers.events!.text).not.toBeNull();

  const never = phone({}, () => null);
  const none = await summarize(
    { ask: (options) => never.plugin.ask(options), now: never.hooks.now },
    ASKS,
    paper(5000),
  );
  expect(none.parts).toBe(Math.ceil(5000 / PAPER_PART_FLOOR));
  expect(none.answers.summary!.text).toBeNull();
  expect(none.answers.summary!.runs.every((run) => "failed" in run && run.failed === "tooLong")).toBe(true);
  // At the floor a question too long is its own failure: the others are still asked.
  expect(Object.keys(none.answers)).toEqual(ASKS.asks.map((ask) => ask.name));
});

it("keeps every paper's answers whole, and asks none again under the same questions", async () => {
  const { plugin, hooks, kept, asked } = phone({ "v-01": paper(900), "v-02": paper(7000) }, () => "said");
  const done = await summarizePapers(plugin, "papers", hooks);
  expect(done).toMatchObject({ papers: 2, skipped: 0, read: 2, inParts: 1, failures: 0, unread: 0 });
  expect(kept["v-01"]).toMatchObject({ kind: "caretook-paper-summary", asks: "try-1", chars: 900, parts: 1 });
  expect(kept["v-02"]!.parts).toBe(2);
  expect(papersLine(done)).toContain(
    "2 of 2 papers summarized now, 1 read in parts (too long whole), 0 asks",
  );

  const before = asked.length;
  const again = await summarizePapers(plugin, "papers", hooks);
  expect(again).toMatchObject({ papers: 2, skipped: 2, read: 0 });
  expect(asked.length).toBe(before);
});

it("leaves a paper the model never answered for the next read, and says what is missing", async () => {
  const away = phone({ "v-01": paper(900) }, () => null);
  const done = await summarizePapers(away.plugin, "papers", away.hooks);
  expect(done).toMatchObject({ read: 0, unread: 1 });
  expect(away.kept).toEqual({});

  const empty = phone({}, () => "said");
  expect(papersLine(await summarizePapers(empty.plugin, "papers", empty.hooks))).toMatch(
    /^No papers on the phone/,
  );
});

it("says why the phone's model can't be asked before it asks anything, and what each answer was made with", async () => {
  const { plugin, hooks, kept, asked } = phone({ "v-01": paper(900) }, () => "said");
  const lines = new Set<string>();
  for (const ready of ["modelOff", "modelNotReady", "modelNotSupported", "oldSystem", "unavailable"]) {
    const away: PaperSummaryPlugin = {
      ...plugin,
      papers: async (options) => ({ ...(await plugin.papers(options)), ready }),
    };
    lines.add(papersLine(await summarizePapers(away, "papers", hooks)));
  }
  expect(asked).toEqual([]);
  // Each its own words, none the bare kind.
  expect(lines.size).toBe(5);
  for (const line of lines) expect(line).toMatch(/^Not started/);

  await summarizePapers(plugin, "papers", hooks);
  expect(kept["v-01"]).toMatchObject({ phone: { model: "iPhone0,0" }, build: "test", partChars: 6000 });
});
