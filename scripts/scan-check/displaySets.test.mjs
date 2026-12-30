import { readdirSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { fetchSet, readSet, reportSet, scoreSet, sendSet, setFolder } from "./displaySets.mjs";

// Made-up bytes stand for a picture, made-up answers for the model's, and a stand-in for the phone: its folders
// are a map of names to bytes.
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
const ON_PHONE = "Library/Application Support/display-try/picture-sets";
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

const answers = (kinds, lists, seconds = 1) => ({
  kind: "caretook-display-model",
  kindRuns: kinds.map((text) => ({ text, seconds })),
  listRuns: lists.map((text) => (text === null ? { failed: true, seconds } : { text, seconds })),
});
const photo = (id, device, model, real = true) => ({ id, device, real, model });

test("a set is one the label check has a button for, in its own folder", () => {
  expect(setFolder("/x", "unseen")).toBe(join("/x", "display-sets", "unseen"));
  expect(setFolder("/x", "own")).toBe(join("/x", "display-photos"));
  expect(() => setFolder("/x", "../photos")).toThrow("no such set");
});

test("sending copies what the phone lacks, a picture only with its note, and never an answers file", () => {
  const dir = temp();
  const folder = aSet(dir);
  writeFileSync(join(folder, "0b0e1f0a-1111-4222-8333-444455556666.jpg"), Buffer.from([9]));
  writeFileSync(join(folder, `${A}.model.json`), JSON.stringify(answers(["cuff"], ["120"])));
  const phone = phoneWith({ [`${ON_PHONE}/tuning/${A}.jpg`]: Buffer.from([1, 2, 3]) });
  expect(sendSet(phone.run, { id: "p" }, dir, "tuning")).toEqual({
    pictures: 2,
    files: 4,
    sent: 3,
    onPhone: 4,
  });
  expect(Object.keys(phone.held).sort()).toEqual(
    [`${A}.jpg`, `${A}.json`, `${B}.jpg`, `${B}.json`].map((name) => `${ON_PHONE}/tuning/${name}`),
  );
  expect(sendSet(phone.run, { id: "p" }, dir, "tuning").sent).toBe(0);
  // The photos the person took on the phone are never sent back to it.
  expect(() => sendSet(phone.run, { id: "p" }, dir, "own")).toThrow("nothing to send");
});

test("nothing is sent unless the app made the set's folder and guards it", () => {
  const dir = temp();
  aSet(dir);
  const one = { [`${ON_PHONE}/tuning/${A}.jpg`]: Buffer.from([1, 2, 3]) };
  const none = phoneWith();
  expect(() => sendSet(none.run, { id: "p" }, dir, "tuning")).toThrow("isn't there yet");
  const roots = phoneWith(one, { [`${ON_PHONE}/tuning`]: { ownerUid: 0, extendedAttributes: {} } });
  expect(() => sendSet(roots.run, { id: "p" }, dir, "tuning")).toThrow("isn't the app's own");
  const open = phoneWith(one, { [`${ON_PHONE}/tuning`]: { ownerUid: 501, extendedAttributes: {} } });
  expect(() => sendSet(open.run, { id: "p" }, dir, "tuning")).toThrow("stay out of the backups");
  for (const phone of [none, roots, open]) expect(Object.keys(phone.held).length).toBeLessThanOrEqual(1);
});

test("the sheets go over with their notes, never the truth, and the model's and the reader's answers come back", () => {
  const dir = temp();
  const folder = setFolder(dir, "sheets");
  expect(folder).toBe(join(dir, "sheet-sets", "sheets"));
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "hand-one.jpg"), Buffer.from([1]));
  writeFileSync(join(folder, "hand-one.json"), JSON.stringify({ sheet: "timeline", columns: ["Time"] }));
  writeFileSync(join(folder, "truth.json"), "{}");
  writeFileSync(join(folder, "hand-one.sheet.json"), "{}");
  const ON = "Library/Application Support/display-try/sheet-sets/sheets";
  const phone = phoneWith({ [`${ON}/keep`]: Buffer.from([0]) });
  // A sheet with no note beside it is one file to send, and never reads as one missing on the phone.
  writeFileSync(join(folder, "hand-two.jpg"), Buffer.from([2]));
  expect(sendSet(phone.run, { id: "p" }, dir, "sheets")).toEqual({
    pictures: 2,
    files: 3,
    sent: 3,
    onPhone: 3,
  });
  expect(Object.keys(phone.held).sort()).toEqual([
    `${ON}/hand-one.jpg`,
    `${ON}/hand-one.json`,
    `${ON}/hand-two.jpg`,
    `${ON}/keep`,
  ]);
  phone.held[`${ON}/hand-one.sheet.json`] = Buffer.from('{"kind":"caretook-sheet-model"}');
  phone.held[`${ON}/hand-one.text.json`] = Buffer.from("{}");
  rmSync(join(folder, "hand-one.sheet.json"));
  expect(fetchSet(phone.run, { id: "p" }, dir, "sheets", temp())).toEqual({ answers: 2 });
  expect(readFileSync(join(folder, "hand-one.sheet.json"), "utf8")).toContain("caretook-sheet-model");
});

