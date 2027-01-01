import type { PaperAsk, PaperAsks } from "./paperSummaryNames";

import { PAPER_ANSWERS_KIND, PAPER_PART_CHARS, PAPER_PART_FLOOR, paperAsks } from "./paperSummaryNames";

// The phone's own model over made-up papers (B-3474, a measure in the label check alone): each paper's text is
// handed over by the check's plugin (ios/App/App/PaperSummary.swift), asked every question the Mac sent, and the
// answers are written beside the paper, whole, for the Mac to fetch. A paper too long for the model is read in
// parts, and its answers say so. This page learns counts and seconds only, and shows nothing the model said.

type Failed = { failed: string };
export type PaperSummaryPlugin = {
  papers(options: { folder: string }): Promise<
    | {
        papers: string[];
        kept: Record<string, string>;
        asks?: unknown;
        /** `ready`, or why the phone's model can't be asked. */
        ready: string;
        phone: { model: string; system: string };
      }
    | Failed
  >;
  paper(options: { folder: string; id: string }): Promise<{ text: string } | Failed>;
  ask(options: { instruction: string; request: string }): Promise<{ text: string } | Failed>;
  keep(options: { folder: string; id: string; said: PaperAnswers }): Promise<{ ok: true } | Failed>;
};

/** One ask of the model: what it said, or the kind of its refusal, and how long it took. */
export type PaperRun = ({ text: string } | { failed: string }) & { seconds: number };
export type PaperAnswer = {
  /** The answer to keep: the model's own for a paper read whole, the parts' made one otherwise. */
  text: string | null;
  /** Every ask made for it, in turn: one for a paper read whole; each part's, then the joining ask's, if any. */
  runs: PaperRun[];
  seconds: number;
};
export type PaperAnswers = {
  kind: typeof PAPER_ANSWERS_KIND;
  asks: string;
  chars: number;
  /** 1 when the paper went to the model whole; more when it was too long and was read in as many parts. */
  parts: number;
  answers: Record<string, PaperAnswer>;
  /** What it was made with: the phone, the check's build, and the part size it began with. */
  phone: { model: string; system: string };
  build: string;
  partChars: number;
};

export type PapersDone =
  | Failed
  | {
      /** The mark of the questions it asked. */
      mark: string;
      papers: number;
      skipped: number;
      read: number;
      /** Papers read in parts. */
      inParts: number;
      /** Asks the model refused or left without an answer. */
      failures: number;
      /** Papers that couldn't be opened, or whose every ask failed: they wait for the next read. */
      unread: number;
      /** Papers whose answers couldn't be written: they wait too, and aren't in `read`. */
      unwritten: number;
      /** Papers not asked about any more under these questions (`TRIES`). */
      givenUp: number;
      seconds: number;
      stopped: boolean;
      /** The Mac sent other questions meanwhile: these end, and another look asks the new ones. */
      changed: boolean;
    };

/**
 * A text in parts of at most `size` characters, cut between paragraphs where it can, between lines where a
 * paragraph is too long, and inside a line only when the line is. Nothing is dropped: the parts joined are the
 * text.
 */
export function partsOf(text: string, size: number): string[] {
  if (text.length <= size) return [text];
  const parts: string[] = [];
  let rest = text;
  while (rest.length > size) {
    const window = rest.slice(0, size);
    const paragraph = window.lastIndexOf("\n\n");
    const line = window.lastIndexOf("\n");
    const cut = paragraph > size / 2 ? paragraph + 2 : line > size / 2 ? line + 1 : size;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) parts.push(rest);
  return parts;
}

type Asker = Pick<PaperSummaryPlugin, "ask"> & { now(): number };

/** One ask, timed; a call that throws is a failure of its own kind. */
async function run(asker: Asker, instruction: string, request: string): Promise<PaperRun> {
  const from = asker.now();
  const said = await asker.ask({ instruction, request }).catch((): Failed => ({ failed: "failed" }));
  return { ...said, seconds: asker.now() - from };
}

/**
 * One question of one paper, given in `parts`: asked of each part, and the parts' answers made one by the
 * question's `join` ask, or set one under another when it has none. A part the model didn't answer leaves the
 * whole without an answer, since a summary of some of a paper would pass for one of all of it.
 */
async function answer(asker: Asker, ask: PaperAsk, parts: string[]): Promise<PaperAnswer> {
  const runs: PaperRun[] = [];
  for (const [index, part] of parts.entries()) {
    const lead = parts.length > 1 ? `Part ${index + 1} of ${parts.length} of the paper:\n\n` : "";
    runs.push(await run(asker, ask.instruction, lead + part));
  }
  const texts = runs.map((one) => ("text" in one ? one.text : null));
  let text: string | null = texts.every((one) => one !== null) ? texts.join("\n") : null;
  if (text !== null && parts.length > 1 && ask.join) {
    const joined = await run(asker, ask.join, texts.map((one, at) => `Part ${at + 1}:\n${one}`).join("\n\n"));
    runs.push(joined);
    text = "text" in joined ? joined.text : null;
  }
  return { text, runs, seconds: runs.reduce((sum, one) => sum + one.seconds, 0) };
}

