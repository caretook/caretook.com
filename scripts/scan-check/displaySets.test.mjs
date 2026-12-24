import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { MODEL_KIND } from "./displayModel.mjs";
import {
  DISPLAY_SETS_FOLDER,
  fetchSet,
  readSet,
  reportReader,
  reportSet,
  sendSet,
  setFolder,
} from "./displaySets.mjs";

// Made-up bytes stand for a picture, and a stand-in for the phone: its folders are a map of names to bytes.
const A = "0f8fad5b-d9cb-469f-a165-70867728950e";
const B = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const made = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), "display-sets-"));
  made.push(dir);
  return dir;
};
const SETS_ON_PHONE = "Library/Application Support/display-try/picture-sets";

const GUARDED = { "com.apple.metadata:com_apple_backup_excludeItem": "com.apple.MobileBackup" };

/** `folders`: each folder's owner and marks as the phone's list gives them; the app's own and guarded if unsaid. */
function phoneWith(files = {}, folders = {}) {
  const held = { ...files };
  const value = (args, flag) => args[args.indexOf(flag) + 1];
  const run = (_command, args) => {
    const out = value(args, "--json-output");
    if (args.includes("files")) {
      const folder = value(args, "--subdirectory");
      const names = new Map();
      for (const path of Object.keys(held)) {
        if (!path.startsWith(`${folder}/`)) continue;
        const [name, ...deeper] = path.slice(folder.length + 1).split("/");
        names.set(name, deeper.length > 0);
      }
      const listed = [...names].map(([name, isDirectory]) => ({
        name,
        resources: { isDirectory },
        metadata: folders[`${folder}/${name}`] ?? { ownerUid: 501, extendedAttributes: GUARDED },
      }));
      writeFileSync(out, JSON.stringify({ result: { files: listed } }));
      return { status: 0 };
    }
    if (args.includes("to")) held[value(args, "--destination")] = readFileSync(value(args, "--source"));
    else if (args.includes("from"))
      writeFileSync(value(args, "--destination"), held[value(args, "--source")]);
    return { status: 0 };
  };
  return { run, held };
}

function aSet(dir) {
  const folder = setFolder(dir, "tuning");
  mkdirSync(folder, { recursive: true });
  for (const id of [A, B]) {
    writeFileSync(join(folder, `${id}.jpg`), Buffer.from([1, 2, 3]));
    writeFileSync(join(folder, `${id}.json`), JSON.stringify({ device: "cuff", real: true }));
  }
  writeFileSync(join(folder, "truth.json"), JSON.stringify({ [A]: { numbers: ["120", "80", "72"] } }));
  return folder;
}

test("a set is one the label check has a button for, in its own folder", () => {
  expect(setFolder("/x", "tuning")).toBe(join("/x", DISPLAY_SETS_FOLDER, "tuning"));
  expect(() => setFolder("/x", "../photos")).toThrow("no such set");
});

test("sending copies what the phone lacks, a picture only with its note", () => {
  const dir = temp();
  const folder = aSet(dir);
  writeFileSync(join(folder, "0b0e1f0a-1111-4222-8333-444455556666.jpg"), Buffer.from([9]));
  const phone = phoneWith({ [`${SETS_ON_PHONE}/tuning/${A}.jpg`]: Buffer.from([1, 2, 3]) });
  expect(sendSet(phone.run, { id: "p" }, dir, "tuning")).toEqual({ pictures: 2, sent: 3, onPhone: 4 });
  expect(Object.keys(phone.held).sort()).toEqual(
    [`${A}.jpg`, `${A}.json`, `${B}.jpg`, `${B}.json`].map((name) => `${SETS_ON_PHONE}/tuning/${name}`),
  );
  expect(sendSet(phone.run, { id: "p" }, dir, "tuning").sent).toBe(0);
  expect(sendSet(phone.run, { id: "p" }, dir, "tuning").onPhone).toBe(4);
});

test("nothing is sent unless the app made the set's folder and guards it", () => {
  const dir = temp();
  aSet(dir);
  const one = { [`${SETS_ON_PHONE}/tuning/${A}.jpg`]: Buffer.from([1, 2, 3]) };
  // No folder yet; a folder the Mac's copy made (root's); the app's own but not kept out of the backups.
  const none = phoneWith();
  expect(() => sendSet(none.run, { id: "p" }, dir, "tuning")).toThrow("isn't there yet");
  const roots = phoneWith(one, { [`${SETS_ON_PHONE}/tuning`]: { ownerUid: 0, extendedAttributes: {} } });
  expect(() => sendSet(roots.run, { id: "p" }, dir, "tuning")).toThrow("isn't the app's own");
  const open = phoneWith(one, { [`${SETS_ON_PHONE}/tuning`]: { ownerUid: 501, extendedAttributes: {} } });
  expect(() => sendSet(open.run, { id: "p" }, dir, "tuning")).toThrow("stay out of the backups");
  for (const phone of [none, roots, open]) expect(Object.keys(phone.held).length).toBeLessThanOrEqual(1);
});

test("the answers are fetched and scored, and another reader's digits by the same cuts", () => {
  const dir = temp();
  const folder = aSet(dir);
  const good = "120\n80\n72";
  const answers = {
    kind: MODEL_KIND,
    runs: [],
    kindRuns: [],
    listRuns: [{ text: good }, { text: good }, { text: good }],
  };
  const phone = phoneWith({
    [`${SETS_ON_PHONE}/tuning/${A}.jpg`]: Buffer.from([1]),
    [`${SETS_ON_PHONE}/tuning/${A}.model.json`]: Buffer.from(JSON.stringify(answers)),
  });
  expect(fetchSet(phoneWith().run, { id: "p" }, dir, "tuning", temp())).toEqual({ answers: null });
  expect(fetchSet(phone.run, { id: "p" }, dir, "tuning", temp())).toEqual({ answers: 1 });
  const { photos, truth } = readSet(dir, "tuning");
  expect(photos.map((photo) => [photo.group, Boolean(photo.model)])).toEqual([
    ["cuff tuning", true],
    ["cuff tuning", false],
  ]);
  expect(Object.keys(truth)).toEqual([A]);
  const said = reportSet(dir, "tuning");
  expect(said).toContain("tuning: 2 pictures, 1 with their numbers said, 1 with the phone's answers");
  expect(said).toContain("one and right 3, ONE CUT AND WRONG 0");
  mkdirSync(join(folder, "readers"));
  writeFileSync(join(folder, "readers", "some-reader.json"), JSON.stringify({ [A]: ["1 2 8 8 0 7 2"] }));
  expect(reportReader(dir, "tuning", "some-reader")).toContain("some-reader on tuning");
  expect(reportReader(dir, "tuning", "some-reader")).toContain("ONE CUT AND WRONG 1");
  expect(() => reportReader(dir, "tuning", "none")).toThrow("no answers of none");
  expect(() => reportReader(dir, "tuning", "../x")).toThrow("small letters");
});