test("the cuts of a sheet go to their own folder with their notes, and their answers come back", () => {
  const dir = temp();
  const folder = setFolder(dir, "cuts");
  expect(folder).toBe(join(dir, "sheet-sets", "cuts"));
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "timeline-r3-c1.png"), Buffer.from([1]));
  writeFileSync(join(folder, "timeline-r3-c1.json"), JSON.stringify({ sheet: "cut", whole: true, ask: "?" }));
  const ON = "Library/Application Support/display-try/sheet-sets/cuts";
  const phone = phoneWith({ [`${ON}/keep`]: Buffer.from([0]) });
  expect(sendSet(phone.run, { id: "p" }, dir, "cuts")).toEqual({
    pictures: 1,
    files: 2,
    sent: 2,
    onPhone: 2,
  });
  phone.held[`${ON}/timeline-r3-c1.sheet.json`] = Buffer.from("{}");
  expect(fetchSet(phone.run, { id: "p" }, dir, "cuts", temp())).toEqual({ answers: 1 });
});

test("the camera guide's photos come back whole and in their cuts with what was read, and nothing is sent there", () => {
  const dir = temp();
  const ON = "Library/Application Support/display-try/camera-guide";
  const kept = ["g-17-whole.jpg", "g-17-wide.jpg", "g-17-tight.jpg", "g-17.model.json"];
  const phone = phoneWith({
    ...Object.fromEntries(kept.map((name) => [`${ON}/${name}`, Buffer.from([7])])),
    [`${ON}/other.jpg`]: Buffer.from([8]),
  });
  expect(() => sendSet(phone.run, { id: "p" }, dir, "camera-guide")).toThrow("nothing to send");
  expect(fetchSet(phone.run, { id: "p" }, dir, "camera-guide", temp())).toEqual({ answers: 4 });
  expect(readdirSync(setFolder(dir, "camera-guide")).sort()).toEqual([...kept].sort());
});

test("the live view's stills are fetched, and nothing is ever sent to their folder", () => {
  const dir = temp();
  const ON = "Library/Application Support/display-try/live-photos";
  const phone = phoneWith({
    [`${ON}/live-1700000000000.jpg`]: Buffer.from([7]),
    [`${ON}/other.jpg`]: Buffer.from([8]),
  });
  expect(() => sendSet(phone.run, { id: "p" }, dir, "live")).toThrow("nothing to send");
  expect(fetchSet(phone.run, { id: "p" }, dir, "live", temp())).toEqual({ answers: 1 });
  expect(readFileSync(join(setFolder(dir, "live"), "live-1700000000000.jpg"))).toEqual(Buffer.from([7]));
});

test("a phone that doesn't answer is said as that, never as a folder to make", () => {
  const dir = temp();
  aSet(dir);
  const silent = { run: () => ({ status: 1 }) };
  expect(() => sendSet(silent.run, { id: "p" }, dir, "tuning")).toThrow("didn't answer");
  // The folder's parent isn't there: its listing fails, and the folders above say why.
  const none = phoneWith({ "Library/Application Support/other/file": Buffer.from([1]) });
  const bare = (command, args) =>
    args.includes("files") && args[args.indexOf("--subdirectory") + 1] === ON_PHONE
      ? { status: 1 }
      : none.run(command, args);
  expect(() => sendSet(bare, { id: "p" }, dir, "tuning")).toThrow("isn't there yet");
  expect(fetchSet(bare, { id: "p" }, dir, "tuning", temp())).toEqual({ answers: null });
  expect(() => fetchSet(silent.run, { id: "p" }, dir, "tuning", temp())).toThrow("didn't answer");
});

test("a file that is there and can't be read stops the score, by name", () => {
  const dir = temp();
  const folder = aSet(dir);
  writeFileSync(join(folder, "truth.json"), "{ not json");
  expect(() => reportSet(dir, "tuning")).toThrow("truth.json can't be read");
  writeFileSync(join(folder, "truth.json"), "{}");
  writeFileSync(join(folder, `${A}.model.json`), "{ not json");
  expect(() => reportSet(dir, "tuning")).toThrow(`${A}.model.json can't be read`);
});

