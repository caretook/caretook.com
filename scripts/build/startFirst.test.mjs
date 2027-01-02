import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { LABEL_CHECK_ID, TRY_ID } from "./appIds.mjs";
import { answer, isBlank, limits, makePhone, phonesHere, startedIn, turnOf, untilFirstScreen, unused } from "./startFirst.mjs";

/** A 24-bit BMP, 8 by 16, whose pixels `at(x, y)` gives as grey. */
const bmp = (at) => {
  const file = Buffer.alloc(54 + 24 * 16);
  file.writeUInt32LE(54, 10);
  file.writeInt32LE(8, 18);
  file.writeInt32LE(16, 22);
  file.writeUInt16LE(24, 28);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) file.fill(at(x, y), 54 + y * 24 + x * 3, 57 + y * 24 + x * 3);
  return file;
};

describe("a build is started before it goes on a phone", () => {
  it("tells a blank page, whatever the clock and the home bar show, from one with something on it", () => {
    expect(isBlank(bmp(() => 255))).toBe(true);
    expect(isBlank(bmp((x, y) => (y < 2 || y > 13 ? x * 20 : 255)))).toBe(true);
    expect(isBlank(bmp((x, y) => (x === 4 && y === 8 ? 90 : 255)))).toBe(false);
  });

  it("knows the app's first screen from its start-up one by its log, and an error it started with", () => {
    const starting =
      '⚡️  To Native ->  App addListener 118\n⚡️  [error] - {"message":"No such key","errorMessage":"No such key"}\n';
    expect(startedIn(starting)).toEqual({ ready: false, error: null });
    expect(startedIn(`${starting}⚡️  To Native ->  App getLaunchUrl 119\r\n`)).toEqual({ ready: true, error: null });
    expect(startedIn(`${starting}⚡️  [error] - TypeError: x is undefined\r\n`)).toEqual({
      ready: false,
      error: "⚡️  [error] - TypeError: x is undefined",
    });
  });

  const runtime = (identifier, version, names, isAvailable = true) => ({
    identifier: `com.apple.CoreSimulator.SimRuntime.${identifier}`,
    version,
    isAvailable,
    supportedDeviceTypes: names.map((name) => ({ name, identifier: `type ${name}` })),
  });
  /** What is tried, in turn, where `create` takes only what `takes` says. */
  const tried = (runtimes, takes = () => true) => {
    const asked = [];
    const made = makePhone(runtimes, (phone) => {
      asked.push(`${phone.name}, ${phone.runtime.split(".").at(-1)}`);
      if (!takes(phone)) throw new Error("Incompatible device");
      return "made";
    });
    expect(made.device).toBe("made");
    return asked;
  };

  it("makes its simulator a numbered iPhone, a plain Pro first, on the newest iOS that has one", () => {
    const old = runtime("iOS-9-0", "9.0", ["iPhone 7"]);
    expect(
      tried([
        old,
        runtime("iOS-26-1", "26.1", ["iPad", "iPhone Duo", "iPhone 9 Pro", "iPhone 17 Pro Max", "iPhone 17", "iPhone 17 Pro"]),
        runtime("iOS-27-0", "27.0", ["iPhone 18 Pro"], false),
        runtime("watchOS-30-0", "30.0", ["iPhone 19 Pro"]),
      ]),
    ).toEqual(["iPhone 17 Pro, iOS-26-1"]);
    expect(tried([old])).toEqual(["iPhone 7, iOS-9-0"]);
  });

  // GitHub's machine, whose list comes in either order: the folding iPhone has two displays, which no screenshot is taken of.
  it("passes over an iOS with the folding iPhone alone, and goes to the next one when a simulator is refused", () => {
    const numbered = ["iPhone 17", "iPhone 18 Pro", "iPhone 18 Pro Max"];
    const github = [
      runtime("iOS-27-2", "27.2", ["iPhone Duo"]),
      runtime("iOS-27-2", "27.2", numbered),
      runtime("iOS-27-1", "27.1", ["iPhone Duo"]),
      runtime("iOS-27-0", "27.0", numbered),
    ];
    for (const runtimes of [github, github.toReversed()]) {
      expect(tried(runtimes)).toEqual(["iPhone 18 Pro, iOS-27-2"]);
      expect(tried(runtimes, (phone) => !phone.runtime.endsWith("27-2"))).toEqual([
        "iPhone 18 Pro, iOS-27-2",
        "iPhone 18 Pro, iOS-27-0",
      ]);
      expect(() => tried(runtimes, () => false)).toThrow(/Incompatible device[^]*iOS-27-1 \(27\.1\): iPhone Duo/);
    }
    expect(() => tried([])).toThrow(/no iPhone simulator/);
  });

  // Time is the fake's own: each wait and each picture moves it on.
  const start = ({
    blank = () => false,
    took = 1_000,
    endsAt = Infinity,
    says = "To Native ->  App getLaunchUrl 1\n",
    readyAt = 0,
    env = {},
  } = {}) => {
    let time = 0;
    let looks = 0;
    const run = untilFirstScreen({
      within: limits(env).firstScreen,
      app: { log: () => (time >= readyAt ? says : ""), ended: () => time >= endsAt },
      look: () => {
        time += took;
        return blank(++looks);
      },
      wait: async (ms) => void (time += ms),
      now: () => time,
    });
    return run.then(() => looks);
  };

  it("passes an app that shows something twice in a row, and none that stays blank or never says it is ready", async () => {
    expect(await start()).toBe(2);
    expect(await start({ blank: (n) => n === 2 })).toBe(4);
    await expect(start({ blank: () => true })).rejects.toThrow(/never got to its first screen/);
    await expect(start({ says: "" })).rejects.toThrow(/never got to its first screen/);
  });

  it("fails an app that ends, or runs out of time, as its last picture is taken", async () => {
    // The second look starts at 7.5 s and ends at 8.5 s.
    await expect(start({ endsAt: 8_000 })).rejects.toThrow(/ended by itself/);
    await expect(start({ took: 28_000 })).rejects.toThrow(/never got to its first screen/);
  });

  it("waits longer on GitHub's slow machine alone, where an error or a blank page still fails it", async () => {
    const env = { GITHUB_ACTIONS: "true" };
    await expect(start({ readyAt: 180_000 })).rejects.toThrow(/never got to its first screen/);
    expect(await start({ readyAt: 180_000, env })).toBeGreaterThan(2);
    await expect(start({ blank: () => true, env })).rejects.toThrow(/never got to its first screen/);
    await expect(start({ says: "⚡️  [error] - TypeError: x\n", env })).rejects.toThrow(/failed as it started/);
  });

  it("uses again one simulator no run has, of the kind a new one would be, and clears the rest of its own", () => {
    const phone = { name: "iPhone 17", type: "iphone-17", runtime: "iOS-26-3" };
    const device = (name, more = {}) => ({ name, udid: `id ${name}`, isAvailable: true, deviceTypeIdentifier: phone.type, ...more });
    const check = (pid, more) => device(`Caretook start check ${pid}`, more);
    const ids = (...pids) => pids.map((pid) => `id Caretook start check ${pid}`);
    const devices = {
      "iOS-26-1": [check(33)],
      "iOS-26-3": [
        device("iPhone 17"),
        device("Caretook start check mine"),
        check(22),
        check(44, { deviceTypeIdentifier: "iphone-16" }),
        check(55, { isAvailable: false }),
        check(11),
        check(66),
      ],
    };
    const isAlive = (pid) => pid === 22;
    const newer = { name: "iPhone 18", type: "iphone-18", runtime: "iOS-27-0" };
    const kept = { udid: ids(11)[0], phone };
    expect(unused(devices, [newer, phone], isAlive)).toEqual({ kept, old: ids(33, 44, 55, 66) });
    expect(unused({ "iOS-26-3": [check(22)] }, [phone], isAlive)).toEqual({ kept: null, old: [] });
    // Of two phones' simulators, the newer phone's.
    devices["iOS-27-0"] = [check(77, { deviceTypeIdentifier: newer.type })];
    expect(unused(devices, [newer, phone], isAlive).kept).toEqual({ udid: ids(77)[0], phone: newer });
  });

  it("says each refusal, and takes the kept simulator once every newer phone is refused, a new iOS that isn't", () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
    onTestFinished(() => said.mockRestore());
    const runtimes = [runtime("iOS-26-3", "26.3", ["iPhone 17"]), runtime("iOS-27-0", "27.0", ["iPhone 18"])];
    const [newer, phone] = phonesHere(runtimes);
    const kept = { udid: "kept", phone };
    const refuse = () => {
      throw new Error("Incompatible device");
    };
    expect(makePhone(runtimes, refuse, kept)).toEqual({ phone, device: "kept" });
    expect(said.mock.calls.flat()).toEqual([expect.stringMatching(/iPhone 18.*iOS-27-0.*Incompatible device/)]);
    expect(makePhone(runtimes, () => "made", kept)).toEqual({ phone: newer, device: "made" });
  });
});

