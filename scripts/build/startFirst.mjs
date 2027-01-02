// An iPhone app is started in the simulator, and its first screen seen, before the same code goes on a phone
// (ops/native-apps.md, _Start it first_): `native.mjs ios --label-check|--try` and `tryShell.mjs` do it. A build that only
// compiled can still open to a blank page, or stay on its start-up screen.
import { execFile, spawn, spawnSync } from "node:child_process";
import {
  appendFileSync,
  closeSync,
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { LABEL_CHECK_ID, TRY_ID } from "./appIds.mjs";

/**
 * How long the app gets to show its first screen, past the launch picture, and the longest making a simulator, its
 * first start or an install may take, each. GitHub's machine takes minutes where a Mac here takes seconds (its first
 * simulator was four minutes in starting, and the page had only begun to load half a minute before the end).
 */
export const limits = (env = process.env) =>
  env.GITHUB_ACTIONS === "true"
    ? { firstScreen: 360_000, setup: 600_000 }
    : { firstScreen: 60_000, setup: 300_000 };
const LOOK_EVERY_MS = 3_000;
/** What an app's end, or its last words, take to arrive. */
const SETTLE_MS = 500;

/** What `command` prints; an error when it fails, or isn't done within `timeout`. */
export const answer = (command, args, timeout = limits().setup) => {
  // Killed outright: `spawnSync` waits for the end of one that is only asked to stop, past its time.
  const { status, stdout, stderr, error } = spawnSync(command, args, {
    encoding: "utf8",
    timeout,
    killSignal: "SIGKILL",
  });
  if (error) throw new Error(`${command} ${args.slice(0, 2).join(" ")} failed: ${error.message}`);
  if (status !== 0) throw new Error(`${command} ${args.slice(0, 2).join(" ")} failed: ${(stderr ?? "").trim()}`);
  return stdout;
};

/** As `answer`, with the script free meanwhile: what the app logs is heard, and written, as it comes. */
const answerMeanwhile = async (command, args, timeout) => {
  try {
    // At least 1 ms: none at all would be no limit.
    await promisify(execFile)(command, args, { timeout: Math.max(1, timeout), killSignal: "SIGKILL" });
  } catch (error) {
    const why = error.killed ? "it took too long" : error.stderr?.trim() || error.message;
    throw new Error(`${command} ${args.slice(0, 2).join(" ")} failed: ${why}`);
  }
};

/** Deletes a simulator, or says it is still there: never a reason to fail. */
const remove = (udid, timeout) => {
  try {
    answer("xcrun", ["simctl", "delete", udid], timeout);
  } catch (error) {
    console.error(`a simulator is still there (xcrun simctl delete ${udid}): ${error.message}`);
  }
};

/** Takes the app off a simulator and shuts it down, for the next run; one that won't is deleted. */
const putAway = (udid, id) => {
  try {
    answer("xcrun", ["simctl", "uninstall", udid, id]);
    answer("xcrun", ["simctl", "shutdown", udid]);
  } catch (error) {
    console.error(`the simulator can't be kept: ${error.message}`);
    remove(udid);
  }
};

const number = ({ name }) => Number(/^iPhone (\d+)/.exec(name)?.[1] ?? 0);

/**
 * The iPhones a simulator can be made of (`simctl list runtimes -j`), one for each iOS here, the newest iOS first: its
 * newest plain Pro, else its newest with a number. Never one named otherwise: the folding iPhone Duo has two displays,
 * and `simctl io screenshot` refuses to choose between them. GitHub's machine has an iOS with the Duo alone beside
 * one of the same version with the others, in either order.
 */
export const phonesHere = (runtimes) =>
  runtimes
    .filter((one) => one.isAvailable && /\.iOS-/.test(one.identifier))
    .sort((a, b) => b.version.localeCompare(a.version, "en", { numeric: true }))
    .flatMap((runtime) => {
      const numbered = runtime.supportedDeviceTypes.filter(number).sort((a, b) => number(b) - number(a));
      const phone = numbered.find(({ name }) => /^iPhone \d+ Pro$/.test(name)) ?? numbered[0];
      return phone ? [{ name: phone.name, type: phone.identifier, runtime: runtime.identifier }] : [];
    });

const isOf = (one, other) => one.type === other.type && one.runtime === other.runtime;

/**
 * A simulator made by `create` of the first of `phonesHere` that it takes: two runtimes of one version may share an
 * identifier, and the one it then picks may not run that phone. Gives the phone and what `create` answered. `kept`: the
 * one of an earlier run (`unused`), taken in its phone's turn: the phones before it are tried each time, so an iOS
 * added since is used. Each refusal is said as it comes: with an older iOS taken instead, nothing else would tell why.
 */
export function makePhone(runtimes, create, kept = null) {
  const refused = [];
  for (const phone of phonesHere(runtimes)) {
    if (kept && isOf(phone, kept.phone)) return { phone, device: kept.udid };
    try {
      return { phone, device: create(phone) };
    } catch (error) {
      refused.push(`${phone.name} on ${phone.runtime}: ${error.message}`);
      console.error(`no simulator of ${refused.at(-1)}`);
    }
  }
  const here = runtimes.map(({ identifier, version, isAvailable, supportedDeviceTypes }) => {
    const phones = supportedDeviceTypes.filter(({ name }) => /^iPhone/.test(name)).map(({ name }) => name);
    return `${identifier} (${version}${isAvailable ? "" : ", not available"}): ${phones.join(", ") || "no iPhone"}`;
  });
  throw new Error(
    [
      "no iPhone simulator could be made on this Mac: add an iOS in Xcode (Settings → Components)",
      ...refused,
      "the runtimes here:",
      ...here,
    ].join("\n"),
  );
}

/**
 * Whether a screen's picture (an uncompressed BMP) shows nothing: one colour throughout, the top eighth (the
 * clock) and the bottom one (the home bar) aside.
 */
export function isBlank(bmp) {
  const start = bmp.readUInt32LE(10);
  const width = bmp.readInt32LE(18);
  const rows = Math.abs(bmp.readInt32LE(22));
  const bytes = bmp.readUInt16LE(28) / 8;
  const stride = Math.ceil((width * bytes) / 4) * 4;
  const edge = Math.ceil(rows / 8);
  const low = [255, 255, 255];
  const high = [0, 0, 0];
  for (let y = edge; y < rows - edge; y++)
    for (let x = 0; x < width; x++)
      for (let c = 0; c < 3; c++) {
        const value = bmp[start + y * stride + x * bytes + c];
        low[c] = Math.min(low[c], value);
        high[c] = Math.max(high[c], value);
      }
  return high.every((value, c) => value - low[c] < 8);
}

/**
 * What the app's own log (Capacitor's) says of its start. The root asks which link it was opened by
 * (`useAppLinks`) once its first screen has taken the place of the start-up one, which is in the page before any
 * script runs. An error it logged is its first `error` line; a plugin's refusal is none, as Capacitor logs each one,
 * the app's own handling of it or not (no shared files to tidy yet).
 */
export const startedIn = (log) => ({
  ready: /To Native ->\s+App\s+getLaunchUrl\b/.test(log),
  error: /^.*(?:\[error\](?! - \{.*"errorMessage":)|JS Eval error).*$/m.exec(log)?.[0].trim() ?? null,
});

const NAME = "Caretook start check";
const OWN = new RegExp(`^${NAME} (\\d+)$`);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * This check's simulators no run has (`simctl list devices -j`): each is named for its run's process, now gone. `kept`:
 * one to use again, with its phone, the first of `phones` (`phonesHere`) that one is of, or null; `old`: the rest.
 */
export function unused(devices, phones, isAlive) {
  const free = Object.entries(devices).flatMap(([runtime, all]) =>
    all
      .filter(({ name }) => {
        const pid = OWN.exec(name)?.[1];
        return pid && !isAlive(Number(pid));
      })
      .map((device) => ({ ...device, runtime })),
  );
  const [kept = null] = phones.flatMap((phone) => {
    const one = free.find(
      ({ isAvailable, runtime, deviceTypeIdentifier: type }) => isAvailable && isOf({ type, runtime }, phone),
    );
    return one ? [{ udid: one.udid, phone }] : [];
  });
  return { kept, old: free.map(({ udid }) => udid).filter((udid) => udid !== kept?.udid) };
}

/**
 * What a turn with the kept simulator may still take, in all `setup`: each call is given what is left (`left`), and
 * the old ones it has no time to delete (`clear`) wait for the next run. So a run waiting for it knows when it ends.
 */
export function turnOf(within, now = Date.now) {
  const end = now() + within;
  // At least 1 ms: none at all would be no limit.
  const left = () => Math.max(1, end - now());
  const clear = (old, take) => {
    for (const udid of old) {
      if (now() >= end) return;
      take(udid, left());
    }
  };
  return { left, clear };
}

/**
 * The lock on this Mac's kept simulator, opened once no other run has it: closing it ends the turn. It waits out two
 * turns (`turnOf`), the one under way and that of another run already waiting.
 */
async function myTurn() {
  const folder = join(homedir(), "Library/Caches");
  mkdirSync(folder, { recursive: true });
  const file = join(folder, "caretook-start-check.lock");
  const { O_CREAT, O_NONBLOCK, O_RDWR } = constants;
  // macOS, the only system with simulators, locks as it opens (O_EXLOCK, which Node doesn't name).
  const lock = process.platform === "darwin" ? 0x20 | O_NONBLOCK : 0;
  const end = Date.now() + 2 * limits().setup;
  for (let told = false; ; told = true) {
    try {
      return openSync(file, O_RDWR | O_CREAT | lock);
    } catch (error) {
      if (error.code !== "EAGAIN") throw error;
    }
    if (Date.now() >= end)
      throw new Error(`another start check still has the kept simulator's lock (lsof ${file} names it): end it, try again`);
    if (!told) console.log(`waiting for another start check to choose its simulator (${file})`);
    await pause(500);
  }
}

/**
 * Takes over the kept simulator, now named `name`, and deletes this check's other unused ones. Gives `unused`'s
 * `kept`. One run at a time, whichever checkout it is in: of two that read the same list, both would take the same
 * one. The system frees the lock when a run ends, killed or not; a run that waits for it says so, and not for ever.
 */
async function takeKept(phones, name) {
  const lock = await myTurn();
  const turn = turnOf(limits().setup);
  try {
    const { devices } = JSON.parse(answer("xcrun", ["simctl", "list", "devices", "-j"], turn.left()));
    const { kept, old } = unused(devices, phones, isAlive);
    if (kept) answer("xcrun", ["simctl", "rename", kept.udid, name], turn.left());
    turn.clear(old, remove);
    return kept;
  } finally {
    closeSync(lock);
  }
}

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === "ESRCH") return false;
    if (error.code === "EPERM") return true;
    throw error;
  }
};

