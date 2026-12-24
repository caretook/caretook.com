import type { ScanBox, ScanLine } from "@caretook/data/domain";

import { isNativeApp } from "~/lib/native/platform";

// The display try's counting, and the label check's own plugin for it (ios/App/App/DisplayTry.swift), compiled
// into that build alone: one still of a device's screen, read several ways. What is read can be a person's own
// reading: it is shown once, judged by them, and dropped. Nothing here logs, and only counts are kept.

/** The ways a snap is read: the live reader's rows in the frame, then the still's (DisplayArms.swift). */
export const ARMS = ["live", "still", "raw", "thickDark", "thickLight"] as const;
export type Arm = (typeof ARMS)[number];
export const ARM_NAMES: Record<Arm, string> = {
  live: "Live view",
  still: "Photo",
  raw: "Photo, no word fixing",
  thickDark: "Photo, dark digits thickened",
  thickLight: "Photo, light digits thickened",
};

export const DEVICES = ["thermometer", "cuff", "oximeter", "scale"] as const;
export type Device = (typeof DEVICES)[number];
export const DEVICE_NAMES: Record<Device, string> = {
  thermometer: "Thermometer",
  cuff: "BP cuff",
  oximeter: "Oximeter",
  scale: "Scale",
};

/** What the person says of an arm's rows; an arm that read nothing counts itself, and one that failed too. */
export const VERDICTS = ["allRight", "someMissing", "wrongNumber"] as const;
export type Verdict = (typeof VERDICTS)[number];
export const VERDICT_NAMES: Record<Verdict, string> = {
  allRight: "All right",
  someMissing: "Some missing",
  wrongNumber: "A wrong number",
};
export type Outcome = Verdict | "nothing" | "failed";
export type ArmTally = Record<Outcome, number>;

/** What the phone keeps for the Mac to fetch (scripts/scan-check/pullDisplayTry.mjs): counts and fixed words. */
export type DisplayTryResult = {
  kind: "caretook-display-try";
  build: string;
  /** Snaps judged, by "<device> <real|picture>", and each arm's outcomes among them. */
  snaps: Record<string, number>;
  tallies: Record<string, Partial<Record<Arm, ArmTally>>>;
  /** Snaps that gave no photo at all, by the kind of failure. */
  failed: Record<string, number>;
  /** Stills taken, judged or not, by the camera that gave them. */
  stills?: Record<string, number>;
};

export const emptyResult = (build: string): DisplayTryResult => ({
  kind: "caretook-display-try",
  build,
  snaps: {},
  tallies: {},
  failed: {},
});

export type ArmRead = { rows: string[] } | { failed: string };
/** `by`: which camera gave the still: the scanner's own, or a session of ours after the scanner's failed. */
export type SnapRead = { ok: true; by: "scanner" | "own" } | { failed: string };
/** The ways a still is read, in the order they are asked for (DisplayArms.swift). */
export const STILL_ARMS = ["still", "raw", "thickDark", "thickLight"] as const satisfies readonly Arm[];

/** The live reader's rows whose middle is in the frame, top to bottom. */
export function rowsInBox(lines: readonly ScanLine[], box: ScanBox): string[] {
  return lines
    .filter(({ box: at }) => {
      if (!at) return false;
      const x = at.x + at.width / 2;
      const y = at.y + at.height / 2;
      return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
    })
    .sort((a, b) => (a.box?.y ?? 0) - (b.box?.y ?? 0))
    .map((line) => line.text);
}

/** An arm's outcome with no word from the person: it failed, or read nothing. Null: theirs to judge. */
export const ownOutcome = (read: ArmRead): Outcome | null =>
  "failed" in read ? "failed" : read.rows.some((row) => row.trim()) ? null : "nothing";

