import type { PaperAnswers, PaperSummaryPlugin } from "./paperSummaryRun";
import type { PaperAsks } from "./paperSummaryNames";

import { expect, it } from "vitest";
import { PAPER_PART_FLOOR, paperAsks } from "./paperSummaryNames";
import { keepReading, papersLine, partsOf, summarize, summarizePapers } from "./paperSummaryRun";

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
  /** The kind of failure an ask with no answer has. */
  refusal = { kind: "tooLong" },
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
      return Promise.resolve(text === null ? { failed: refusal.kind } : { text });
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

/** Keeps reading `plugin`, `steps` each done in one of its waits, and stops in the wait after the last. */
async function kept(
  plugin: PaperSummaryPlugin,
  hooks: ReturnType<typeof phone>["hooks"] & { tries?: Map<string, number> },
  steps: (() => void)[],
) {
  const said: string[] = [];
  let waits = 0;
  let off = false;
  const own = { ...hooks, left: () => off };
  const end = await keepReading(() => summarizePapers(plugin, "papers", own), {
    say: (line) => said.push(line),
    left: () => off,
    wait: () => {
      const step = steps[waits++];
      if (step) step();
      else off = true;
      return Promise.resolve();
    },
  });
  return { said, waits, end };
}

it("reads again what it read between the papers' and the questions' arrival", async () => {
  const papers: Record<string, string> = { "v-01": paper(900) };
  const { plugin, hooks, kept: answers, asked } = phone(papers, () => "said");
  let asks = ASKS;
  const mac: PaperSummaryPlugin = {
    ...plugin,
    papers: async (options) => ({ ...(await plugin.papers(options)), asks }),
  };
  const { said, end } = await kept(mac, hooks, [
    // The Mac's new paper is there, its questions not yet.
    () => void (papers["v-02"] = paper(900)),
    () => void (asks = { ...ASKS, mark: "try-2" }),
    () => undefined,
  ]);
  expect(Object.values(answers).map((one) => one.asks)).toEqual(["try-2", "try-2"]);
  // One paper, then the new one, then both again; the look that found nothing asked nothing.
  expect(asked).toHaveLength(4 * ASKS.asks.length);
  expect(said[1]).toContain("try-1");
  expect(said[2]).toContain("try-2");
  // And left the last read's counts to be seen.
  expect(said[3]).toBe(said[2]);
  expect(end).toContain("2 of 2 papers");
});

it("waits after a read that failed or left papers unread, as after any other", async () => {
  let says: string | null = null;
  const away = phone({ "v-01": paper(900) }, () => says);
  const { waits } = await kept(away.plugin, away.hooks, [() => void (says = "said")]);
  expect(waits).toBe(2);
  expect(away.kept["v-01"]?.asks).toBe("try-1");

  const lost: PaperSummaryPlugin = { ...away.plugin, papers: () => Promise.resolve({ failed: "backup" }) };
  expect(await kept(lost, away.hooks, [])).toMatchObject({ waits: 1 });
  const empty = phone({}, () => "said");
  expect(await kept(empty.plugin, empty.hooks, [])).toMatchObject({ waits: 1 });
});

it("stops by itself, with the reason, when the phone's model can't be asked", async () => {
  const { plugin, hooks } = phone({ "v-01": paper(900) }, () => "said");
  const off: PaperSummaryPlugin = {
    ...plugin,
    papers: async (options) => ({ ...(await plugin.papers(options)), ready: "modelOff" }),
  };
  const { waits, end } = await kept(off, hooks, []);
  expect(waits).toBe(0);
  expect(end).toMatch(/^Not started: Apple Intelligence is off/);
});

it("turns to new questions the Mac sends while it reads, and writes no old answer over them", async () => {
  const {
    plugin,
    hooks,
    kept: answers,
  } = phone({ "v-01": paper(900), "v-02": paper(900), "v-03": paper(900) }, () => "said");
  // The Mac's new round comes while the second paper is read, and marks that paper as done already.
  let mark = "try-1";
  const marks: string[] = [];
  const sent: PaperSummaryPlugin = {
    ...plugin,
    papers: async (options) => ({ ...(await plugin.papers(options)), asks: { ...ASKS, mark } }),
    paper: (options) => {
      if (options.id === "v-02" && mark === "try-1") {
        mark = "try-2";
        answers["v-02"] = { ...answers["v-01"]!, asks: mark };
      }
      return plugin.paper(options);
    },
    keep: (options) => {
      marks.push(`${options.id} ${options.said.asks}`);
      return plugin.keep(options);
    },
  };
  const { waits, end } = await kept(sent, hooks, []);
  expect(marks).toEqual(["v-01 try-1", "v-01 try-2", "v-03 try-2"]);
  expect(waits).toBe(1);
  expect(end).toContain("Questions try-2");
});

