// The pull, with a stand-in for the phone: what it writes, what it tells the phone, and what it says.
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  SHEET_NOTE_KIND,
  SHEET_NOTE_VERSION,
} from "../../apps/web/app/routes/dev/scan-check/sheet/sheetNote.ts";
import { LABEL_CHECK_ID } from "../build/native.mjs";
import { RECORDING_KIND } from "./checkRecordings.mjs";
import { main, pull as fetchAll } from "./pullRecordings.mjs";
import { RECORDINGS_ENV } from "./recordingsDir.mjs";
import { phoneRecording, printedRecording } from "./testRecordings.mjs";

const ONE = "0f8fad5b-d9cb-469f-a165-70867728950e.json";
const TWO = "7c9e6679-7425-40de-944b-e07fc1f90ae7.json";
const BROKEN = "3fa85f64-5717-4562-b3fc-2c963f66afa6.json";

const ON_PHONE = "Library/Application Support/scan-recordings";
const SHEETS_ON_PHONE = "Library/Application Support/sheet-scans";
const sum = (bytes) => createHash("sha256").update(bytes).digest("hex");
/** A made-up scan's note; its photo is any bytes. */
const sheetNote = (id, photo) =>
  JSON.stringify({
    kind: SHEET_NOTE_KIND,
    version: SHEET_NOTE_VERSION,
    id,
    pair: "pair",
    codes: [],
    boxes: [],
    failed: "noCode",
    photo: { sha256: sum(photo) },
  });

/** A recording of a made-up label's row. */
const recording = (row) =>
  JSON.stringify({
    kind: RECORDING_KIND,
    version: 1,
    day: "2026-12-23",
    frames: [{ at: 0, text: { lines: [{ text: row }], barcodes: [] } }],
    reads: [200],
    reading: { values: { prescriberName: row }, unsure: [] },
    states: { prescriberName: "right" },
  });

const IPHONE = {
  identifier: "PHONE-1",
  deviceProperties: { name: "Avery's iPhone" },
  hardwareProperties: { platform: "iOS" },
  connectionProperties: { transportType: "wired", tunnelState: "connected" },
};

/**
 * A phone on a cable as `xcrun devicectl` shows it: `files` in the check app's folder, null for no folder.
 * `installed: false` has no check app; `silent` answers no question about the app or its files (a locked phone).
 * `old`: those in the folder an app from before kept. `sheets`: the files in its folder of filled sheets. With
 * neither these nor `files` there is no support folder at all.
 */
const phone = (
  files,
  { devices = [IPHONE], failCopy = false, installed = true, silent = false, old = null, sheets = null } = {},
) => {
  const sent = {};
  const after = (args, flag) => args[args.indexOf(flag) + 1];
  const run = (_command, args) => {
    const answer = (result) => {
      writeFileSync(after(args, "--json-output"), JSON.stringify({ result }));
      return { status: 0 };
    };
    if (args[1] === "list") return answer({ devices });
    if (args[2] === "info") {
      if (silent) return { status: 1 };
      if (args[3] === "apps")
        return answer({ apps: installed ? [{ bundleIdentifier: LABEL_CHECK_ID }] : [] });
      if (!installed) return { status: 1 };
      if (after(args, "--subdirectory") === "Library/Caches")
        return answer({
          files: [
            { name: "scan-check.json", resources: { isDirectory: false } },
            ...(old ? [{ name: "scan-recordings", resources: { isDirectory: true } }] : []),
          ],
        });
      const folder = (name) => ({ name, resources: { isDirectory: true } });
      if (after(args, "--subdirectory") === "Library")
        return answer({
          files: [folder("Caches"), ...(sheets || files ? [folder("Application Support")] : [])],
        });
      if (after(args, "--subdirectory") === "Library/Application Support")
        return sheets || files
          ? answer({
              files: [
                ...(sheets ? [folder("sheet-scans")] : []),
                ...(files ? [folder("scan-recordings")] : []),
              ],
            })
          : { status: 1 };
      if (after(args, "--subdirectory") === SHEETS_ON_PHONE)
        return answer({ files: Object.keys(sheets).map((name) => ({ name, resources: {} })) });
      const listed = after(args, "--subdirectory") === ON_PHONE ? files : old;
      return listed
        ? answer({ files: Object.keys(listed).map((name) => ({ name, resources: { isDirectory: false } })) })
        : { status: 1 };
    }
    if (args[3] === "from") {
      if (failCopy) return { status: 1 };
      const source = after(args, "--source");
      const from = source.startsWith(SHEETS_ON_PHONE) ? sheets : source.startsWith(ON_PHONE) ? files : old;
      writeFileSync(after(args, "--destination"), from[basename(source)]);
      return { status: 0 };
    }
    if (args[3] === "to") {
      sent[after(args, "--destination")] = readFileSync(after(args, "--source"), "utf8");
      return { status: 0 };
    }
    return { status: 1 };
  };
  return { run, sent };
};