/** The result with one judged snap added. `judged` has every arm the person was shown. */
export function withSnap(
  result: DisplayTryResult,
  device: Device,
  real: boolean,
  reads: Record<Arm, ArmRead>,
  judged: Partial<Record<Arm, Verdict>>,
): DisplayTryResult {
  const key = `${device} ${real ? "real" : "picture"}`;
  const tally = { ...result.tallies[key] };
  for (const arm of ARMS) {
    const outcome = ownOutcome(reads[arm]) ?? judged[arm];
    if (!outcome) throw new Error(`${arm} isn't judged`);
    const before = tally[arm] ?? { allRight: 0, someMissing: 0, wrongNumber: 0, nothing: 0, failed: 0 };
    tally[arm] = { ...before, [outcome]: before[outcome] + 1 };
  }
  return {
    ...result,
    snaps: { ...result.snaps, [key]: (result.snaps[key] ?? 0) + 1 },
    tallies: { ...result.tallies, [key]: tally },
  };
}

/** The result with one still taken, by the camera that gave it. */
export const withStill = (result: DisplayTryResult, by: string): DisplayTryResult => ({
  ...result,
  stills: { ...result.stills, [by]: (result.stills?.[by] ?? 0) + 1 },
});

export const withFailure = (result: DisplayTryResult, why: string): DisplayTryResult => ({
  ...result,
  failed: { ...result.failed, [why]: (result.failed[why] ?? 0) + 1 },
});

type DisplayTryPlugin = {
  snap(options: { box: ScanBox }): Promise<SnapRead>;
  read(options: { way: Arm }): Promise<ArmRead>;
  drop(): Promise<void>;
};

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ DisplayTry: DisplayTryPlugin }> | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    DisplayTry: registerPlugin<DisplayTryPlugin>("DisplayTry"),
  })));

/** `late` after `ms`, unless `work` answers first: no call to the phone may hold the page. */
function within<T>(work: Promise<T>, ms: number, late: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(late), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/** The longest a still may take: the scanner's two tries, then a camera of our own that starts, settles and takes it. */
const SNAP_LIMIT_MS = 12_000;
/** The longest one way of reading may take. */
export const READ_LIMIT_MS = 6000;

/** One still of what is in the frame, kept on the phone's side for `readWay`. The camera must be running. */
export async function snapDisplay(box: ScanBox): Promise<SnapRead> {
  if (!isNativeApp()) return { failed: "unsupported" };
  try {
    const { DisplayTry } = await load();
    return await within(DisplayTry.snap({ box }), SNAP_LIMIT_MS, { failed: "timeout" });
  } catch {
    // Another build than the label check's, or Android: no plugin.
    return { failed: "unsupported" };
  }
}

/** The still read one way. */
export async function readWay(way: Arm): Promise<ArmRead> {
  try {
    const { DisplayTry } = await load();
    return await within(DisplayTry.read({ way }), READ_LIMIT_MS, { failed: "timeout" });
  } catch {
    return { failed: "failed" };
  }
}

/** The still is forgotten. */
export async function dropStill(): Promise<void> {
  try {
    await (await load()).DisplayTry.drop();
  } catch {
    // No plugin: nothing was kept.
  }
}

export const RESULT_FOLDER = "display-try";
export const RESULT_FILE = "result.json";

/** What this build has counted so far on this phone, or a fresh count. */
export async function kept(build: string): Promise<DisplayTryResult> {
  const { Directory, Encoding, Filesystem } = await import("@capacitor/filesystem");
  try {
    const { data } = await Filesystem.readFile({
      path: `${RESULT_FOLDER}/${RESULT_FILE}`,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    const result = JSON.parse(typeof data === "string" ? data : "") as DisplayTryResult;
    if (result.kind === "caretook-display-try" && result.build === build) return result;
  } catch {
    // None yet.
  }
  return emptyResult(build);
}

export async function keep(result: DisplayTryResult): Promise<void> {
  const { Directory, Encoding, Filesystem } = await import("@capacitor/filesystem");
  await Filesystem.writeFile({
    path: `${RESULT_FOLDER}/${RESULT_FILE}`,
    data: JSON.stringify(result),
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
    recursive: true,
  });
}