it("keeps no answer while the phone can't say whose questions it holds", async () => {
  const { plugin, hooks, kept: answers } = phone({ "v-01": paper(900) }, () => "said");
  let looks = 0;
  const done = await summarizePapers(
    {
      ...plugin,
      papers: (options) => (looks++ ? Promise.resolve({ failed: "folder" }) : plugin.papers(options)),
    },
    "papers",
    hooks,
  );
  expect(answers).toEqual({});
  expect(done).toMatchObject({ read: 0, unwritten: 1, changed: false });
});

it("stops after the paper in hand when told to while reading", async () => {
  const { plugin, hooks, kept: answers } = phone({ "v-01": paper(900), "v-02": paper(900) }, () => "said");
  const left = () => Object.keys(answers).length > 0;
  let waits = 0;
  const end = await keepReading(() => summarizePapers(plugin, "papers", { ...hooks, left }), {
    say: () => undefined,
    left,
    wait: () => Promise.resolve(void (waits += 1)),
  });
  expect(Object.keys(answers)).toEqual(["v-01"]);
  expect(waits).toBe(0);
  expect(end).toContain("Stopped");
});

it("keeps the round's counts while a refused paper is tried again, stops trying it, and says so", async () => {
  // The second paper is refused whatever is asked.
  const { plugin, hooks, asked } = phone({ "v-01": paper(900), "v-02": "refused" }, (_, request) =>
    request === "refused" ? null : "said",
  );
  const nothing = () => undefined;
  const { said } = await kept(plugin, { ...hooks, tries: new Map<string, number>() }, [
    nothing,
    nothing,
    nothing,
    nothing,
  ]);
  for (const line of said) expect(line).toContain("1 of 2 papers");
  expect(said.map((line) => line.includes("1 still to read"))).toEqual([true, true, false, false, false]);
  expect(said.map((line) => line.includes("1 given up on"))).toEqual([false, false, true, true, true]);
  expect(asked.filter((one) => one.request === "refused")).toHaveLength(3 * ASKS.asks.length);
});

it("doesn't give up on a paper the model was only away for", async () => {
  for (const kind of ["rateLimited", "timeout", "unavailable", "failed"]) {
    let says: string | null = null;
    const away = phone({ "v-01": paper(900) }, () => says, { kind });
    const nothing = () => undefined;
    await kept(away.plugin, { ...away.hooks, tries: new Map<string, number>() }, [
      nothing,
      nothing,
      nothing,
      () => void (says = "said"),
    ]);
    expect(away.kept["v-01"]?.asks).toBe("try-1");
  }
});

it("stops asking about a paper whose answers can't be written, and says so meanwhile", async () => {
  const { plugin, hooks, asked } = phone({ "v-01": paper(900) }, () => "said");
  const full: PaperSummaryPlugin = { ...plugin, keep: () => Promise.resolve({ failed: "write" }) };
  const nothing = () => undefined;
  const { said, end } = await kept(full, { ...hooks, tries: new Map<string, number>() }, [
    nothing,
    nothing,
    nothing,
  ]);
  expect(asked).toHaveLength(3 * ASKS.asks.length);
  expect(said.map((line) => line.includes("couldn't be written"))).toEqual([true, true, true, false]);
  expect(end).toContain("0 of 1 papers");
  expect(end).toContain("1 given up on");
});

it("counts a paper added under the same questions that can't be read", async () => {
  const papers: Record<string, string> = { "v-01": paper(900) };
  const { plugin, hooks } = phone(papers, () => "said");
  const locked: PaperSummaryPlugin = {
    ...plugin,
    paper: (options) =>
      options.id === "v-02" ? Promise.resolve({ failed: "paper" }) : plugin.paper(options),
  };
  const { said } = await kept(locked, hooks, [() => void (papers["v-02"] = paper(900))]);
  expect(said[0]).toContain("1 of 1 papers");
  expect(said[1]).toContain("1 of 2 papers");
  expect(said[1]).toContain("1 still to read");
});

it("shows a failed look's trouble until a look goes well, one that throws included", async () => {
  const { plugin, hooks } = phone({ "v-01": paper(900) }, () => "said");
  let now: "well" | "failed" | "throws" = "well";
  const flaky: PaperSummaryPlugin = {
    ...plugin,
    papers: (options) =>
      now === "well"
        ? plugin.papers(options)
        : now === "failed"
          ? Promise.resolve({ failed: "backup" })
          : Promise.reject(new Error("gone")),
  };
  const { said } = await kept(flaky, hooks, [
    () => void (now = "failed"),
    () => void (now = "throws"),
    () => void (now = "well"),
  ]);
  expect(said).toHaveLength(4);
  expect(said[1]).toContain("backups");
  // It goes on reading, and never says that it stopped.
  for (const line of said.slice(1, 3)) {
    expect(line).toContain("trying again");
    expect(line).not.toContain("Stopped");
  }
  expect(said[3]).toBe(said[0]);
  // A build without the plugin throws at the first look: that ends it.
  now = "throws";
  await expect(kept(flaky, hooks, [])).rejects.toThrow("gone");
});