/**
 * Every question of one paper. It goes whole when it is short enough; when the model says a text was too long,
 * the paper is cut smaller and every question is asked again, down to the floor.
 */
export async function summarize(
  asker: Asker,
  asks: PaperAsks,
  text: string,
): Promise<Pick<PaperAnswers, "parts" | "answers">> {
  let size = asks.partChars ?? PAPER_PART_CHARS;
  for (;;) {
    const parts = partsOf(text, size);
    const answers: Record<string, PaperAnswer> = {};
    const smaller = Math.max(PAPER_PART_FLOOR, Math.floor(Math.min(size, text.length) / 2));
    // At the floor nothing is cut smaller: a question too long there is that question's failure, and the
    // others are still asked.
    const cuts = smaller < Math.min(size, text.length);
    let again = false;
    for (const ask of asks.asks) {
      const one = await answer(asker, ask, parts);
      answers[ask.name] = one;
      if ((again = cuts && one.runs.some((each) => "failed" in each && each.failed === "tooLong"))) break;
    }
    if (!again) return { parts: parts.length, answers };
    size = smaller;
  }
}

/** How often a paper the model refuses, or whose answers can't be written, is asked under one mark, by one switch. */
const TRIES = 3;
/** The refusals that are the paper's own, the same at every ask. Any other kind may pass by itself. */
const LASTING = new Set(["guardrail", "refusal", "language", "tooLong"]);

/**
 * Reads every paper of `folder` that has no answers under the questions' mark yet. `tries`, kept by who looks
 * again and again, counts the reads that came to nothing for a lasting reason: a paper refused each time isn't
 * asked for ever, and one the model was only away for isn't given up on. Before each paper, and before its answers
 * are kept, the questions are looked at again: a new round of them ends this one, so no paper's new mark is written
 * over with the old round's.
 */
export async function summarizePapers(
  plugin: PaperSummaryPlugin,
  folder: string,
  hooks: {
    say(line: string): void;
    left(): boolean;
    now(): number;
    build: string;
    tries?: Map<string, number>;
  },
): Promise<PapersDone> {
  const first = await plugin.papers({ folder });
  if ("failed" in first) return first;
  const asks = paperAsks(first.asks);
  if (!first.papers.length) return { failed: "none" };
  if (!asks) return { failed: "asks" };
  // Said before anything is asked: every ask would fail the same way.
  if (first.ready !== "ready") return { failed: first.ready };
  const unanswered = first.papers.filter((id) => first.kept[id] !== asks.mark);
  const skipped = first.papers.length - unanswered.length;
  const tried = (id: string) => hooks.tries?.get(`${asks.mark} ${id}`) ?? 0;
  const countTry = (id: string) => hooks.tries?.set(`${asks.mark} ${id}`, tried(id) + 1);
  const waiting = unanswered.filter((id) => tried(id) < TRIES);
  const done = { read: 0, inParts: 0, failures: 0, unread: 0, unwritten: 0, seconds: 0 };
  const asker: Asker = { ask: (options) => plugin.ask(options), now: () => hooks.now() };
  let stopped = false;
  let changed = false;
  /** The mark of the questions the phone holds now; none where it couldn't say. */
  const markNow = async () => {
    const now = await plugin.papers({ folder });
    return "failed" in now ? undefined : paperAsks(now.asks)?.mark;
  };
  for (const [index, id] of waiting.entries()) {
    if ((stopped = hooks.left()) || (changed = index > 0 && ((await markNow()) ?? asks.mark) !== asks.mark))
      break;
    hooks.say(`Paper ${skipped + index + 1} of ${first.papers.length}`);
    const paper = await plugin.paper({ folder, id });
    if ("failed" in paper) {
      // The folder gone: the same for every paper after.
      if (paper.failed !== "paper") return paper;
      done.unread += 1;
      continue;
    }
    const began = hooks.now();
    const said = await summarize(asker, asks, paper.text);
    const all = Object.values(said.answers);
    const failed = all.flatMap((one) => one.runs).flatMap((one) => ("failed" in one ? [one.failed] : []));
    done.seconds += hooks.now() - began;
    // Nothing answered at all (the model away, the app behind another): asked again next time.
    if (
      all.every((one) => one.text === null) &&
      all.every((one) => one.runs.every((each) => "failed" in each))
    ) {
      done.unread += 1;
      if (failed.every((kind) => LASTING.has(kind))) countTry(id);
      continue;
    }
    const mark = await markNow();
    // Whose questions these answers are can't be told: not kept, and asked again next time.
    if (mark === undefined) {
      done.unwritten += 1;
      continue;
    }
    if ((changed = mark !== asks.mark)) break;
    const kept = await plugin.keep({
      folder,
      id,
      said: {
        kind: PAPER_ANSWERS_KIND,
        asks: asks.mark,
        chars: paper.text.length,
        ...said,
        phone: first.phone,
        build: hooks.build,
        partChars: asks.partChars ?? PAPER_PART_CHARS,
      },
    });
    if ("failed" in kept) {
      done.unwritten += 1;
      countTry(id);
      continue;
    }
    done.read += 1;
    done.inParts += said.parts > 1 ? 1 : 0;
    done.failures += failed.length;
  }
  const givenUp = unanswered.filter((id) => tried(id) >= TRIES).length;
  return { mark: asks.mark, papers: first.papers.length, skipped, ...done, givenUp, stopped, changed };
}

