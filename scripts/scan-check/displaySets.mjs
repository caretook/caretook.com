#!/usr/bin/env node
// Sets of pictures of displays, apart from the photos the person kept: gathered on this Mac in the private folder
// (never committed), sent over to the label check beside the kept photos, read there by the phone's own model
// (a button a set, routes/dev/scan-check/displayModelLook.tsx), and its answers fetched back and scored here.
// A set's folder holds what a kept photo has: <id>.jpg, its note <id>.json ({kind, device, real}), and truth.json
// as `pnpm scan:read-displays` keeps it. Nothing is deleted, here or on the phone.
//
//   pnpm scan:display-sets --send <set>    (copies what the phone lacks)
//   pnpm scan:display-sets --fetch <set>   (the answers, always again)
//   pnpm scan:display-sets --score <set>   (counts only)
//   pnpm scan:display-sets --score <set> --reader <name>
//       (any other reader of digits: its answers in the set's readers/<name>.json, {"<id>": ["what it read", …]},
//        one text a run, scored by the same cuts)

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
import { SETS, SETS_FOLDER } from "../../apps/web/app/routes/dev/scan-check/displayTryNames.ts";
import {
  connectedPhone,
  copyFromPhone,
  copyToPhone,
  filesOnPhone,
  folderOnPhone,
  runQuiet,
} from "./device.mjs";
import { MODEL_KIND, reportList, reportModel, scoreList, scoreModel } from "./displayModel.mjs";
import { listAnswers, reportNamed, scoreNamed } from "./displayNamer.mjs";
import { isModelName, isPhotoName, recordingsDir, withTempDir } from "./recordingsDir.mjs";

/** The sets' place in the private folder. */
export const DISPLAY_SETS_FOLDER = "display-sets";
const TRUTH_FILE = "truth.json";

/** A set's folder here; only a set the label check has a button for. */
export function setFolder(dir, set) {
  if (!SETS.includes(set)) throw new Error(`no such set: one of ${SETS.join(", ")}`);
  return join(dir, DISPLAY_SETS_FOLDER, set);
}

/** The app's own user on the phone: who must own a set's folder. */
const APP_OWNER = 501;
const phoneFolder = (set) => `Library/Application Support/${SETS_FOLDER}/${set}`;
const namesIn = (folder) => (existsSync(folder) ? readdirSync(folder).filter(isPhotoName).sort() : []);

/** Copies a set's pictures and notes to the phone, the ones it lacks. Says how many went and how many it has. */
export function sendSet(run, phone, dir, set) {
  const folder = setFolder(dir, set);
  const mine = namesIn(folder).filter((name) => !isModelName(name) && !name.endsWith(".original.jpg"));
  const ids = mine.filter((name) => name.endsWith(".jpg")).map((name) => name.slice(0, 36));
  const whole = mine.filter(
    (name) => ids.includes(name.slice(0, 36)) && mine.includes(`${name.slice(0, 36)}.json`),
  );
  // Only into a folder the APP made and guards: a folder this copy made would be root's on the phone, and the
  // app could neither keep it out of the backups nor write its answers there.
  let made = null;
  try {
    made = folderOnPhone(run, phone, phoneFolder(set));
  } catch {
    // The phone lists nothing for a parent that isn't there either: as no folder.
  }
  if (!made || made.owner !== APP_OWNER || !made.excluded)
    throw new Error(
      `${set}: nothing sent. The set's folder on the phone ${
        !made
          ? "isn't there yet"
          : made.owner !== APP_OWNER
            ? "isn't the app's own"
            : "isn't marked to stay out of the backups"
      }: open Label check's display try once (the app makes and guards the folder), then send again.`,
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
  return { pictures: whole.length / 2, sent, onPhone: whole.filter((name) => now.includes(name)).length };
}

/** Fetches the phone's answers for a set, each time again. Says how many came. */
export function fetchSet(run, phone, dir, set, temp) {
  const folder = setFolder(dir, set);
  const listed = filesOnPhone(run, phone, phoneFolder(set));
  if (!listed) return { answers: null };
  let answers = 0;
  for (const name of listed.filter((one) => isPhotoName(one) && isModelName(one))) {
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

const json = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
};

/** A set's pictures as the scorers take them, and its truth. */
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
      group: note?.device ? `${note.device} ${set}` : "unknown",
      model: model?.kind === MODEL_KIND && Array.isArray(model.runs) ? model : undefined,
    };
  });
  return { photos, truth: json(join(folder, TRUTH_FILE)) ?? {} };
}

/** The lines of a set's score: how many pictures, how many with their numbers said and with answers; then counts. */
export function reportSet(dir, set) {
  const { photos, truth } = readSet(dir, set);
  return [
    `${set}: ${photos.length} pictures, ${photos.filter((photo) => truth[photo.id]).length} with their numbers said, ` +
      `${photos.filter((photo) => photo.model).length} with the phone's answers`,
    reportModel(scoreModel(photos, truth)),
    reportList(scoreList(photos, truth)),
    reportNamed(scoreNamed(photos, truth), "named from the labelled rows"),
    reportNamed(scoreNamed(photos, truth, listAnswers), "named from the plain list"),
  ].join("\n");
}

/** Another reader's score on a set, by the same cuts: its answers are `readers/<name>.json` in the set's folder. */
export function reportReader(dir, set, name) {
  if (!/^[a-z0-9-]+$/.test(name ?? ""))
    throw new Error("a reader's name is small letters, digits and hyphens");
  const said = json(join(setFolder(dir, set), "readers", `${name}.json`));
  if (!said) throw new Error(`no answers of ${name} for ${set}: readers/${name}.json in the set's folder`);
  const { photos, truth } = readSet(dir, set);
  const runsOf = (photo) =>
    Array.isArray(said[photo.id]) ? said[photo.id].map((text) => ({ text })) : undefined;
  const answers = (photo) => (Array.isArray(said[photo.id]) ? said[photo.id] : []);
  return [
    reportList(scoreList(photos, truth, runsOf), `${name} on ${set}`),
    reportNamed(scoreNamed(photos, truth, answers), `${name} on ${set}, named`),
  ].join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [mode, set, more, reader] = process.argv.slice(2);
  try {
    const dir = recordingsDir();
    if (mode === "--score" && more === "--reader") console.log(reportReader(dir, set, reader));
    else if (mode === "--score") console.log(reportSet(dir, set));
    else if (mode === "--send") {
      const { pictures, sent, onPhone } = sendSet(runQuiet, connectedPhone(runQuiet), dir, set);
      console.log(
        `${set}: ${pictures} pictures here, ${sent} files sent, ${onPhone} of ${pictures * 2} files on the phone by its own list`,
      );
    } else if (mode === "--fetch") {
      const phone = connectedPhone(runQuiet);
      await withTempDir(dir, (temp) => {
        const { answers } = fetchSet(runQuiet, phone, dir, set, temp);
        console.log(
          answers === null ? `${set}: no such folder on the phone yet` : `${set}: ${answers} answers fetched`,
        );
      });
    } else throw new Error("usage: --send <set> | --fetch <set> | --score <set>");
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
