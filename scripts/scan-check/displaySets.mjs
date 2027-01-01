#!/usr/bin/env node
// Sets of pictures of device displays, scored by the app's own reader: gathered on this Mac in the private
// recordings folder (never committed), sent over to the label check, read there by the app's own plugin as the
// app asks it (a button a set, apps/web/app/routes/dev/scan-check/displaySetRead.tsx), and the answers fetched
// back and named here by the app's own rules (packages/data/src/domain/scan/displayNamer.ts). A set's folder
// holds <id>.jpg, its note <id>.json ({device, real, sideways?}) and truth.json ({"<id>": {numbers: [...], unit?}}, the
// numbers in the device's screen order). Counts only are printed, never a number read. Nothing is deleted, here
// or on the phone.
//
//   pnpm scan:display-sets --send <set>    (copies what the phone lacks)
//   pnpm scan:display-sets --fetch <set>   (the answers, always again)
//   pnpm scan:display-sets --score <set>   (counts only)
//   --phone "<name>" with either of the first two, when more than one iPhone is in reach
//
// The same send and fetch serve the sets of MADE-UP pages (`pages` names them all: `page-sets/` and `text-sets/` here, any
// `<name>.jpg` or `.png`) that the label check reads with the app's still reader: `--fetch` brings each page's
// whole answer back as `<name>.text.json` (cut to the app's size) and `<name>.full.text.json` (as the picture is), and Apple's reader of documents leaves `<name>.doc.json` (tables as cells). They have no score here.
//
// And the set `sheets`: photos of printed sheets filled in by hand (`sheet-sets/sheets/`, `<id>.jpg` with its note
// `<id>.json`), read by the phone's own model (`<id>.sheet.json`) and by the still reader. No score here either.
// The set `cuts` is the same of single places of a sheet, cut out on this Mac (`sheet-sets/cuts/`, scripts/scan-check/sheetTry).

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
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ANSWER_FILES,
  DISPLAY_ANSWERS_KIND,
  DISPLAY_SET_NAMES,
  DISPLAY_SETS,
  GUIDE_SET,
  GUIDE_SET_NAME,
  LIVE_SET,
  LIVE_SET_NAME,
  CUT_SET,
  CUT_SET_NAME,
  SHEET_SET,
  SHEET_SET_NAME,
  TEXT_SET_NAMES,
  TEXT_SETS,
  TEXT_SETS_ALL,
} from "../../apps/web/app/routes/dev/scan-check/displaySetNames.ts";
import {
  DISPLAY_ASKS,
  DISPLAY_FIELDS,
  displayKind,
  nameDisplay,
  thirdListOwed,
} from "../../packages/data/src/domain/scan/displayNamer.ts";
import {
  connectedPhone,
  copyFromPhone,
  copyToPhone,
  filesOnPhone,
  folderOnPhone,
  phoneArg,
  runQuiet,
} from "./device.mjs";
import { isModelName, isPhotoName, recordingsDir, withTempDir } from "./recordingsDir.mjs";

const TRUTH_FILE = "truth.json";
/** The card's bar: the numbers show within this many seconds of the photo. */
export const SECONDS_BAR = 10;