/**
 * Waits for the app's first screen: up when the app says so and the page shows something, two looks in a row, the
 * app still running and in time after the last. `app` tells its `log` and whether it `ended`; `look` takes a picture
 * within the milliseconds given and says whether it is blank. `within` is the time it has in all.
 */
export async function untilFirstScreen({ app, look, within, wait = pause, now = Date.now }) {
  const end = now() + within;
  const last = () => app.log().trim().split("\n").slice(-10).join("\n");
  const check = () => {
    const { ready, error } = startedIn(app.log());
    if (error) throw new Error(`the app failed as it started in the simulator, so it goes on no phone: ${error}`);
    if (app.ended()) throw new Error(`the app ended by itself in the simulator, so it goes on no phone:\n${last()}`);
    if (now() >= end)
      throw new Error(`the app never got to its first screen in the simulator, so it goes on no phone:\n${last()}`);
    return ready;
  };
  for (let seen = 0; seen < 2; ) {
    await wait(LOOK_EVERY_MS);
    const ready = check();
    let blank;
    try {
      blank = await look(end - now());
    } catch (error) {
      await wait(SETTLE_MS);
      check();
      throw error;
    }
    // What the app did as the picture was taken may still be on its way.
    await wait(SETTLE_MS);
    check();
    seen = ready && !blank ? seen + 1 : 0;
  }
}

