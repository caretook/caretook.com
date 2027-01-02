// The second guard on real labels: nothing a recording on this Mac says goes into a commit by way of a test, a
// note or a commit message (docs/domain/scan-recordings.md). The pre-commit and commit-msg hooks run it, and a
// range can be checked before a branch is pushed:
//
//   node scripts/scan-check/checkLeak.mjs --staged | --message <file> | --range <base>..<tip>
//   node scripts/scan-check/checkLeak.mjs <one of those> --looked <file:line> --by <who>
//
// A word of four letters or more, or a number of three digits or more, that a recording holds fails an added
// line unless the repo already had it, a word list has it or it is a label's own word. A backlog id standing alone
// is ours and is left out, and so are a dependency's hash in package.json and pnpm-lock.yaml and the git id of a
// merge message's Risa-Landing line; the rest of the line is not. It names the file, the line and how many, never the word.
// Without a recordings folder, as in CI, there is nothing to compare.
//
// A made-up line can say a common word that a label says too. The rule is not loosened for that (one medicine's
// name alone is the leak): someone who did not write the line opens it, and `--looked` writes down that they
// did, in the recordings folder and never the repo (which line matched says something about a label). The entry
// holds a hash of the line as it is, so a changed line is refused anew, and the guard then says the place as a
// note. Whoever checks a branch can't pass that branch's own lines.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { allowed, COMMITTED_FOLDER, isRecording } from "./checkRecordings.mjs";
import {
  DISPLAY_PHOTOS_FOLDER,
  isRecordingName,
  photoNames,
  recordingPhotos,
  sheetNames,
  SHEETS_FOLDER,
  recordingsPlace,
  UNREADABLE_FOLDER,
  unreadableNames,
} from "./recordingsDir.mjs";

/** The system's word list: a plain word in it is nobody's. Names stand there with a capital and stay refused. */
const WORD_LIST = "/usr/share/dict/words";

/**
 * What a label prints that a word list may lack. The line: a word every label of its kind prints is label
 * vocabulary, which the rules cannot work without, and passes. What only a recording holds stays refused: a name,
 * a number, a date, an address, and a garble as the reader gave it.
 */
const LABEL_WORDS = [
  "refill",
  "refills",
  "tablet",
  "tablets",
  "capsule",
  "capsules",
  "pharmacy",
  "qty",
  "prscbr",
];