/** The sheets, or the cuts the Mac made of them: pictures with a note each, answers in the same files. */
const isSheets = (set) => set === SHEET_SET_NAME || set === CUT_SET_NAME;
const isLive = (set) => set === LIVE_SET_NAME;
const isGuide = (set) => set === GUIDE_SET_NAME;
/** A set with plain names and no score here: made-up pages, the sheets, or the live view's stills. */
const isText = (set) => TEXT_SET_NAMES.includes(set) || isSheets(set) || isLive(set) || isGuide(set);
const known = (set) => {
  if (set === CUT_SET_NAME) return CUT_SET;
  if (isSheets(set)) return SHEET_SET;
  if (isLive(set)) return LIVE_SET;
  if (isGuide(set)) return GUIDE_SET;
  if (isText(set)) return TEXT_SETS[set];
  if (!DISPLAY_SET_NAMES.includes(set))
    throw new Error(
      `no such set: one of ${[...DISPLAY_SET_NAMES, ...TEXT_SET_NAMES, SHEET_SET_NAME, CUT_SET_NAME, LIVE_SET_NAME, GUIDE_SET_NAME].join(", ")}`,
    );
  return DISPLAY_SETS[set];
};
/** A made-up page's picture, and the still reader's answer for one. */
const isPageName = (name) => /^[A-Za-z0-9-]{1,64}\.(jpg|png)$/.test(name);
// The answer files' names are the one list the phone's side keeps too (`ANSWER_FILES`).
const TEXT_NAME = new RegExp(
  `^[A-Za-z0-9-]{1,64}\\.(${ANSWER_FILES.map((name) => name.replace(".", "\\.")).join("|")})\\.json$`,
);
const isTextName = (name) => TEXT_NAME.test(name);
/** A still the label check took from its live view: the one picture that is fetched, since it is made there. */
const isLiveName = (name) => /^live-[0-9]{1,15}\.jpg$/.test(name);
/** What the camera guide kept of a photo: the still whole and in its two cuts, and what was read. */
const isGuideName = (name) => /^g-[0-9]{1,15}(-(whole|wide|tight)\.jpg|\.model\.json)$/.test(name);
/** A sheet's note: its picture's name with `.json`, never an answers file or the truth. */
const isNoteOf = (pages) => (name) =>
  name.endsWith(".json") && pages.some((page) => page.replace(/\.(jpg|png)$/, ".json") === name);

/** A set's folder here; only a set the label check has a button for. */
export const setFolder = (dir, set) => join(dir, known(set).mac);

/** The app's own user on the phone: who must own a set's folder. */
const APP_OWNER = 501;
const phoneFolder = (set) => `Library/Application Support/${known(set).phone}`;
const namesIn = (folder) => (existsSync(folder) ? readdirSync(folder).filter(isPhotoName).sort() : []);

/**
 * Whether the phone has `folder`, asked from the container's top down, so that every listing is of a folder
 * that is there: a throw here is the phone not answering, never a folder missing.
 */
function reached(run, phone, folder) {
  const parts = folder.split("/");
  for (let depth = 2; depth <= parts.length; depth += 1)
    if (filesOnPhone(run, phone, parts.slice(0, depth).join("/")) === null) return false;
  return true;
}

/** Copies a set's pictures and notes to the phone, the ones it lacks. Says how many went and how many it has. */
export function sendSet(run, phone, dir, set) {
  if (!known(set).sent) throw new Error(`${set} is the phone's own photos: there is nothing to send`);
  const folder = setFolder(dir, set);
  const mine = namesIn(folder).filter((name) => !isModelName(name) && !name.endsWith(".original.jpg"));
  const ids = mine.filter((name) => name.endsWith(".jpg")).map((name) => name.slice(0, 36));
  const here = isText(set) && existsSync(folder) ? readdirSync(folder).sort() : [];
  const pages = here.filter(isPageName);
  const whole = isText(set)
    ? [...pages, ...(isSheets(set) ? here.filter(isNoteOf(pages)) : [])]
    : mine.filter((name) => ids.includes(name.slice(0, 36)) && mine.includes(`${name.slice(0, 36)}.json`));
  // Only into a folder the APP made and guards: a folder this copy made would be root's on the phone, and the
  // app could neither keep it out of the backups nor write its answers there.
  let made = null;
  try {
    made = folderOnPhone(run, phone, phoneFolder(set));
  } catch (error) {
    // The phone lists nothing for a parent that isn't there either: no folder, when the phone says so of the
    // folders above; a phone that doesn't answer there either is said as that, never as a missing folder.
    if (reached(run, phone, phoneFolder(set))) throw error;
  }
  if (!made || made.owner !== APP_OWNER || !made.excluded)
    throw new Error(
      `${set}: nothing sent. The set's folder on the phone ${
        !made
          ? "isn't there yet"
          : made.owner !== APP_OWNER
            ? "isn't the app's own"
            : "isn't marked to stay out of the backups"
      }: in Label check's display try, tap the set's button once (the app makes and guards the folder), then send again.`,
    );
  const there = new Set(filesOnPhone(run, phone, phoneFolder(set)) ?? []);
  let sent = 0;
  for (const name of whole) {
    if (there.has(name)) continue;
    copyToPhone(run, phone, join(folder, name), `${phoneFolder(set)}/${name}`);
    sent += 1;
  }
  // By the phone's own list, never by a tap: what the folder holds now.
  const now = filesOnPhone(run, phone, phoneFolder(set)) ?? [];
  return {
    pictures: isText(set) ? pages.length : whole.length / 2,
    // What the set holds to send: a sheet with no note is one file, not two.
    files: whole.length,
    sent,
    onPhone: whole.filter((name) => now.includes(name)).length,
  };
}

