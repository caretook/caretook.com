import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { abandoned, isBlank, limits, makePhone, startedIn, untilFirstScreen } from "./startFirst.mjs";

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

  it("clears only the simulators whose run is gone", () => {
    const device = (name) => ({ name, udid: `id ${name}` });
    const devices = {
      "iOS-26-3": [device("iPhone 17"), device("Caretook start check 11"), device("Caretook start check 22"), device("Caretook start check mine")],
      "iOS-26-1": [device("Caretook start check 33")],
    };
    expect(abandoned(devices, (pid) => pid === 22)).toEqual([
      "id Caretook start check 11",
      "id Caretook start check 33",
    ]);
  });
});

// A CI job past its time limit is killed: nothing in the script runs after.
it("leaves what the app had logged when its run is killed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "start-first-test-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const app = join(dir, "App.app");
  mkdirSync(app);
  writeFileSync(join(app, "capacitor.config.json"), "{}");
  const runtimes = [
    {
      isAvailable: true,
      identifier: "com.apple.CoreSimulator.SimRuntime.iOS-27-2",
      version: "27.2",
      supportedDeviceTypes: [{ name: "iPhone 17", identifier: "phone" }],
    },
  ];
  // Stands in for Xcode's own: a picture that hangs, and an app that logs a line before it and one meanwhile.
  writeFileSync(
    join(dir, "xcrun"),
    `#!/bin/sh
case "$2 $3" in
  "list devices") echo '{"devices":{}}' ;;
  "list runtimes") echo '${JSON.stringify({ runtimes })}' ;;
  "create "*) echo made-up-device ;;
  "launch "*)
    echo "a line of its log"
    while [ ! -e "\${0%/*}/looking" ]; do sleep 0.1; done
    echo "a later one"
    exec sleep 20 ;;
  "io "*) : > "\${0%/*}/looking"; exec sleep 20 ;;
esac
`,
    { mode: 0o755 },
  );
  const script = `import { startFirst } from ${JSON.stringify(new URL("./startFirst.mjs", import.meta.url).href)};
    await startFirst(${JSON.stringify({ app, id: "made.up", picture: join(dir, "first-screen.png") })});`;
  const run = spawn(process.execPath, ["--input-type=module", "-e", script], {
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TMPDIR: dir },
    stdio: "ignore",
    detached: true,
  });
  const gone = new Promise((done) => run.on("exit", done));
  // The app's stand-in with it: the whole group.
  const kill = () => {
    try {
      process.kill(-run.pid, "SIGKILL");
    } catch {
      // It has ended.
    }
  };
  onTestFinished(kill);
  const log = join(dir, "first-screen-failed.log");
  await vi.waitUntil(() => existsSync(log) && readFileSync(log, "utf8").includes("a later one"), { timeout: 10_000 });
  kill();
  await gone;
  expect(readFileSync(log, "utf8")).toMatch(/a line of its log\r?\na later one/);
}, 15_000);
