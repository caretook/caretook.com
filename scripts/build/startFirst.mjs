// An iPhone app is started in the simulator, and its first screen seen, before the same code goes on a phone
// (ops/native-apps.md, _Start it first_): `native.mjs ios --label-check|--try --start-first`. A build that only
// compiled can still open to a blank page.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** How long the app gets to show its first screen, past the launch picture. */
const FIRST_SCREEN_MS = 60_000;
const LOOK_EVERY_MS = 3_000;

const answer = (command, args) => {
  const { status, stdout, stderr } = spawnSync(command, args, { encoding: "utf8" });
  if (status !== 0) throw new Error(`${command} ${args.slice(0, 2).join(" ")} failed: ${(stderr ?? "").trim()}`);
  return stdout;
};

/** The iPhone simulator to use: one that is running, else the newest system's first. */
export function pickSimulator(devices) {
  const phones = Object.entries(devices)
    .filter(([runtime]) => /\.iOS-/.test(runtime))
    .sort(([a], [b]) => b.localeCompare(a, "en", { numeric: true }))
    .flatMap(([, list]) => list)
    .filter((one) => one.isAvailable && /^iPhone/.test(one.name));
  const one = phones.find(({ state }) => state === "Booted") ?? phones[0];
  if (!one) throw new Error("no iPhone simulator on this Mac: add one in Xcode (Settings → Components)");
  return { id: one.udid, name: one.name, running: one.state === "Booted" };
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

/** Installs `app` (id `id`) in a simulator, starts it and waits for its first screen, whose picture goes to `picture`. */
export async function startFirst({ app, id, picture }) {
  const simulator = pickSimulator(JSON.parse(answer("xcrun", ["simctl", "list", "devices", "-j"])).devices);
  const simctl = (...args) => answer("xcrun", ["simctl", ...args]);
  const work = mkdtempSync(join(tmpdir(), "start-first-"));
  console.log(`starting it in the simulator first (${simulator.name})`);
  try {
    simctl("bootstatus", simulator.id, "-b");
    simctl("install", simulator.id, app);
    simctl("launch", "--terminate-running-process", simulator.id, id);
    const small = join(work, "small.bmp");
    // The launch picture isn't the first screen: it shows for a moment, so two looks in a row must see something.
    for (let seen = 0, waited = 0; seen < 2; waited += LOOK_EVERY_MS) {
      if (waited >= FIRST_SCREEN_MS)
        throw new Error(`the app opened to a blank page in the simulator, so it goes on no phone: ${picture}`);
      await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY_MS));
      if (!simctl("spawn", simulator.id, "launchctl", "list").includes(id))
        throw new Error("the app ended by itself in the simulator, so it goes on no phone");
      simctl("io", simulator.id, "screenshot", picture);
      answer("sips", ["-z", "160", "80", "-s", "format", "bmp", picture, "--out", small]);
      seen = isBlank(readFileSync(small)) ? 0 : seen + 1;
    }
    console.log(`it starts: look at its first screen before it goes on a phone: ${picture}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
    // One that was running already is someone's: left as it was.
    if (!simulator.running) spawnSync("xcrun", ["simctl", "shutdown", simulator.id], { stdio: "ignore" });
  }
}