/** Fetches the phone's answers for a set, each time again. Says how many came. */
export function fetchSet(run, phone, dir, set, temp) {
  const folder = setFolder(dir, set);
  let listed = null;
  try {
    listed = filesOnPhone(run, phone, phoneFolder(set));
  } catch (error) {
    // As in the send: a folder whose parent isn't there either is no folder; a silent phone is said as that.
    if (reached(run, phone, phoneFolder(set))) throw error;
  }
  if (!listed) return { answers: null };
  let answers = 0;
  const wanted = isGuide(set)
    ? isGuideName
    : isLive(set)
      ? isLiveName
      : isText(set)
        ? isTextName
        : (one) => isPhotoName(one) && isModelName(one);
  for (const name of listed.filter(wanted)) {
    const file = join(temp, name);
    copyFromPhone(run, phone, `${phoneFolder(set)}/${name}`, file);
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

/** A file's JSON; nothing when the file isn't there. One that is there and can't be read is an error, by name. */
const json = (file) => {
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new Error(
      `${basename(file)} can't be read as JSON: nothing scored. Mend or remove it, then score again.`,
    );
  }
};

/** A set's pictures (each with its note's device, whether it is a real device, and the model's answers) and its truth. */
export function readSet(dir, set) {
  const folder = setFolder(dir, set);
  const ids = namesIn(folder)
    .filter((name) => name.endsWith(".jpg") && !name.endsWith(".original.jpg"))
    .map((name) => name.slice(0, 36));
  const photos = ids.map((id) => {
    const note = json(join(folder, `${id}.json`));
    const model = json(join(folder, `${id}.model.json`));
    return {
      id,
      device: typeof note?.device === "string" ? note.device : "unknown",
      real: note?.real !== false,
      sideways: note?.sideways === true,
      model: model?.kind === DISPLAY_ANSWERS_KIND && Array.isArray(model.listRuns) ? model : undefined,
    };
  });
  return { photos, truth: json(join(folder, TRUTH_FILE)) ?? {} };
}

const texts = (runs) => runs.map((run) => (typeof run?.text === "string" ? run.text : null));

/**
 * The asks the app makes of a photo, of the ones a set's read kept: the kind once, the list twice, and a third
 * time only where the app's own rule owes one (`thirdListOwed`, by the device the photo shows).
 */
export function appAsks(model, device) {
  const kinds = Array.isArray(model.kindRuns) ? model.kindRuns : [];
  const two = model.listRuns.slice(0, DISPLAY_ASKS.list);
  const third = DISPLAY_FIELDS[device] ? thirdListOwed(device, texts(two)) : true;
  return {
    kindRuns: kinds.slice(0, DISPLAY_ASKS.kind),
    listRuns: model.listRuns.slice(0, third ? DISPLAY_ASKS.most : DISPLAY_ASKS.list),
  };
}

const emptyGroup = () => ({
  pictures: 0,
  answered: 0,
  scored: 0,
  photo: { whole: 0, marked: 0, partly: 0, anyWrong: 0, nothing: 0 },
  numbers: { right: 0, wrong: 0, markedRight: 0, markedWrong: 0, empty: 0 },
  unit: { right: 0, wrong: 0 },
  kind: { right: 0, wrong: 0, none: 0 },
  slow: 0,
  seconds: [],
});

/**
 * The counts, per group (a kind of device; pictures of one that aren't a real device apart, and those whose
 * note says the screen lies sideways). Per number the
 * display shows: `right` (given as sure, and right), `wrong` (GIVEN AS SURE AND WRONG: a wrong number, or one
 * where the display shows none), `markedRight` and `markedWrong` (given with a mark to look at), `empty` (left
 * to the person). Per picture: `whole` (every number sure and right), `marked` (every number right, some or
 * all with a mark to look at), `partly` (some right, none wrong),
 * `anyWrong`, `nothing`. A number given in the wrong unit counts as wrong, beside `unit`'s own count. `kind`: what the app's kind ask settles against the note's device (`none`: left to the
 * person). `slow`: pictures whose asks, as the app makes them, sum to over the bar's seconds.
 */
export function scoreSet(photos, truth) {
  const groups = {};
  for (const photo of photos) {
    const name = `${photo.device}${photo.real ? "" : ", a picture of one"}${photo.sideways ? ", sideways" : ""}`;
    const group = (groups[name] ??= emptyGroup());
    group.pictures += 1;
    if (!photo.model) continue;
    group.answered += 1;
    const { kindRuns, listRuns } = appAsks(photo.model, photo.device);
    const said = displayKind(texts(kindRuns));
    group.kind[said === null ? "none" : said === photo.device ? "right" : "wrong"] += 1;
    const took = [...kindRuns, ...listRuns].map((run) => run?.seconds);
    if (took.length > 0 && took.every((one) => typeof one === "number")) {
      const sum = took.reduce((a, b) => a + b, 0);
      group.seconds.push(sum);
      if (sum > SECONDS_BAR) group.slow += 1;
    }
    const shown = truth[photo.id];
    const fields = DISPLAY_FIELDS[photo.device];
    if (!shown || !Array.isArray(shown.numbers) || !fields) continue;
    group.scored += 1;
    const named = nameDisplay(photo.device, texts(listRuns));
    // A number in the wrong unit is a wrong number: the app would save it converted by that unit.
    const unitWrong = !!(shown.unit && named.unit && named.unit !== shown.unit);
    let [right, wrong, markedRight] = [0, 0, 0];
    fields.forEach((field, at) => {
      const is = shown.numbers[at] === undefined ? undefined : Number(shown.numbers[at]);
      const value = named.values[field];
      const marked = named.look.includes(field);
      const same = value === is && !unitWrong;
      if (value === undefined) group.numbers.empty += is === undefined ? 0 : 1;
      else if (marked) {
        group.numbers[same ? "markedRight" : "markedWrong"] += 1;
        markedRight += same ? 1 : 0;
      } else if (same) right += 1;
      else wrong += 1;
    });
    group.numbers.right += right;
    group.numbers.wrong += wrong;
    const all = shown.numbers.length;
    const kind = wrong
      ? "anyWrong"
      : right === all && all > 0
        ? "whole"
        : right + markedRight === all && all > 0
          ? "marked"
          : right
            ? "partly"
            : "nothing";
    group.photo[kind] += 1;
    if (shown.unit && named.unit) group.unit[named.unit === shown.unit ? "right" : "wrong"] += 1;
  }
  return groups;
}

const middle = (seconds) => {
  const sorted = [...seconds].sort((a, b) => a - b);
  return sorted.length ? Math.round(sorted[Math.floor(sorted.length / 2)] * 10) / 10 : null;
};

/** The lines of a set's score: counts only, the dangerous one in capitals. */
export function reportSet(dir, set) {
  const { photos, truth } = readSet(dir, set);
  const groups = scoreSet(photos, truth);
  const lines = [
    `${set}: ${photos.length} pictures, ${photos.filter((photo) => truth[photo.id]).length} with their numbers said, ` +
      `${photos.filter((photo) => photo.model).length} with the phone's answers`,
  ];
  for (const name of Object.keys(groups).sort()) {
    const group = groups[name];
    const time = middle(group.seconds);
    lines.push(
      `  ${name}: ${group.pictures} pictures, ${group.answered} answered, ${group.scored} scored. ` +
        `Whole and right ${group.photo.whole} of ${group.scored}, all right with a mark to look at ${group.photo.marked}, ` +
        `partly right and none wrong ${group.photo.partly}, ` +
        `ANY SURE AND WRONG ${group.photo.anyWrong}, nothing ${group.photo.nothing}. ` +
        `Numbers: sure and right ${group.numbers.right}, SURE AND WRONG ${group.numbers.wrong}, ` +
        `marked to look at and right ${group.numbers.markedRight}, marked and wrong ${group.numbers.markedWrong}, ` +
        `left empty ${group.numbers.empty}` +
        (group.unit.right + group.unit.wrong
          ? `; unit right ${group.unit.right}, wrong ${group.unit.wrong}`
          : "") +
        `. Kind right ${group.kind.right}, WRONG ${group.kind.wrong}, left to the person ${group.kind.none}. ` +
        (time === null
          ? "No times."
          : `Over ${SECONDS_BAR} s: ${group.slow} of ${group.seconds.length}; the middle one ${time} s.`),
    );
  }
  return lines.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { wanted, args } = phoneArg(process.argv.slice(2));
    const [mode, set] = args;
    const dir = recordingsDir();
    if (set === TEXT_SETS_ALL && mode !== "--score") {
      const phone = connectedPhone(runQuiet, wanted);
      for (const one of TEXT_SET_NAMES) {
        try {
          if (mode === "--send") {
            const { pictures, sent, onPhone } = sendSet(runQuiet, phone, dir, one);
            console.log(
              `${one}: ${pictures} pages here, ${sent} sent, ${onPhone} on the phone by its own list`,
            );
          } else if (mode === "--fetch") {
            await withTempDir(dir, (temp) => {
              const { answers } = fetchSet(runQuiet, phone, dir, one, temp);
              console.log(
                answers === null
                  ? `${one}: no such folder on the phone yet`
                  : `${one}: ${answers} answers fetched`,
              );
            });
          } else
            throw new Error(
              'usage: --send <set> | --fetch <set> | --score <set>, with --phone "<name>" when two are in reach',
            );
        } catch (error) {
          console.error(error.message);
          process.exitCode = 1;
        }
      }
    } else if (mode === "--score") {
      if (isText(set)) throw new Error(`${set} is a set of pages: its answers are fetched, not scored here`);
      console.log(reportSet(dir, set));
    } else if (mode === "--send") {
      const { pictures, files, sent, onPhone } = sendSet(
        runQuiet,
        connectedPhone(runQuiet, wanted),
        dir,
        set,
      );
      console.log(
        `${set}: ${pictures} pictures here, ${sent} files sent, ${onPhone} of ${files} files on the phone by its own list`,
      );
    } else if (mode === "--fetch") {
      const phone = connectedPhone(runQuiet, wanted);
      known(set);
      await withTempDir(dir, (temp) => {
        const { answers } = fetchSet(runQuiet, phone, dir, set, temp);
        console.log(
          answers === null ? `${set}: no such folder on the phone yet` : `${set}: ${answers} answers fetched`,
        );
      });
    } else
      throw new Error(
        'usage: --send <set> | --fetch <set> | --score <set>, with --phone "<name>" when two are in reach',
      );
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