/**
 * Starts `app` (id `id`) in a simulator of this check's own and waits for its first screen, whose picture goes to
 * `picture`. The simulator is kept, shut down, for the next run: a new one's first start loads the whole Mac more, and
 * for longer. A kept one's start is lighter, not light (the load over 100 for most of a minute). Nobody signs in
 * there and the app is taken off after (and before, as a killed run leaves it on), so the first screen is sign-in (or
 * the label check), with no first sync to wait on, and there is no sign-in token for the app's log to print. Two runs
 * at once have one each; one the app didn't start in is deleted, in case the fault was its own. When the app doesn't
 * start, its whole log and the last picture stay beside `picture`, as `…-failed.log` and `…-failed.png`; a run killed
 * meanwhile leaves the log as far as it got.
 */
export async function startFirst({ app, id, picture }) {
  const { runtimes } = JSON.parse(answer("xcrun", ["simctl", "list", "runtimes", "-j"]));
  const name = `${NAME} ${process.pid}`;
  const phones = phonesHere(runtimes);
  const kept = phones.length ? await takeKept(phones, name) : null;
  const failed = (kind) => picture.replace(/\.png$/, `-failed.${kind}`);
  for (const kind of ["log", "png"]) rmSync(failed(kind), { force: true });
  let device = kept?.udid;
  let work;
  let running;
  let log = "";
  let started = false;
  try {
    const create = ({ type, runtime }) => answer("xcrun", ["simctl", "create", name, type, runtime]).trim();
    const taken = makePhone(runtimes, create, kept);
    device = taken.device;
    const isKept = device === kept?.udid;
    if (kept && !isKept) remove(kept.udid);
    const which = `${isKept ? "the kept" : "a new"} simulator first (${taken.phone.name}, ${taken.phone.runtime})`;
    console.log(`starting it in ${which}`);
    work = mkdtempSync(join(tmpdir(), "start-first-"));
    // The app's log is off in every build (capacitor.config.ts); here it is on, in this copy alone.
    const config = join(app, "capacitor.config.json");
    writeFileSync(
      config,
      JSON.stringify({ ...JSON.parse(readFileSync(config, "utf8")), loggingBehavior: "debug" }),
    );
    answer("xcrun", ["simctl", "bootstatus", device, "-b"]);
    // A killed run leaves its app on, which may be the other one.
    if (isKept)
      for (const left of new Set([id, LABEL_CHECK_ID, TRY_ID])) answer("xcrun", ["simctl", "uninstall", device, left]);
    answer("xcrun", ["simctl", "install", device, app]);
    // Runs as long as the app does, printing its log.
    running = spawn("xcrun", ["simctl", "launch", "--console-pty", device, id], { stdio: ["ignore", "pipe", "pipe"] });
    const from = Date.now();
    let ended = false;
    const heard = (text) => {
      log += text;
      // On disk as it comes: a run stopped from outside (a CI job's time limit) gets no further than this.
      if (!started) appendFileSync(failed("log"), text);
    };
    for (const stream of [running.stdout, running.stderr]) stream.setEncoding("utf8").on("data", heard);
    running.on("error", (error) => ((ended = true), (log += error.message))).on("exit", () => (ended = true));
    // Judged from this run's own folder; `picture` is only where the last one is left to be looked at.
    const screen = join(work, "screen.png");
    const small = join(work, "small.bmp");
    await untilFirstScreen({
      within: limits().firstScreen,
      app: { log: () => log, ended: () => ended },
      look: async (within) => {
        const end = Date.now() + within;
        await answerMeanwhile("xcrun", ["simctl", "io", device, "screenshot", screen], within);
        const shrink = ["-z", "160", "80", "-s", "format", "bmp", screen, "--out", small];
        await answerMeanwhile("sips", shrink, end - Date.now());
        return isBlank(readFileSync(small));
      },
    });
    copyFileSync(screen, picture);
    started = true;
    const took = Math.round((Date.now() - from) / 1000);
    console.log(`it starts (${took} s): look at its first screen before it goes on a phone: ${picture}`);
  } catch (error) {
    writeFileSync(failed("log"), `${error.message}\n\n${log}`);
    const last = work && join(work, "screen.png");
    if (last && existsSync(last)) copyFileSync(last, failed("png"));
    console.error(`what it logged and last showed: ${failed("log")}`);
    throw error;
  } finally {
    running?.kill();
    if (started) rmSync(failed("log"), { force: true });
    if (work) rmSync(work, { recursive: true, force: true });
    if (device) {
      if (started) putAway(device, id);
      else remove(device);
    }
  }
}