test("a number given in the wrong unit is sure and wrong, and its picture is not whole", () => {
  const groups = scoreSet(
    [
      photo("a", "scale", answers(["scale", "scale"], ["70.5 lb", "70.5 lb", "70.5 lb"])),
      photo("b", "scale", answers(["scale", "scale"], ["172 lb", "172 lb", "172 lb"])),
      photo("c", "scale", answers(["scale", "scale"], ["70.5", "70.5", "70.5"])),
    ],
    {
      a: { numbers: ["70.5"], unit: "kg" },
      b: { numbers: ["172"], unit: "kg" },
      c: { numbers: ["70.5"], unit: "kg" },
    },
  );
  expect(groups.scale).toMatchObject({
    photo: { whole: 1, anyWrong: 1, nothing: 1 },
    numbers: { right: 1, wrong: 1, markedRight: 0, markedWrong: 1 },
    unit: { right: 0, wrong: 2 },
  });
});

test("a set of made-up pages is sent as its pictures alone, and the text reader's answers come back", () => {
  const dir = temp();
  const folder = setFolder(dir, "typical-labs");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "L01Table.png"), Buffer.from([1]));
  writeFileSync(join(folder, "page-two.jpg"), Buffer.from([2]));
  writeFileSync(join(folder, "notes.txt"), "not a page");
  writeFileSync(join(folder, "L01Table.text.json"), "{}");
  const on = "Library/Application Support/display-try/text-sets/typical-labs";
  const phone = phoneWith({ [`${on}/L01Table.png`]: Buffer.from([1]) });
  expect(sendSet(phone.run, { id: "p" }, dir, "typical-labs")).toEqual({
    pictures: 2,
    files: 2,
    sent: 1,
    onPhone: 2,
  });
  expect(Object.keys(phone.held).sort()).toEqual([`${on}/L01Table.png`, `${on}/page-two.jpg`]);
  phone.held[`${on}/page-two.text.json`] = Buffer.from(JSON.stringify({ kind: "caretook-still-text" }));
  phone.held[`${on}/page-two.full.text.json`] = Buffer.from("{}");
  phone.held[`${on}/page-two.model.json`] = Buffer.from("{}");
  expect(fetchSet(phone.run, { id: "p" }, dir, "typical-labs", temp())).toEqual({ answers: 2 });
  expect(JSON.parse(readFileSync(join(folder, "page-two.text.json"), "utf8")).kind).toBe(
    "caretook-still-text",
  );
});

test("the answers are fetched beside the pictures and read with them", () => {
  const dir = temp();
  aSet(dir);
  const good = "120\n80\n72";
  const phone = phoneWith({
    [`${ON_PHONE}/tuning/${A}.jpg`]: Buffer.from([1]),
    [`${ON_PHONE}/tuning/${A}.model.json`]: Buffer.from(
      JSON.stringify(answers(["cuff", "cuff"], [good, good, good])),
    ),
  });
  expect(fetchSet(phoneWith().run, { id: "p" }, dir, "tuning", temp())).toEqual({ answers: null });
  expect(fetchSet(phone.run, { id: "p" }, dir, "tuning", temp())).toEqual({ answers: 1 });
  const { photos, truth } = readSet(dir, "tuning");
  expect(photos.map((one) => [one.device, one.real, Boolean(one.model)])).toEqual([
    ["cuff", true, true],
    ["cuff", true, false],
  ]);
  expect(Object.keys(truth)).toEqual([A]);
  const said = reportSet(dir, "tuning");
  expect(said).toContain("tuning: 2 pictures, 1 with their numbers said, 1 with the phone's answers");
  expect(said).toContain("Whole and right 1 of 1");
});

