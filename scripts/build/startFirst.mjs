// An iPhone app is started in the simulator, and its first screen seen, before the same code goes on a phone
// (ops/native-apps.md, _Start it first_): `native.mjs ios --label-check|--try` does it. A build that only
// compiled can still open to a blank page, or stay on its start-up screen.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** How long the app gets to show its first screen, past the launch picture. */
const FIRST_SCREEN_MS = 60_000;
const LOOK_EVERY_MS = 3_000;
/** The longest making a simulator, its first start or an install may take, each. */
const SETUP_MS = 300_000;

const answer = (command, args, timeout = SETUP_MS) => {
  const { status, stdout, stderr, error } = spawnSync(command, args, { encoding: "utf8", timeout });
  if (error) throw new Error(`${command} ${args.slice(0, 2).join(" ")} failed: ${error.message}`);
  if (status !== 0) throw new Error(`${command} ${args.slice(0, 2).join(" ")} failed: ${(stderr ?? "").trim()}`);
  return stdout;
};

/** The newest iOS here, and an iPhone it runs on, to make a simulator of (`simctl list runtimes -j`). */
export function newestPhone(runtimes) {
  const [runtime] = runtimes
    .filter((one) => one.isAvailable && /\.iOS-/.test(one.identifier))
    .sort((a, b) => b.version.localeCompare(a.version, "en", { numeric: true }));
  const phone = runtime?.supportedDeviceTypes.find(({ name }) => /^iPhone/.test(name));
  if (!phone) throw new Error("no iPhone simulator on this Mac: add an iOS in Xcode (Settings → Components)");
  return { name: phone.name, type: phone.identifier, runtime: runtime.identifier };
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

/**
 * Starts `app` (id `id`) in a simulator made for it and waits for its first screen, whose picture goes to `picture`.
 * A new simulator holds no account: the first screen is sign-in (or the label check), with no first sync to wait
 * on, and there is no sign-in token for the app's log to print. Deleted after, whatever happened.
 */
export async function startFirst({ app, id, picture }) {
  const phone = newestPhone(JSON.parse(answer("xcrun", ["simctl", "list", "runtimes", "-j"])).runtimes);
  console.log(`starting it in a new simulator first (${phone.name})`);
  const device = answer("xcrun", ["simctl", "create", "Caretook start check", phone.type, phone.runtime]).trim();
  const work = mkdtempSync(join(tmpdir(), "start-first-"));
  let running;
  try {
    // The app's log is off in every build (capacitor.config.ts); here it is on, in this copy alone.
    const config = join(app, "capacitor.config.json");
    writeFileSync(
      config,
      JSON.stringify({ ...JSON.parse(readFileSync(config, "utf8")), loggingBehavior: "debug" }),
    );
    answer("xcrun", ["simctl", "bootstatus", device, "-b"]);
    answer("xcrun", ["simctl", "install", device, app]);
    // Runs as long as the app does, printing its log.
    running = spawn("xcrun", ["simctl", "launch", "--console-pty", device, id], { stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    let ended = false;
    for (const from of [running.stdout, running.stderr])
      from.setEncoding("utf8").on("data", (text) => (log += text));
    running.on("error", (error) => ((ended = true), (log += error.message))).on("exit", () => (ended = true));
    const last = () => log.trim().split("\n").slice(-10).join("\n");
    const small = join(work, "small.bmp");
    const end = Date.now() + FIRST_SCREEN_MS;
    const left = () => Math.max(1, end - Date.now());
    // Its first screen is up when the app says so and the page shows something, two looks in a row.
    for (let seen = 0; seen < 2; ) {
      await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY_MS));
      if (ended) throw new Error(`the app ended by itself in the simulator, so it goes on no phone:\n${last()}`);
      const { ready, error } = startedIn(log);
      if (error) throw new Error(`the app failed as it started in the simulator, so it goes on no phone: ${error}`);
      if (Date.now() > end)
        throw new Error(
          `the app never got to its first screen in the simulator, so it goes on no phone: ${picture}\n${last()}`,
        );
      answer("xcrun", ["simctl", "io", device, "screenshot", picture], left());
      answer("sips", ["-z", "160", "80", "-s", "format", "bmp", picture, "--out", small], left());
      seen = ready && !isBlank(readFileSync(small)) ? seen + 1 : 0;
    }
    console.log(`it starts: look at its first screen before it goes on a phone: ${picture}`);
  } finally {
    running?.kill();
    rmSync(work, { recursive: true, force: true });
    try {
      answer("xcrun", ["simctl", "delete", device]);
    } catch (error) {
      console.error(`its simulator is still there (xcrun simctl delete ${device}): ${error.message}`);
    }
  }
}