let root, dir, committed, said;
const pull = (device, argv = []) =>
  main(argv, { run: device.run, env: { [RECORDINGS_ENV]: dir }, say: (line) => said.push(line), committed });
const kept = () => readdirSync(dir).sort();

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "pull-")));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));
beforeEach(() => {
  dir = mkdtempSync(join(root, "raw-"));
  committed = join(mkdtempSync(join(root, "repo-")), "scan-recordings");
  said = [];
});

describe("the pull", () => {
  it("needs one phone in reach: the one on a cable, else the one over the network", async () => {
    await expect(pull(phone({}, { devices: [] }))).rejects.toThrow(/no iPhone/);
    const other = { ...IPHONE, identifier: "PHONE-2", deviceProperties: { name: "Lee's iPhone" } };
    await expect(pull(phone({}, { devices: [IPHONE, other] }))).rejects.toThrow(/more than one.*Avery.*Lee/);
    const away = {
      ...other,
      connectionProperties: { transportType: "localNetwork", tunnelState: "unavailable" },
    };
    await expect(pull(phone({}, { devices: [away] }))).rejects.toThrow(/no iPhone/);
    const near = {
      ...other,
      connectionProperties: { transportType: "localNetwork", tunnelState: "connected" },
    };
    await pull(phone({}, { devices: [near] }));
    // A cable says which is meant.
    await pull(phone({}, { devices: [IPHONE, near] }));
  });

  it("takes the phone named by --phone, its curly mark typed straight, before the one on a cable", async () => {
    const near = (identifier, name) => ({
      ...IPHONE,
      identifier,
      deviceProperties: { name },
      connectionProperties: { transportType: "localNetwork", tunnelState: "connected" },
    });
    const devices = [
      IPHONE,
      near("PHONE-2", "Lee’s iPhone"),
      near("PHONE-3", "iPhone"),
      near("PHONE-4", "iPhone"),
    ];
    const asked = async (wanted) => {
      const { run } = phone({}, { devices });
      const ids = new Set();
      const heard = (command, args) => {
        if (args.includes("--device")) ids.add(args[args.indexOf("--device") + 1]);
        return run(command, args);
      };
      await pull({ run: heard }, ["--phone", wanted]);
      return [...ids];
    };
    expect(await asked("lee's iphone")).toEqual(["PHONE-2"]);
    expect(await asked("PHONE-4")).toEqual(["PHONE-4"]);
    await expect(asked("iPhone")).rejects.toThrow(/more than one iPhone called iPhone.*PHONE-3.*PHONE-4/);
    await expect(asked("Sam's iPhone")).rejects.toThrow(/no iPhone called Sam's iPhone.*Avery/);
    await expect(pull(phone({}), ["--phone"])).rejects.toThrow(/needs the iPhone's name/);
  });

  it("writes each recording for its owner only and tells the phone which it has, saying no word of them", async () => {
    const device = phone({
      [ONE]: recording("SAMPLEWOOD, AVERY"),
      [BROKEN]: '{"kind":"other","note":"MOCKFORD"}',
      "pulled.json": "[]",
    });
    await pull(device);
    expect(kept()).toEqual([ONE, "unreadable"]);
    expect(readFileSync(join(dir, ONE), "utf8")).toBe(recording("SAMPLEWOOD, AVERY"));
    expect(JSON.parse(device.sent[`${ON_PHONE}/pulled.json`])).toEqual([ONE]);
    expect(said.join("\n")).toMatch(
      /Fetched 1 recording .*\n1 on the phone couldn't be read as a recording: /,
    );
    // Named, kept here as it is, and never named to the phone: the phone keeps its own.
    expect(said.join("\n")).toContain(BROKEN);
    expect(readdirSync(join(dir, "unreadable"))).toEqual([BROKEN]);
    expect(statSync(join(dir, "unreadable", BROKEN)).mode & 0o777).toBe(0o600);
    expect(said.join("\n")).not.toMatch(/SAMPLEWOOD|AVERY|MOCKFORD/);
  });

  it("writes nothing twice: a second pull adds only what is new, and names both to the phone", async () => {
    await pull(phone({ [ONE]: recording("SAMPLEWOOD, AVERY") }));
    const device = phone({ [ONE]: recording("SAMPLEWOOD, AVERY"), [TWO]: recording("NOTREAL, LEE") });
    await pull(device);
    expect(kept()).toEqual([ONE, TWO]);
    expect(said.join("\n")).toMatch(/Fetched 1 recording .*; 1 more were here already/);
    expect(JSON.parse(device.sent[`${ON_PHONE}/pulled.json`])).toEqual([ONE, TWO]);
  });

  it("takes the phone's whole copy over one here that a write cut short, before naming it to the phone", async () => {
    const whole = recording("SAMPLEWOOD, AVERY");
    writeFileSync(join(dir, ONE), whole.slice(0, 40));
    const device = phone({ [ONE]: whole });
    await pull(device);
    expect(readFileSync(join(dir, ONE), "utf8")).toBe(whole);
    expect(kept()).toEqual([ONE]);
    expect(JSON.parse(device.sent[`${ON_PHONE}/pulled.json`])).toEqual([ONE]);
  });

  it("says so when the phone has none, and leaves the phone alone", async () => {
    for (const device of [phone(null), phone({}), phone(null, { installed: false })]) {
      said = [];
      await pull(device);
      expect(device.sent).toEqual({});
      expect(said.join("\n")).toMatch(/No recordings on the phone/);
    }
  });

  it("is an error, never 'none', when the phone doesn't answer", async () => {
    const device = phone({ [ONE]: recording("SAMPLEWOOD, AVERY") }, { silent: true });
    await expect(pull(device)).rejects.toThrow(/didn't answer/);
    expect(said).toEqual([]);
    expect(kept()).toEqual([]);
  });

  it("leaves nothing behind when a copy fails", async () => {
    const device = phone({ [ONE]: recording("SAMPLEWOOD, AVERY") }, { failCopy: true });
    await expect(pull(device)).rejects.toThrow(/didn't copy/);
    expect(kept()).toEqual([]);
    expect(device.sent).toEqual({});
  });
});

describe("a recording with photos", () => {
  const [A, B, C] = [ONE, TWO, BROKEN].map((name) => `${name.slice(0, 36)}-1.jpg`);
  const picture = Buffer.from([255, 216, 9, 8, 7]);
  const withPhoto = (file) =>
    JSON.stringify({
      ...JSON.parse(recording("SAMPLEWOOD, AVERY")),
      mode: "app",
      of: "nutritionLabel",
      photos: [
        {
          at: 5,
          live: true,
          taken: true,
          lit: true,
          file,
          bytes: picture.length,
          sha256: sum(picture),
          text: null,
        },
      ],
    });

  it("is kept and named to the phone only with every photo whole, each for its owner only", async () => {
    const device = phone({
      [ONE]: withPhoto(A),
      [A]: picture,
      // Cut short on its way, and one that is gone from the phone.
      [TWO]: withPhoto(B),
      [B]: picture.subarray(0, 2),
      [BROKEN]: withPhoto(C),
    });
    await pull(device);
    expect(kept()).toEqual([A, ONE, "unreadable"].sort());
    expect(readFileSync(join(dir, A))).toEqual(picture);
    expect(statSync(join(dir, A)).mode).toBe(statSync(join(dir, ONE)).mode);
    expect(JSON.parse(device.sent[`${ON_PHONE}/pulled.json`])).toEqual([ONE]);
    expect(said.join("\n")).toMatch(/Fetched 1 recording with 1 photo into/);
    expect(said.join("\n")).toMatch(
      /1 stayed on the phone, with a photo that didn't come whole: 7c9e.* again/,
    );
    // Pulling again can't bring that one: its text comes as it is, and it stays on the phone.
    expect(said.join("\n")).toMatch(/1 on the phone lost a photo there.*3fa8/);
    expect(readFileSync(join(dir, "unreadable", BROKEN), "utf8")).toBe(withPhoto(C));
    // A photo damaged here is fetched again, before the phone is told.
    writeFileSync(join(dir, A), "cut");
    await pull(device);
    expect(readFileSync(join(dir, A))).toEqual(picture);
  });

  it("goes with its photos at --forget, and another's stay", async () => {
    await pull(phone({ [ONE]: withPhoto(A), [A]: picture, [TWO]: withPhoto(B), [B]: picture }));
    await pull(phone({}), ["--forget", ONE]);
    expect(kept()).toEqual([B, TWO].sort());
    await pull(phone({}), ["--forget"]);
    expect(kept()).toEqual([]);
  });

  it("is fetched from where an app from before kept it too, and named in that very folder", async () => {
    const device = phone(null, { old: { [ONE]: recording("SAMPLEWOOD, AVERY") } });
    await pull(device);
    expect(kept()).toEqual([ONE]);
    expect(Object.keys(device.sent)).toEqual(["Library/Caches/scan-recordings/pulled.json"]);
  });
});

describe("the filled sheets' scans", () => {
  const [A, B, C] = [ONE, TWO, BROKEN].map((name) => name.slice(0, 36));
  const photo = Buffer.from([255, 216, 1, 2, 3]);

  it("come with no recording there, and only a whole one is kept and named to the phone", async () => {
    const device = phone(null, {
      sheets: {
        [`${A}.jpg`]: photo,
        [`${A}.json`]: sheetNote(A, photo),
        // Cut short on its way, and one the app stopped in the middle of.
        [`${B}.jpg`]: photo.subarray(0, 3),
        [`${B}.json`]: sheetNote(B, photo),
        [`${C}.jpg`]: photo,
        "pulled.json": "[]",
      },
    });
    await pull(device);
    expect(readdirSync(join(dir, "sheets")).sort()).toEqual([`${A}.jpg`, `${A}.json`]);
    expect(readFileSync(join(dir, "sheets", `${A}.jpg`))).toEqual(photo);
    expect(JSON.parse(device.sent[`${SHEETS_ON_PHONE}/pulled.json`])).toEqual([A]);
    expect(said.join("\n")).toMatch(/Fetched 1 sheet scan /);
    for (const left of [B, C]) expect(said.join("\n")).toContain(`Sheet scan ${left} stays on the phone`);
  });

  it("are here already at the next pull; one damaged here is fetched again", async () => {
    const device = phone(null, { sheets: { [`${A}.jpg`]: photo, [`${A}.json`]: sheetNote(A, photo) } });
    await pull(device);
    await pull(device);
    expect(said.join("\n")).toMatch(/Fetched 0 sheet scans .*; 1 more were here already/);
    writeFileSync(join(dir, "sheets", `${A}.jpg`), "cut");
    await pull(device);
    expect(readFileSync(join(dir, "sheets", `${A}.jpg`))).toEqual(photo);
  });
});

describe("a recording of a printed made-up label", () => {
  it("goes to the repo's folder in its committed form, named by its label, and nothing of it to the other", async () => {
    const stray = phoneRecording();
    stray.frames[0].text.lines.push({ text: "SAMPLEWOOD, AVERY" });
    const device = phone({
      [ONE]: JSON.stringify(phoneRecording("Hyphen")),
      [TWO]: JSON.stringify({ ...phoneRecording("Hyphen"), reads: [200, 400] }),
      [BROKEN]: JSON.stringify(stray),
    });
    await pull(device);
    expect(readdirSync(committed).sort()).toEqual(["Hyphen-1.json", "Hyphen-2.json"]);
    expect(JSON.parse(readFileSync(join(committed, "Hyphen-1.json"), "utf8"))).toEqual({
      ...printedRecording("Hyphen"),
      header: { appCommit: "abc1234" },
    });
    // One with a row that isn't the label's is as any real one: whole, and outside the repo.
    expect(kept()).toEqual([BROKEN]);
    expect(JSON.parse(readFileSync(join(dir, BROKEN), "utf8"))).toEqual(stray);
    expect(JSON.parse(device.sent[`${ON_PHONE}/pulled.json`]).sort()).toEqual([ONE, TWO, BROKEN].sort());
    expect(said.join("\n")).toMatch(/Fetched 1 recording .*\n2 recordings of printed made-up labels/);
    // The phone still has them until the app is opened: a second pull adds none.
    await pull(device);
    expect(readdirSync(committed).sort()).toEqual(["Hyphen-1.json", "Hyphen-2.json"]);
  });
});

describe("a printed label's recording that says how the scan went", () => {
  it("is kept whole in the private folder too, and is there already at the next pull", async () => {
    const whole = {
      ...phoneRecording("Hyphen"),
      mode: "free",
      events: [{ at: 5, what: "tap", on: "Cancel" }],
    };
    const { run } = phone({ [ONE]: JSON.stringify(whole) });
    expect(await fetchAll(run, dir, committed)).toMatchObject({ written: 1, printed: 1, already: 0 });
    // The same scan's committed form is there already: the whole one is new all the same.
    rmSync(join(dir, ONE));
    expect(await fetchAll(run, dir, committed)).toMatchObject({ written: 1, printed: 0, already: 0 });
    expect(await fetchAll(run, dir, committed)).toMatchObject({ written: 0, printed: 0, already: 1 });
    expect(readdirSync(committed)).toEqual(["Hyphen-1.json"]);
    expect(JSON.parse(readFileSync(join(committed, "Hyphen-1.json"), "utf8"))).not.toHaveProperty("events");
    expect(JSON.parse(readFileSync(join(dir, ONE), "utf8"))).toEqual(whole);
  });
});

describe("--forget", () => {
  it("deletes one recording by name, or all of them", async () => {
    await pull(phone({ [ONE]: recording("SAMPLEWOOD, AVERY"), [TWO]: recording("NOTREAL, LEE") }));
    cpSync(join(dir, ONE), join(dir, "notes.txt"));
    await pull(phone({}), ["--forget", ONE]);
    expect(kept()).toEqual([TWO, "notes.txt"].sort());
    await expect(pull(phone({}), ["--forget", "notes.txt"])).rejects.toThrow(/no such recording/);
    await pull(phone({}), ["--forget"]);
    // Only recordings go: what else someone put there stays.
    expect(kept()).toEqual(["notes.txt"]);
    expect(existsSync(dir)).toBe(true);
  });

  it("takes with it what a killed pull left and what couldn't be read, each a label's words", async () => {
    await pull(phone({ [ONE]: recording("SAMPLEWOOD, AVERY"), [BROKEN]: "{ not a recording" }));
    mkdirSync(join(dir, ".pull-abc123"));
    writeFileSync(join(dir, ".pull-abc123", TWO), recording("NOTREAL, LEE"));
    writeFileSync(join(dir, `.${TWO}.part`), recording("NOTREAL, LEE").slice(0, 30));
    await pull(phone({}), ["--forget"]);
    expect(said.at(-1)).toMatch(/Deleted 2 recordings/);
    expect(kept()).toEqual([]);
  });

  it("a later pull clears a killed one's leftovers too", async () => {
    mkdirSync(join(dir, ".pull-abc123"));
    writeFileSync(join(dir, `.${TWO}.part`), "{");
    await pull(phone({}));
    expect(kept()).toEqual([]);
  });
});