// Each deletion may hang for as long as it is given: unbounded, a healthy run outlasts the one waiting for its lock.
it("ends its turn with the kept simulator in time, leaving the old ones it can't get to", () => {
  let clock = 0;
  const turn = turnOf(100, () => clock);
  clock = 40;
  const taken = [];
  turn.clear(["a", "b", "c"], (udid, within) => {
    taken.push([udid, within]);
    clock += udid === "a" ? 20 : within;
  });
  expect({ taken, clock }).toEqual({ taken: [["a", 60], ["b", 40]], clock: 100 });
});

// One only asked to stop would hold the kept simulator's lock past its turn.
it("ends a command that ignores being asked to stop, once its time is up", () => {
  const dir = mkdtempSync(join(tmpdir(), "start-first-test-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const finished = join(dir, "finished");
  const stubborn = `trap '' TERM; for n in 1 2 3 4 5 6 7 8 9 10; do sleep 0.3; done; : > "$0"`;
  expect(() => answer("/bin/sh", ["-c", stubborn, finished], 500)).toThrow("ETIMEDOUT");
  expect(existsSync(finished)).toBe(false);
}, 15_000);

/**
 * Runs `startFirst` in a process of its own, with a stand-in for Xcode's `xcrun`: its `launch` and `io` (a picture) are
 * the shell lines given, and `listed` runs once the devices are read. `kept`: whether a simulator is there from an
 * earlier run. `asked`: what was asked of `xcrun`. `another` starts one more run on the same Mac.
 */
function startWith({ launch, io, listed = ":", kept = false }) {
  const dir = mkdtempSync(join(tmpdir(), "start-first-test-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const app = join(dir, "App.app");
  mkdirSync(app);
  writeFileSync(join(app, "capacitor.config.json"), "{}");
  writeFileSync(join(dir, "shown.bmp"), bmp((x) => x * 20));
  const identifier = "com.apple.CoreSimulator.SimRuntime.iOS-27-2";
  const supportedDeviceTypes = [{ name: "iPhone 17", identifier: "phone" }];
  const runtimes = [{ isAvailable: true, identifier, version: "27.2", supportedDeviceTypes }];
  const left = {
    name: "NAME",
    udid: "kept",
    isAvailable: true,
    deviceTypeIdentifier: "phone",
  };
  // No process has this number.
  writeFileSync(join(dir, "name"), "Caretook start check 99999999");
  writeFileSync(
    join(dir, "xcrun"),
    `#!/bin/sh
here="\${0%/*}"
case "$2" in
  uninstall) echo "$2 $3 $4" ;;
  delete | shutdown) echo "$2 $3" ;;
  *) echo "$2" ;;
esac >> "$here/asked"
case "$2 $3" in
  "list devices") echo '${JSON.stringify({ devices: { [identifier]: kept ? [left] : [] } })}' | sed "s/NAME/$(cat "$here/name")/"; ${listed} ;;
  "rename "*) printf %s "$4" > "$here/name" ;;
  "list runtimes") echo '${JSON.stringify({ runtimes })}' ;;
  "create "*) echo new ;;
  "launch "*) ${launch} ;;
  "io "*) ${io} ;;
esac
`,
    { mode: 0o755 },
  );
  // Makes the small picture (its last argument).
  writeFileSync(join(dir, "sips"), `#!/bin/sh\nfor to; do :; done\ncp "\${0%/*}/shown.bmp" "$to"\n`, { mode: 0o755 });
  const asked = () => readFileSync(join(dir, "asked"), "utf8").trim().split("\n");
  const another = (shot) => startRun({ dir, app, picture: join(dir, `${shot}.png`) });
  return { ...another("first-screen"), another, asked, log: join(dir, "first-screen-failed.log") };
}

/** One run of `startFirst`, its home and its `xcrun` in `dir`. */
function startRun({ dir, app, picture }) {
  const script = `import { startFirst } from ${JSON.stringify(new URL("./startFirst.mjs", import.meta.url).href)};
    await startFirst(${JSON.stringify({ app, id: "made.up", picture })});`;
  const run = spawn(process.execPath, ["--input-type=module", "-e", script], {
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TMPDIR: dir, HOME: dir },
    stdio: "ignore",
    detached: true,
  });
  const ended = new Promise((done) => run.on("exit", done));
  // The app's stand-in with it: the whole group.
  const kill = () => {
    try {
      process.kill(-run.pid, "SIGKILL");
    } catch {
      // It has ended.
    }
  };
  onTestFinished(kill);
  return { kill, ended, picture };
}

const STARTS = 'echo "To Native ->  App getLaunchUrl 1"; exec sleep 30';
const TAKES_PICTURE = ': > "$5"';

// A CI job past its time limit is killed: nothing in the script runs after.
it("leaves what the app had logged when its run is killed", async () => {
  const { kill, ended, log } = startWith({
    // A picture that hangs, and an app that logs a line before it and one meanwhile.
    launch: 'echo "a line of its log"; while [ ! -e "$here/looking" ]; do sleep 0.1; done; echo "a later one"; exec sleep 20',
    io: ': > "$here/looking"; exec sleep 20',
  });
  await vi.waitUntil(() => existsSync(log) && readFileSync(log, "utf8").includes("a later one"), { timeout: 10_000 });
  kill();
  await ended;
  expect(readFileSync(log, "utf8")).toMatch(/a line of its log\r?\na later one/);
}, 15_000);

it("takes the kept simulator, clears it of a killed run's app, and puts it away clean for the next run", async () => {
  const { ended, asked, picture } = startWith({ launch: STARTS, io: TAKES_PICTURE, kept: true });
  expect(await ended).toBe(0);
  expect(existsSync(picture)).toBe(true);
  const ours = asked();
  expect(ours).not.toContain("create");
  expect(ours.slice(0, ours.indexOf("install"))).toEqual(
    expect.arrayContaining(["rename", `uninstall kept ${LABEL_CHECK_ID}`, `uninstall kept ${TRY_ID}`]),
  );
  expect(ours.slice(-2)).toEqual(["uninstall kept made.up", "shutdown kept"]);
}, 30_000);

// Only macOS has the lock, and simulators.
it.runIf(process.platform === "darwin")("gives two runs that start together a simulator each", async () => {
  // Without the lock, the second run reads the list before the first has renamed the one in it.
  const first = startWith({ launch: STARTS, io: TAKES_PICTURE, listed: "sleep 2", kept: true });
  const second = first.another("second-screen");
  expect(await Promise.all([first.ended, second.ended])).toEqual([0, 0]);
  const count = (what) => first.asked().filter((one) => one === what).length;
  expect({ took: count("rename"), made: count("create") }).toEqual({ took: 1, made: 1 });
}, 40_000);

it("deletes the simulator an app didn't start in", async () => {
  const { ended, asked } = startWith({ launch: "exit 1", io: TAKES_PICTURE });
  expect(await ended).not.toBe(0);
  expect(asked()).toContain("create");
  expect(asked().at(-1)).toBe("delete new");
}, 30_000);
