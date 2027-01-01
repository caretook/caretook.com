// Can the iPhone's own model summarize a paper (B-3474)? A measure, in the label check alone. Made-up papers
// (never a real one), as text files `<id>.txt` in a folder of your own, go to the phone with the questions below;
// "Summarize the made-up papers" in Label check asks them (apps/web/ios/App/App/PaperSummary.swift, the phone's
// own model, nothing leaves the phone), and the answers come back whole for someone to judge.
//
//   pnpm scan:paper-summaries --send <folder> [id …]   the papers (all, or the ids named) and the questions
//   pnpm scan:paper-summaries --send <folder> --asks <file> [id …]
//                                                      the same with that file's questions, as they stand
//   pnpm scan:paper-summaries --fetch                  the answers, into the private recordings folder
//   … --phone "<name>"                                with either, when more than one iPhone is in reach
//   pnpm scan:paper-summaries --report                 counts and seconds of what was fetched, no text
//
// The questions travel as a file, so their wording is tuned with no new build: change it here, change `mark`,
// send again, and the phone asks every paper again (by itself, while Label check's "Keep reading" is on). A file
// of questions is `{ mark, asks: [{ name, instruction, join? }], partChars? }`, asked once each. Neither papers nor answers are ever committed.

import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PAPER_ANSWERS_KIND,
  PAPER_ASKS_FILE,
  PAPER_FOLDER,
  PAPER_MAC_FOLDER,
  PAPER_PART_FLOOR,
  paperAsks,
} from "../../apps/web/app/routes/dev/scan-check/paperSummaryNames.ts";
import {
  connectedPhone,
  copyFromPhone,
  copyToPhone,
  filesOnPhone,
  folderOnPhone,
  phoneArg,
  runQuiet,
} from "./device.mjs";
import { recordingsDir, withTempDir } from "./recordingsDir.mjs";

const ONLY = [
  "Use only what the paper says about this patient.",
  'Leave out what the paper says was not found or ruled out ("no sign of", "negative", "normal"),',
  "a relative's illnesses (family history), allergies, and medicines or illnesses the paper only mentions as",
  "general information or as examples.",
].join(" ");

/** What the model is asked of each paper. `join` makes one answer of a long paper's parts. */
export const PAPER_ASKS = {
  mark: "paper-1",
  asks: [
    {
      name: "summary",
      instruction: [
        "You are given the text of a paper from a clinic, hospital or pharmacy. Summarize it for the patient's",
        "family caregiver in plain words, in at most 8 short sentences: what kind of paper it is and the day of",
        "the visit, why the patient was seen, what was found, which medicines changed (with the new dose), and",
        "what to do next, with its day when the paper gives one.",
        ONLY,
        "When a follow-up has no date, say it is not scheduled yet. Never make up a date.",
        "If the paper is not about a patient's care (a guide, a notice, a price list), say so in the first",
        "sentence and say what it is instead.",
        "Add no advice of your own and do not say what a result means beyond what the paper says.",
      ].join(" "),
      join: [
        "You are given summaries of the parts of one paper, in order. Write one summary of the whole paper for",
        "the patient's family caregiver, in plain words, in at most 8 short sentences, using only what the",
        "summaries say. Never make up a date. Add no advice of your own.",
      ].join(" "),
    },
    {
      name: "medications",
      instruction: [
        "You are given the text of a paper from a clinic, hospital or pharmacy. List the medicines the paper tells",
        "this patient to take, start, change or stop. One line for each medicine, in this form:",
        "change ; name ; dose now ; how to take it ; old dose",
        "where change is one of: new, changed, stopped, continued. Give the old dose only for a changed medicine.",
        ONLY,
        "Leave out medicines given only once during the visit.",
        "If the paper gives this patient no medicines, answer with the one word: none",
      ].join(" "),
      join: [
        "You are given lists of medicines from the parts of one paper, in order. Make one list of them, each",
        "medicine once, keeping the form of the lines. Add nothing. If every part says none, answer: none",
      ].join(" "),
    },
    {
      name: "conditions",
      instruction: [
        "You are given the text of a paper from a clinic, hospital or pharmacy. List the health conditions the",
        "paper says this patient has. One line for each, in this form:",
        "status ; name",
        "where status is new (found or diagnosed at this visit) or existing (the patient had it before).",
        ONLY,
        "If the paper names no condition of this patient, answer with the one word: none",
      ].join(" "),
      join: [
        "You are given lists of health conditions from the parts of one paper, in order. Make one list of them,",
        "each condition once, keeping the form of the lines. Add nothing. If every part says none, answer: none",
      ].join(" "),
    },
    {
      name: "events",
      instruction: [
        "You are given the text of a paper from a clinic, hospital or pharmacy. List what the paper asks this",
        "patient to attend or do after the visit. One line for each, in this form:",
        "kind ; what ; day",
        "where kind is appointment, test or todo, and day is the date as YYYY-MM-DD when the paper gives a date.",
        'When the paper gives no date, write "no day" and then the paper\'s own words for when, such as',
        '"no day, in 4 to 6 weeks". Never make up a date.',
        "Leave out the visit itself, what was already done at it, and general advice that is not a task.",
        "If the paper asks nothing of this patient, answer with the one word: none",
      ].join(" "),
      join: [
        "You are given lists of appointments, tests and tasks from the parts of one paper, in order. Make one",
        "list of them, each once, keeping the form of the lines. Add nothing and make up no date. If every part",
        "says none, answer: none",
      ].join(" "),
    },
  ],
};