/** The words and numbers of a text, in small letters. A number keeps the marks inside it: a date, a phone number. */
/** A mark that stands inside a word or a number without ending it. */
const INSIDE = /[-'’./]/u;
const plainLetters = (text) => text.normalize("NFD").replace(/\p{M}/gu, "");

/** Whether a piece is long enough to be somebody's: four letters, three digits, or four of the two mixed. */
function counts(piece) {
  const bare = piece.replace(/[^\p{L}\p{N}]/gu, "");
  if (/^\p{N}+$/u.test(bare)) return bare.length >= (bare === piece ? 3 : 4);
  return bare.length >= 4;
}

/**
 * What a text holds, each thing as written: a word or number whole, with the hyphen, apostrophe, dot or slash
 * inside it; each part between those; and each run of letters or of digits. A reader swaps a letter for a digit
 * and an accent for none, so a word is one thing whatever stands in it.
 */
const written = (text) =>
  (text.match(/[\p{L}\p{N}]+(?:[-'’./][\p{L}\p{N}]+)*/gu) ?? [])
    .flatMap((whole) => {
      const parts = whole.split(INSIDE);
      return [whole, ...parts, ...parts.flatMap((part) => part.match(/\p{L}+|\p{N}+/gu) ?? [])];
    })
    .filter(counts);

const small = (token) => [token.toLowerCase(), plainLetters(token).toLowerCase()];

export const tokens = (text) => new Set(written(text).flatMap(small));

/**
 * A backlog id standing alone, which every commit must cite: "B-" and one to five digits, with no letter, digit,
 * hyphen or underscore against it, and no number carrying on past a dot, slash or apostrophe ("B-12/250").
 */
const BACKLOG_ID = /(?<![\p{L}\p{M}\p{N}_-])B-[0-9]{1,5}(?![\p{L}\p{M}\p{N}_-]|[.'’/]\p{N})/gu;

/** What an added line holds but its backlog ids: only the id itself goes, never a longer thing it is part of. */
const writtenBesideIds = (text) => [
  ...written(text.replace(BACKLOG_ID, " ")),
  ...written(text).filter((token) => token.replace(BACKLOG_ID, "") !== "" && token.search(BACKLOG_ID) >= 0),
];

/**
 * The same for an added line, where four letters count only as a label or a name writes them, capitalized or all
 * capitals: `perY` in code is a variable that some garbled reading happens to spell.
 */
const addedTokens = (text) =>
  new Set(
    writtenBesideIds(text)
      .filter((token) => !/^[A-Za-z]{4}$/.test(token) || /^[A-Z][a-z]+$|^[A-Z]+$/.test(token))
      .flatMap(small),
  );

/** The files that name a dependency's commit; a commit of a range stands behind the name (`passedLines`). */
const DEPENDENCIES = /(?:^|\/)(?:package\.json|pnpm-lock\.yaml)(?: at [0-9a-f]{9})?$/;
/**
 * What a machine makes of a dependency there, whose letters and digits are chance: a whole git hash after its
 * repo's "#" or in its tarball's address, and pnpm's checksum of a package. Each only whole and in its place.
 */
const HASHES = [
  /(?<=github:[\w.-]+\/[\w.-]+#|\/tar\.gz\/)[0-9a-f]{40}(?![\p{L}\p{M}\p{N}_-]|[.'’/]\p{N})/gu,
  /(?<=\bintegrity: sha512-)[A-Za-z0-9+/]{86}==(?=[,}])/g,
];
/** What the lines of a commit message are filed under, in `--message` and in `--range`. */
const MESSAGE = "the commit message";
const RANGE_MESSAGE = "a commit message in the range";
/** The commit a landing names, whole, in the line Risa ends its merge with: "Risa-Landing: <branch> <git id>". */
const LANDED = /(?<=^Risa-Landing: \S+ )[0-9a-f]{40}$/;
/** An added line as it is compared: without those hashes, and all the rest of it. */
const compared = (file, text) => {
  if (file === MESSAGE || file === RANGE_MESSAGE) return text.replace(LANDED, " ");
  return DEPENDENCIES.test(file) ? HASHES.reduce((left, hash) => left.replace(hash, " "), text) : text;
};

/** The lines every commit of ours ends with: no label wrote them. */
const TRAILER = /^(Co-Authored-By|Claude-Session):/i;

/** A word as a word list has it: the list holds "tape", not "taped". */
const plain = (word) => [
  word,
  ...["s", "es", "d", "ed", "ing", "ly"].flatMap((end) =>
    word.endsWith(end) ? [word.slice(0, -end.length)] : [],
  ),
];

/** A row's id and a barcode's kind are the phone's and ours; what a label says is a text, a value, or a correction. */
const SAID = ["text", "value", "before", "after", "on"];
const texts = (value, into, said = false) => {
  if (typeof value === "string") {
    if (said) into.push(value);
  } else if (Array.isArray(value)) for (const one of value) texts(one, into, said);
  else if (value && typeof value === "object")
    for (const [key, one] of Object.entries(value))
      // A frame's `text` is the whole of what was seen, not yet a label's words.
      texts(
        one,
        into,
        typeof one === "string" ? said || SAID.includes(key) : said || key === "values" || key === "code",
      );
  return into;
};

/** Everything the recordings in a folder say: each row, each other reading, each barcode, each value. */
export function recordedTokens(dir) {
  const all = new Set();
  if (!dir || !existsSync(dir)) return all;
  for (const name of readdirSync(dir).filter(isRecordingName)) {
    let recording;
    try {
      recording = JSON.parse(readFileSync(join(dir, name), "utf8"));
    } catch {
      recording = null;
    }
    // One this can't read may hold anything: the guard then can't answer, and says so, never "nothing found".
    if (!recording || typeof recording !== "object")
      throw new Error(
        `caretook hooks: refused: ${name} in the recordings folder can't be read, so its words can't be guarded (pnpm scan:pull --forget ${name} deletes it)`,
      );
    // Not its header or its states: a build id and a field's name are ours.
    // `on`: a tap's words, which may be an answer read off the label.
    const { frames, still, before, events, reading, photos } = recording;
    for (const text of texts({ frames, still, before, events, reading, photos }, []))
      for (const token of tokens(text)) all.add(token);
  }
  // A file the pull kept because it couldn't be read: every word in it is guarded, as written.
  for (const name of unreadableNames(dir))
    for (const token of tokens(readFileSync(join(dir, UNREADABLE_FOLDER, name), "utf8"))) all.add(token);
  return all;
}

const git = (cwd, args) =>
  // Names as they are, not quoted for a letter outside ASCII.
  execFileSync("git", ["-c", "core.quotePath=false", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 1 << 28,
  });

/**
 * The added lines of a diff, each with its file and line number. `exempt(file)` says a file is a recording of a
 * printed made-up label that passed its own, stricter check (checkRecordings.mjs): nothing else is let by.
 */
export function addedLines(diff, exempt = () => false) {
  const lines = [];
  let file = "";
  let at = 0;
  // A file's name stands before its first hunk: after it, "+++ " is an added line that itself starts "++ ".
  let named = false;
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) named = false;
    else if (!named && line.startsWith("+++ ")) file = line.slice(6);
    else if (line.startsWith("@@")) {
      named = true;
      at = Number(/\+(\d+)/.exec(line)?.[1] ?? 1) - 1;
    } else if (line.startsWith("+")) {
      at += 1;
      if (!exempt(file)) lines.push({ file, line: at, text: line.slice(1) });
    } else if (named && line.startsWith(" ")) at += 1;
  }
  return lines;
}

/** How each diff here is asked for: plain lines, only the changed ones, whatever this machine's git is set to. */
const PLAIN = [
  "--no-ext-diff",
  "--no-textconv",
  "--no-color",
  "-U0",
  "--inter-hunk-context=0",
  "--src-prefix=a/",
  "--dst-prefix=b/",
];

/**
 * The staged lines this commit adds. In a merge being finished, a line of the merged-in parent's own, guarded where
 * it was written, is not among them; one in neither parent, or changed by the hand that solved a conflict, is. Two
 * things must both say it is the parent's: the diff against that parent doesn't add it at its place, and that
 * parent's file of the same name has the very line. A diff alone is no proof: it says nothing of a binary file.
 * Only the line goes by: its words are still asked of HEAD alone, for every line that stays.
 */
function stagedLines(cwd) {
  const exempt = passedRecording(cwd, "");
  const lines = addedLines(git(cwd, ["diff", "--cached", ...PLAIN]), exempt);
  let merged;
  try {
    merged = git(cwd, ["rev-parse", "--verify", "-q", "MERGE_HEAD"]).trim();
  } catch (error) {
    // No merge is under way; anything else is a failure, and no answer.
    if (error.status === 1) return lines;
    throw error;
  }
  const place = ({ file, line }) => `${file}\0${line}`;
  const alsoNew = new Set(
    addedLines(git(cwd, ["diff", "--cached", ...PLAIN, "--no-renames", merged]), exempt).map(place),
  );
  const parents = new Map();
  const inParent = ({ file, text }) => {
    if (!parents.has(file)) {
      // With no such file there, none of its lines are the parent's. One that is there and can't be read is an error.
      const there = / blob /.test(git(cwd, ["ls-tree", "--full-tree", merged, "--", file]));
      parents.set(file, new Set(there ? git(cwd, ["show", `${merged}:${file}`]).split("\n") : []));
    }
    return parents.get(file).has(text);
  };
  return lines.filter((one) => alsoNew.has(place(one)) || !inParent(one));
}

/**
 * Whether the repo held a token at `base` already, as a word of its own: then it is ours, whatever a label says.
 * Inside a longer word it is another word ("rivers" is not in "drivers"), and a backlog id's digits are no number
 * the repo had: an id let by would else let the same label's number by after it.
 */
export function inRepo(cwd, base, token) {
  let lines;
  try {
    lines = git(cwd, ["grep", "-h", "-i", "-I", "-F", "-e", token, base]);
  } catch (error) {
    // git grep's own "not found"; anything else is a failure, and no answer.
    if (error.status === 1) return false;
    // Its own message, since git's holds the command and so the word.
    // eslint-disable-next-line preserve-caught-error -- the caught error's text says the word this must never say
    throw new Error(
      `git grep failed (exit ${error.status ?? "none"}) while asking what the repo had at ${base}`,
    );
  }
  // A word's ends are judged here: git takes an accented letter for a word's end.
  const whole = new RegExp(
    `(?<![\\p{L}\\p{N}])${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`,
    "iu",
  );
  const number = /^\p{N}+$/u.test(token);
  return lines.split("\n").some((line) => whole.test(number ? line.replace(BACKLOG_ID, " ") : line));
}

/**
 * Whether a file of a diff is a committed recording that passed the made-up test, read as `spec` names it (the
 * index, or a commit). Being in the recordings' folder is not enough: a note or a cut-off file there is guarded
 * like any other.
 */
function passedRecording(cwd, spec) {
  const seen = new Map();
  return (file) => {
    if (!file.startsWith(COMMITTED_FOLDER)) return false;
    if (!seen.has(file)) {
      let ok;
      try {
        const text = git(cwd, ["show", `${spec}:${file}`]);
        ok = isRecording(text) && allowed(JSON.parse(text), file);
      } catch {
        // Not there under that name, or not JSON: not a recording that passed.
        ok = false;
      }
      seen.set(file, ok);
    }
    return seen.get(file);
  };
}

/**
 * The lines that hold something only a recording says, as `{file, line, count}`. `known(token)` says whether the
 * repo had it before.
 */
export function leaks(lines, recorded, known, words = new Set()) {
  const asked = new Map();
  const ours = (token) => {
    if (LABEL_WORDS.includes(token) || plain(token).some((word) => words.has(word))) return true;
    if (!asked.has(token)) asked.set(token, known(token));
    return asked.get(token);
  };
  return lines.flatMap(({ file, line, text }) => {
    const count = [...addedTokens(compared(file, text))].filter(
      (token) => recorded.has(token) && !ours(token),
    ).length;
    return count ? [{ file, line, count }] : [];
  });
}

const wordList = () => {
  try {
    // Only an entry written small: a name has its capital.
    return new Set(
      readFileSync(WORD_LIST, "utf8")
        .split("\n")
        .filter((word) => word === word.toLowerCase()),
    );
  } catch {
    return new Set();
  }
};

/** The folder is never made here (`recordingsPlace`): a Mac without one has no recordings to guard. */
export function check(cwd, argv, dir = recordingsPlace()) {
  const recorded = recordedTokens(dir);
  if (!recorded.size) return [];
  const [mode, arg] = argv;
  let lines;
  let base = "HEAD";
  if (mode === "--staged") lines = stagedLines(cwd);
  else if (mode === "--message")
    lines = readFileSync(arg, "utf8")
      .split("\n")
      .flatMap((text, i) =>
        text.startsWith("#") || TRAILER.test(text) ? [] : [{ file: MESSAGE, line: i + 1, text }],
      );
  else if (mode === "--range") {
    base = arg.split("..")[0];
    const now = addedLines(
      git(cwd, ["diff", ...PLAIN, arg]),
      passedRecording(cwd, arg.split("..").pop() || "HEAD"),
    );
    lines = [
      ...now,
      ...passedLines(cwd, arg, now),
      ...git(cwd, ["log", "--format=%B", arg])
        .split("\n")
        .flatMap((text, i) => (TRAILER.test(text) ? [] : [{ file: RANGE_MESSAGE, line: i + 1, text }])),
    ];
  } else throw new Error("usage: checkLeak.mjs --staged | --message <file> | --range <base>..<tip>");
  let has = true;
  try {
    git(cwd, ["rev-parse", "--verify", "-q", base]);
  } catch {
    has = false;
  }
  // Each place with the hash of its line as it is: what a look is tied to.
  return leaks(lines, recorded, (token) => has && inRepo(cwd, base, token), wordList()).map((found) => ({
    ...found,
    hash: lineHash(found.file, lines.find((one) => one.file === found.file && one.line === found.line).text),
  }));
}

/** How a commit of the range says where its patch starts in `git log`'s lines: no patch line starts so. */
const COMMIT_MARK = "\x01commit ";

/**
 * The lines the range's commits added one by one and its two ends don't show: a line put in by one commit and
 * taken out by a later one is still published with the branch. Each is named by its commit. A merge is read by
 * what its own hand changed (git's remerge diff), never by all its other side brought. `now`: the lines the two
 * ends do show, which are named there and not again.
 */
function passedLines(cwd, range, now) {
  const seen = new Set(now.map(({ file, text }) => `${file}\0${text}`));
  const log = git(cwd, ["log", ...PLAIN, "-p", "--remerge-diff", `--format=${COMMIT_MARK}%H`, range]);
  const lines = [];
  for (const part of log.split(COMMIT_MARK).slice(1)) {
    const commit = part.slice(0, part.indexOf("\n"));
    for (const { file, line, text } of addedLines(part, passedRecording(cwd, commit))) {
      const key = `${file}\0${text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push({ file: `${file} at ${commit.slice(0, 9)}`, line, text });
    }
  }
  return lines;
}

/** Where the looks are written down: beside the recordings, for their owner only, never in the repo. */
export const LOOKED_FILE = "looked.json";

/** A place's line as it is, and where: a line moved to another file, or changed by a letter, is another line. */
export const lineHash = (file, text) =>
  createHash("sha256")
    .update(/^(the|a) commit message/.test(file) ? "a commit message" : file)
    .update("\0")
    .update(text)
    .digest("hex");

/** The looks written down, by line hash; none when nobody has looked. */
export function looks(dir) {
  const file = join(dir, LOOKED_FILE);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

/** The branch being checked: whoever works on it wrote its lines. */
const branchOf = (cwd) => {
  try {
    return git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"]).trim();
  } catch {
    return "";
  }
};

/**
 * What the guard found, in two: the places it refuses, and those someone else looked at and found a coincidence
 * (`noted`, each with who and when). A look by the branch being checked counts for nothing there.
 */
export function sifted(cwd, argv, dir = recordingsPlace()) {
  const found = check(cwd, argv, dir);
  if (!found.length) return { refused: [], noted: [] };
  const looked = looks(dir);
  const mine = branchOf(cwd);
  const passes = ({ hash }) => looked[hash] && looked[hash].by !== mine;
  return {
    refused: found.filter((one) => !passes(one)),
    noted: found.filter(passes).map((one) => ({ ...one, by: looked[one.hash].by, on: looked[one.hash].on })),
  };
}

/**
 * Writes down that `by` opened the refused place `place` ("<file>:<line>", as the guard prints it) and found a
 * coincidence. Refuses a place the guard doesn't name, and a look by the branch that is checked out: whoever
 * wrote a line is not the one to pass it.
 */
export function look(
  cwd,
  argv,
  place,
  by,
  dir = recordingsPlace(),
  today = new Date().toISOString().slice(0, 10),
) {
  if (!by?.trim()) throw new Error("say who looked: --by <who>");
  if (by === branchOf(cwd))
    throw new Error("whoever wrote a line is not the one to pass it: another session looks");
  const one = check(cwd, argv, dir).find(({ file, line }) => `${file}:${line}` === place);
  if (!one)
    throw new Error("the guard refuses no such place there: give it as the guard prints it, <file>:<line>");
  const file = join(dir, LOOKED_FILE);
  const all = { ...looks(dir), [one.hash]: { by, on: today } };
  writeFileSync(`${file}.part`, `${JSON.stringify(all, null, 2)}\n`, { mode: 0o600 });
  chmodSync(`${file}.part`, 0o600);
  renameSync(`${file}.part`, file);
  return one;
}

/**
 * The files a commit or a range adds or changes that are, byte for byte, a recording's, a display's or a filled
 * sheet's photo, or its note, kept on this Mac (`DISPLAY_PHOTOS_FOLDER`, `SHEETS_FOLDER`): a picture has no words for `check` to find.
 * A copy saved again in another form is not seen: the photos stay in their folder.
 */
export function photoLeaks(cwd, argv, dir = recordingsPlace()) {
  const folder = join(dir, DISPLAY_PHOTOS_FOLDER);
  // The gathered sets of pictures too (displaySets.mjs): theirs to their makers, never ours to publish.
  const sets = join(dir, "display-sets");
  const files = [
    ...(existsSync(dir) ? recordingPhotos(dir) : []).map((name) => join(dir, name)),
    ...photoNames(dir).map((name) => join(folder, name)),
    ...sheetNames(dir).map((name) => join(dir, SHEETS_FOLDER, name)),
    ...(existsSync(sets)
      ? readdirSync(sets, { recursive: true, withFileTypes: true })
          .filter((one) => one.isFile() && /\.(jpe?g|png|webp)$/i.test(one.name))
          .map((one) => join(one.parentPath, one.name))
      : []),
  ];
  const [mode, arg] = argv;
  if (!files.length || mode === "--message") return [];
  const kept = new Set(
    git(cwd, ["hash-object", "--", ...files])
      .split("\n")
      .filter(Boolean),
  );
  const raw = git(cwd, [
    "diff",
    "--raw",
    "--no-abbrev",
    "--no-renames",
    "-z",
    ...(mode === "--staged" ? ["--cached"] : [arg]),
  ]);
  const parts = raw.split("\0");
  const found = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const blob = parts[i].split(" ")[3];
    if (kept.has(blob)) found.push(parts[i + 1]);
  }
  if (mode !== "--range") return found;
  // And each commit on the way: a photo put in and taken out again is still published with the branch.
  const each = git(cwd, ["log", "--raw", "--no-abbrev", "--no-renames", "-m", "--format=", arg]);
  for (const row of each.split("\n")) {
    if (!row.startsWith(":")) continue;
    const [facts, path] = row.split("\t");
    if (kept.has(facts.split(" ")[3]) && !found.includes(path)) found.push(path);
  }
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--looked");
  if (at >= 0) {
    try {
      const by = args.includes("--by") ? args[args.indexOf("--by") + 1] : "";
      look(process.cwd(), args.slice(0, at), args[at + 1], by);
      console.log("written down: the guard will say that place as a note, until its line changes");
      process.exit(0);
    } catch (error) {
      console.error(String(error.message ?? error));
      process.exit(64);
    }
  }
  let found;
  try {
    const { refused, noted } = sifted(process.cwd(), args);
    found = refused;
    for (const { file, line, by, on } of noted)
      console.error(
        `caretook hooks: noted: ${file}:${line} says a word a recording says too; ${by} looked on ${on}: a coincidence`,
      );
  } catch (error) {
    console.error(String(error.message ?? error));
    process.exit(64);
  }
  for (const { file, line, count } of found)
    console.error(
      `caretook hooks: refused: ${file}:${line} holds ${count} word${count === 1 ? "" : "s"} or number${count === 1 ? "" : "s"} that a scan recording on this Mac says`,
    );
  let photos;
  try {
    photos = photoLeaks(process.cwd(), process.argv.slice(2));
  } catch (error) {
    console.error(String(error.message ?? error));
    process.exit(64);
  }
  for (const file of photos)
    console.error(
      `caretook hooks: refused: ${file} is a display's or a filled sheet's photo, or its note, kept on this Mac`,
    );
  if (photos.length) process.exit(1);
  if (found.length) {
    console.error(
      "  Nothing from a real label goes into a commit: write made-up text there (docs/domain/scan-recordings.md).\n" +
        "  A made-up line that only happens to say a label's word: another session opens it, then --looked <file:line> --by <who>.",
    );
    process.exit(1);
  }
}
