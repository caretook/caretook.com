import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { isBlank, limits, newestPhone, startedIn, untilFirstScreen, unused } from "./startFirst.mjs";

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

  it("makes its simulator an iPhone on the newest iOS that is there", () => {
    const runtime = (identifier, version, names, isAvailable = true) => ({
      identifier: `com.apple.CoreSimulator.SimRuntime.${identifier}`,
      version,
      isAvailable,
      supportedDeviceTypes: names.map((name) => ({ name, identifier: `type ${name}` })),
    });
    const old = runtime("iOS-9-0", "9.0", ["iPhone old"]);
    expect(
      newestPhone([
        old,
        runtime("iOS-26-1", "26.1", ["iPad", "iPhone new"]),
        runtime("iOS-27-0", "27.0", ["iPhone gone"], false),
        runtime("watchOS-30-0", "30.0", ["iPhone watch"]),
      ]),
    ).toEqual({ name: "iPhone new", type: "type iPhone new", runtime: "com.apple.CoreSimulator.SimRuntime.iOS-26-1" });
    expect(newestPhone([old]).name).toBe("iPhone old");
    expect(() => newestPhone([])).toThrow(/no iPhone simulator/);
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
    expect(unused(devices, phone, isAlive)).toEqual({ kept: ids(11)[0], old: ids(33, 44, 55, 66) });
    expect(unused({ "iOS-26-3": [check(22)] }, phone, isAlive)).toEqual({ kept: null, old: [] });
  });
});

// A CI job past its time limit is killed: nothing in the script runs after.
it.each([
  { simulator: "a new one", devices: [], first: ["list", "list", "create", "bootstatus", "install"] },
  {
    simulator: "the one kept",
    // No process has this number.
    devices: [{ name: "Caretook start check 99999999", udid: "kept", isAvailable: true, deviceTypeIdentifier: "phone" }],
    first: ["list", "list", "rename", "bootstatus", "uninstall", "install"],
  },
])("leaves what the app had logged when its run is killed, in $simulator", async ({ devices, first }) => {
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
echo "$2" >> "\${0%/*}/asked"
case "$2 $3" in
  "list devices") echo '${JSON.stringify({ devices: { [runtimes[0].identifier]: devices } })}' ;;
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
  expect(readFileSync(join(dir, "asked"), "utf8").split("\n").slice(0, first.length)).toEqual(first);
}, 15_000);