/** How often the whole set of questions is asked of each paper: whoever judges takes the worst of them. */
export const PAPER_TIMES = 3;

/**
 * The questions as the phone gets them: the whole set `times` over, in turn (every question once, then every
 * question again), each round's names ending in its letter (`summary-a`, `summary-b`), so a paper's file keeps
 * each round's answers apart.
 */
export function asksToSend(asks = PAPER_ASKS, times = PAPER_TIMES) {
  const rounds = Array.from({ length: times }, (_, at) => String.fromCharCode(97 + at));
  return {
    ...asks,
    asks: rounds.flatMap((round) => asks.asks.map((ask) => ({ ...ask, name: `${ask.name}-${round}` }))),
  };
}

/** The questions of `file`, checked as the phone checks them: a file it wouldn't take is an error here. */
export function asksOf(file) {
  let sent;
  try {
    sent = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new Error(`the questions can't be read: ${file} isn't there or isn't JSON`);
  }
  const asks = paperAsks(sent);
  if (!asks)
    throw new Error(
      `the phone wouldn't take the questions of ${file}: it needs a mark, and asks that each have a name ` +
        "(small letters and dashes, 32 at most) and an instruction",
    );
  // What the phone would pass over in silence: answers are kept by name, and a part size it can't use is dropped.
  if (new Set(asks.asks.map((ask) => ask.name)).size < asks.asks.length)
    throw new Error(`two questions of ${file} have one name: the phone would keep one's answers only`);
  if (sent.partChars !== asks.partChars)
    throw new Error(`partChars of ${file} must be a number, ${PAPER_PART_FLOOR} or more`);
  return asks;
}

/** What `--send` was given: the papers' folder, the ids named and the questions' file, if any. */
export function sendArgs(args) {
  const rest = [...args];
  const at = rest.indexOf("--asks");
  const [, asks] = at < 0 ? [] : rest.splice(at, 2);
  const [from, ...ids] = rest;
  if (!from || (at >= 0 && !asks) || rest.some((one) => one.startsWith("--"))) return null;
  return { from, ids, asks };
}

const isPaperName = (name) => /^[A-Za-z0-9-]{1,64}\.txt$/.test(name);
const isAnswersName = (name) => /^[A-Za-z0-9-]{1,64}\.summary\.json$/.test(name);
const PHONE = `Library/Application Support/${PAPER_FOLDER}`;
/** The app's own user on the phone: who must own the papers' folder. */
const APP_OWNER = 501;

/** Copies the papers of `from` (all, or those `ids` name) and then `asks` to the phone. Says how many went. */
export function sendPapers(run, phone, from, ids, temp, asks = asksToSend()) {
  const all = existsSync(from) ? readdirSync(from).filter(isPaperName).sort() : [];
  const names = ids.length ? all.filter((name) => ids.includes(name.slice(0, -4))) : all;
  const missing = ids.filter((id) => !all.includes(`${id}.txt`));
  if (missing.length) throw new Error(`no such paper in ${from}: ${missing.join(", ")}`);
  if (!names.length) throw new Error(`no papers (<id>.txt) in ${from}`);
  // Only into a folder the APP made and guards: one this copy made would be root's, and the app couldn't write.
  // Asked from the folder above down: a listing inside a folder that isn't there fails as a silent phone does.
  const above = PHONE.slice(0, PHONE.lastIndexOf("/"));
  const made = folderOnPhone(run, phone, above) && folderOnPhone(run, phone, PHONE);
  if (!made || made.owner !== APP_OWNER || !made.excluded)
    throw new Error(
      "nothing sent: the papers' folder on the phone isn't there, isn't the app's own or isn't kept out of the " +
        'backups. Open Label check and its "Try a device\'s display" once (that makes and guards the folder), ' +
        "then send again.",
    );
  const there = new Set(filesOnPhone(run, phone, PHONE) ?? []);
  let sent = 0;
  for (const name of names) {
    if (there.has(name)) continue;
    copyToPhone(run, phone, join(from, name), `${PHONE}/${name}`);
    sent += 1;
  }
  // The questions go every time: they are what changes. And last: a phone that keeps reading may look between two
  // copies, and what it reads then is under the old mark, so it reads it again once these are there.
  const file = join(temp, PAPER_ASKS_FILE);
  writeFileSync(file, JSON.stringify(asks), { mode: 0o600 });
  copyToPhone(run, phone, file, `${PHONE}/${PAPER_ASKS_FILE}`);
  const now = filesOnPhone(run, phone, PHONE) ?? [];
  return {
    papers: names.length,
    sent,
    onPhone: now.filter(isPaperName).length,
    asks: now.includes(PAPER_ASKS_FILE),
  };
}