const NO_BACKUP_WORD = "the phone couldn't confirm the papers' folder stays out of its backups";
const FAILED: Record<string, string> = {
  backup: `Stopped: ${NO_BACKUP_WORD}.`,
  none: "No papers on the phone yet: send them from the Mac, then tap again.",
  asks: "The papers are here but their questions aren't, or can't be read: send them again from the Mac.",
  modelOff: "Not started: Apple Intelligence is off on this phone. Turn it on in Settings, then tap again.",
  modelNotReady: "Not started: the phone's model isn't ready yet, likely still downloading. Try again later.",
  modelNotSupported: "Not started: this phone can't run Apple's own model.",
  oldSystem: "Not started: this phone's iOS is too old for Apple's own model. It needs iOS 26 or later.",
  unavailable: "Not started: the phone says its model can't be used now, and not why.",
};

/** What a finished read says: counts and seconds only. */
export function papersLine(done: PapersDone): string {
  if ("failed" in done) return FAILED[done.failed] ?? `Stopped (${done.failed}).`;
  const waits = done.papers - done.skipped - done.read - done.givenUp;
  return (
    (done.changed ? "Stopped for the Mac's new questions" : done.stopped ? "Stopped" : "Done") +
    ` in ${Math.round(done.seconds)} s: ${done.read} of ${done.papers} papers summarized now` +
    (done.skipped ? `, ${done.skipped} answered before` : "") +
    (done.inParts ? `, ${done.inParts} read in parts (too long whole)` : "") +
    `, ${done.failures} asks without an answer` +
    (waits ? `, ${waits} still to read` : "") +
    (done.unwritten ? `, ${done.unwritten} not written` : "") +
    (done.givenUp ? `, ${done.givenUp} given up on after ${TRIES} tries` : "") +
    ". Fetch them from the Mac."
  );
}

type Counts = Exclude<PapersDone, Failed>;
/** The round's counts with the papers as a later look, which read nothing more, found them. */
function asItStands(round: Counts, look: Counts): Counts {
  const { papers, unread, unwritten, givenUp, stopped, changed } = look;
  // Those the round read are among the ones the look found answered.
  const read = Math.min(round.read, look.skipped);
  return {
    ...round,
    papers,
    read,
    skipped: look.skipped - read,
    unread,
    unwritten,
    givenUp,
    stopped,
    changed,
  };
}

export const WAITING = "Waiting for the Mac to send more.";
/** What went wrong with a look that another one follows: never that reading stopped. */
function lookFailed(done: Failed): string {
  if (done.failed === "asks") return papersLine(done);
  const why = done.failed === "backup" ? NO_BACKUP_WORD : done.failed;
  return `The last look failed (${why}); trying again.`;
}
/** Why the phone's model can't be asked: another look in half a minute would find the same. */
const NO_MODEL = new Set(["modelOff", "modelNotReady", "modelNotSupported", "oldSystem", "unavailable"]);
/**
 * Reads, waits, and looks again until `left`, answering the line to show at its end. Each `look` reads the papers
 * with no answers under the questions' mark as it stands then, so papers read while the Mac was still sending
 * (its questions come last) are read again under the new ones. A look that fails, or leaves papers unread, waits
 * as long as any other; only a phone whose model can't be asked ends it, or a first look that throws (a build
 * without the plugin).
 */
export async function keepReading(
  look: () => Promise<PapersDone>,
  hooks: { say(line: string): void; left(): boolean; wait(): Promise<void> },
): Promise<string> {
  /**
   * The round's counts: the last look's that read something, or was the first under its questions. A look that
   * reads nothing more changes only how the papers stand now.
   */
  let round: Counts | null = null;
  const line = () => (round ? `Questions ${round.mark}: ${papersLine(round)}` : "");
  /** The last look, if it failed. */
  let failed: Failed | null = null;
  let looked = false;
  while (!hooks.left()) {
    let done: PapersDone;
    try {
      done = await look();
    } catch (error) {
      if (!looked) throw error;
      done = { failed: "failed" };
    }
    looked = true;
    failed = null;
    if ("failed" in done) {
      if (NO_MODEL.has(done.failed)) return papersLine(done);
      if (done.failed !== "none") failed = done;
    } else if (!round || done.read || done.mark !== round.mark) {
      round = done;
    } else {
      round = asItStands(round, done);
    }
    if (hooks.left()) break;
    // New questions are here already: nothing to wait for.
    if (!("failed" in done) && done.changed) continue;
    const unwritten = "failed" in done ? 0 : done.unwritten;
    const trouble = unwritten ? `The answers of ${unwritten} of the papers couldn't be written. ` : "";
    hooks.say(`${WAITING} ${failed ? lookFailed(failed) : trouble + line()}`.trim());
    await hooks.wait();
  }
  return (failed ? papersLine(failed) : line()) || "Stopped.";
}