test("the counts tell a whole reading from a wrong one, a marked one and an empty one, each kind apart", () => {
  const good = "120\n80\n72";
  const wrong = "128\n80\n72";
  const groups = scoreSet(
    [
      photo("a", "cuff", answers(["cuff", "cuff"], [good, good, good])),
      // The same wrong number three times looks sure.
      photo("b", "cuff", answers(["cuff", "cuff"], [wrong, wrong, wrong])),
      // One ask differs, one failed: the number is left empty, never guessed.
      photo("c", "cuff", answers(["cuff", "cuff"], [good, "120\n80\n73", good])),
      photo("d", "cuff", answers(["cuff", "cuff"], [good, null, good])),
      // The screen shows no pulse: a number given there is wrong.
      photo("e", "cuff", answers(["cuff", "cuff"], [good, good, good])),
      // The model took it for an oximeter; or its one answer, the first kept, names no device.
      photo("f", "cuff", answers(["oximeter", "oximeter"], [good, good, good])),
      photo("g", "cuff", answers(["other", "cuff", "cuff"], [good, good, good])),
      photo("h", "cuff", undefined),
      photo("i", "oximeter", answers(["oximeter", "oximeter"], ["97\n45", "97\n45", "97\n45"]), false),
      // Two numbers that could each be the other, the first the lower: neither is named, though it was right.
      photo("n", "oximeter", answers(["oximeter", "oximeter"], ["88\n97", "88\n97", "88\n97"]), false),
      // A temperature with no decimal is given with a mark; a weight's unit is scored where the truth has one.
      photo("j", "thermometer", answers(["thermometer", "thermometer"], ["98", "98", "98"])),
      // A screen that lies sideways in the picture is scored apart; its temperature, no point written, is right
      // with a mark to look at.
      {
        ...photo("m", "thermometer", answers(["thermometer", "thermometer"], ["368", "368", "368"])),
        sideways: true,
      },
      photo("k", "scale", answers(["scale", "scale"], ["70.5 kg", "70.5 kg", "70.5 kg"])),
      // A kind the app doesn't read: only its kind is counted.
      photo("l", "glucose", answers(["glucose meter", "glucose meter"], ["104", "104", "104"])),
    ],
    {
      ...Object.fromEntries(
        ["a", "b", "c", "d", "f", "g"].map((id) => [id, { numbers: ["120", "80", "72"] }]),
      ),
      e: { numbers: ["120", "80"] },
      i: { numbers: ["97", "45"] },
      n: { numbers: ["88", "97"] },
      j: { numbers: ["98.6"], unit: "F" },
      k: { numbers: ["70.5"], unit: "kg" },
      l: { numbers: ["104"] },
      m: { numbers: ["36.8"], unit: "C" },
    },
  );
  expect(groups.cuff).toMatchObject({
    pictures: 8,
    answered: 7,
    scored: 7,
    photo: { whole: 3, marked: 0, partly: 1, anyWrong: 2, nothing: 1 },
    numbers: { right: 15, wrong: 2, markedRight: 0, markedWrong: 0, empty: 4 },
    kind: { right: 5, wrong: 1, none: 1 },
  });
  expect(groups["oximeter, a picture of one"].photo).toMatchObject({ whole: 1, marked: 0, nothing: 1 });
  expect(groups.thermometer.numbers).toMatchObject({ right: 0, wrong: 0, markedWrong: 1 });
  expect(groups.thermometer.unit).toEqual({ right: 1, wrong: 0 });
  expect(groups["thermometer, sideways"].photo).toMatchObject({ whole: 0, marked: 1 });
  expect(groups.scale).toMatchObject({ photo: { whole: 1 }, unit: { right: 1, wrong: 0 } });
  expect(groups.glucose).toMatchObject({ answered: 1, scored: 0, kind: { right: 0, wrong: 0, none: 1 } });
});

test("a picture whose asks, as the app makes them, take over ten seconds is counted", () => {
  const good = "120\n80\n72";
  const groups = scoreSet(
    [
      photo("a", "cuff", answers(["cuff", "cuff"], [good, good, good], 1.9)),
      photo("b", "cuff", answers(["cuff", "cuff"], [good, good, good], 3.5)),
      // The asks the app would not make (a second kind, a third list after two that agree) are not counted in.
      photo("c", "cuff", answers(["cuff", "cuff", "cuff"], [good, good, good], 2.6)),
      // Two lists that differ: the app asks a third, and it counts.
      photo("d", "cuff", answers(["cuff"], [good, "120\n80\n73", good], 2.6)),
    ],
    {},
  );
  expect(groups.cuff.slow).toBe(2);
  expect(groups.cuff.seconds).toHaveLength(4);
});

test("the report prints counts and never a number read", () => {
  const dir = temp();
  const folder = aSet(dir);
  const read = "137\n91\n58";
  writeFileSync(
    join(folder, `${A}.model.json`),
    JSON.stringify(answers(["cuff", "cuff"], [read, read, read], 0.5)),
  );
  writeFileSync(join(folder, "truth.json"), JSON.stringify({ [A]: { numbers: ["137", "91", "58"] } }));
  const said = reportSet(dir, "tuning");
  for (const number of ["137", "91", "58"]) expect(said).not.toContain(number);
  expect(said).toContain("SURE AND WRONG 0");
});