/** Fetches every paper's answers, each time again. Says how many came; null when the folder isn't there. */
export function fetchPapers(run, phone, dir, temp) {
  const listed = filesOnPhone(run, phone, PHONE);
  if (!listed) return { answers: null };
  const folder = join(dir, PAPER_MAC_FOLDER);
  let answers = 0;
  for (const name of listed.filter(isAnswersName)) {
    const file = join(temp, name);
    copyFromPhone(run, phone, `${PHONE}/${name}`, file);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const part = join(folder, `.${name}.part`);
    try {
      writeFileSync(part, readFileSync(file), { mode: 0o600 });
      chmodSync(part, 0o600);
      renameSync(part, join(folder, name));
    } catch (error) {
      rmSync(part, { force: true });
      throw error;
    }
    answers += 1;
  }
  return { answers };
}

const round = (seconds) => Math.round(seconds * 10) / 10;

/** One paper's line: counts, seconds and refusals by kind, never a word the model said. */
export function paperLine(id, said) {
  if (said?.kind !== PAPER_ANSWERS_KIND) return `${id}: not a file of answers`;
  const asks = Object.entries(said.answers ?? {}).map(([name, one]) => {
    const refused = (one.runs ?? []).filter((run) => typeof run.failed === "string").map((run) => run.failed);
    return (
      `${name} ${one.text === null ? "no answer" : `${one.text.length} chars`} in ${round(one.seconds ?? 0)} s` +
      (refused.length ? ` (${refused.join(", ")})` : "")
    );
  });
  return (
    `${id} [${said.asks}]: ${said.chars} chars, ` +
    (said.parts > 1 ? `read in ${said.parts} parts (too long whole)` : "read whole") +
    `; ${asks.join("; ")}`
  );
}

/** What was fetched, a line a paper. */
export function reportPapers(dir) {
  const folder = join(dir, PAPER_MAC_FOLDER);
  const names = existsSync(folder) ? readdirSync(folder).filter(isAnswersName).sort() : [];
  if (!names.length) return "no answers fetched yet";
  return names
    .map((name) => {
      const id = name.slice(0, -".summary.json".length);
      try {
        return paperLine(id, JSON.parse(readFileSync(join(folder, name), "utf8")));
      } catch {
        return `${id}: its file can't be read`;
      }
    })
    .join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const asked = phoneArg(process.argv.slice(2));
    const [mode, ...args] = asked.args;
    const send = mode === "--send" ? sendArgs(args) : null;
    const dir = recordingsDir();
    if (send) {
      // Read before the phone is asked for: a file it wouldn't take sends nothing.
      const own = send.asks ? asksOf(send.asks) : null;
      const phone = connectedPhone(runQuiet, asked.wanted);
      await withTempDir(dir, (temp) => {
        const { papers, sent, onPhone, asks } = sendPapers(
          runQuiet,
          phone,
          send.from,
          send.ids,
          temp,
          own ?? undefined,
        );
        console.log(
          `${papers} papers here, ${sent} sent, ${onPhone} on the phone by its own list; ` +
            `the questions (${own ? `${own.mark}, ${own.asks.length} as they stand` : `${PAPER_ASKS.mark}, the set ${PAPER_TIMES} times over`}) ${asks ? "are there" : "did NOT arrive"}`,
        );
      });
    } else if (mode === "--fetch") {
      const phone = connectedPhone(runQuiet, asked.wanted);
      await withTempDir(dir, (temp) => {
        const { answers } = fetchPapers(runQuiet, phone, dir, temp);
        console.log(
          answers === null ? "no such folder on the phone yet" : `${answers} papers' answers fetched`,
        );
      });
      console.log(reportPapers(dir));
    } else if (mode === "--report") console.log(reportPapers(dir));
    else
      throw new Error("usage: --send <folder> [--asks <file>] [id …] | --fetch | --report, --phone <name>");
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
