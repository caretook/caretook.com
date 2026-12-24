import { isNativeApp } from "~/lib/native/platform";

// The display try's counting, and the label check's own plugin for it (ios/App/App/DisplayTry.swift), compiled
// into that build alone: one photo of a device's screen, taken on the phone's own camera screen and read several
// ways. A photo the person counts is kept on the phone for the Mac to fetch (the user's word, 2026-12-24: kept on
// their Mac to review again, never committed). What is read can be a person's own
// reading: it is shown once, judged by them, and dropped. Nothing here logs, and only counts are kept.

/** The ways a photo is read, in the order they are asked for and shown (DisplayArms.swift). */
export const ARMS = ["still", "raw", "thickDark", "thickLight"] as const;
export type Arm = (typeof ARMS)[number];
export const ARM_NAMES: Record<Arm, string> = {
  still: "As it is",
  raw: "No word fixing",
  thickDark: "Dark digits thickened",
  thickLight: "Light digits thickened",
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
  /** Counted photos kept on the phone for the Mac. */
  keptPhotos?: number;
  /** Photos taken, judged or not, by who gave them. */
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
/** `by`: who gave the photo: the phone's camera screen, or its photo library where there is no camera. */
export type PhotoTaken = { ok: true; by: "phone" | "library" } | { failed: string };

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
  take(): Promise<PhotoTaken>;
  read(options: { way: Arm }): Promise<ArmRead>;
  keep(options: { id: string }): Promise<{ ok: true } | { failed: string }>;
  drop(): Promise<void>;
};

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ DisplayTry: DisplayTryPlugin }> | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    DisplayTry: registerPlugin<DisplayTryPlugin>("DisplayTry"),
  })));

/** `late` after `ms`, unless `work` answers first: no reading may hold the page. */
function within<T>(work: Promise<T>, ms: number, late: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(late), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/** The longest one way of reading may take. */
export const READ_LIMIT_MS = 6000;

/**
 * The phone's own camera screen, for one photo, kept on the phone's side for `readWay`. It has no time limit:
 * the person is holding the camera. `cancelled`: they closed it.
 */
export async function takePhoto(): Promise<PhotoTaken> {
  if (!isNativeApp()) return { failed: "unsupported" };
  try {
    return await (await load()).DisplayTry.take();
  } catch {
    // Another build than the label check's, or Android: no plugin.
    return { failed: "unsupported" };
  }
}

/** The photo read one way. */
export async function readWay(way: Arm): Promise<ArmRead> {
  try {
    const { DisplayTry } = await load();
    return await within(DisplayTry.read({ way }), READ_LIMIT_MS, { failed: "timeout" });
  } catch {
    return { failed: "failed" };
  }
}

export const PHOTO_FOLDER = "display-try/photos";

/** What is kept beside a counted photo: which device it was, and what the person said of each way. Nothing read. */
export type KeptPhoto = {
  kind: "caretook-display-photo";
  id: string;
  build: string;
  device: Device;
  real: boolean;
  outcomes: Partial<Record<Arm, Outcome>>;
};

/** The outcomes of one judged photo, each way: its own (nothing, failed) or the person's tap. */
export const outcomesOf = (
  reads: Record<Arm, ArmRead>,
  judged: Partial<Record<Arm, Verdict>>,
): Partial<Record<Arm, Outcome>> =>
  Object.fromEntries(ARMS.flatMap((arm) => [[arm, ownOutcome(reads[arm]) ?? judged[arm]]]));

/** Keeps the counted photo on the phone, with its note, for the Mac to fetch. Says whether it was kept. */
export async function keepPhoto(note: KeptPhoto): Promise<boolean> {
  try {
    const kept = await (await load()).DisplayTry.keep({ id: note.id });
    if (!("ok" in kept)) return false;
    const { Directory, Encoding, Filesystem } = await import("@capacitor/filesystem");
    await Filesystem.writeFile({
      path: `${PHOTO_FOLDER}/${note.id}.json`,
      data: JSON.stringify(note),
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    return true;
  } catch {
    return false;
  }
}

/** The photo is forgotten. */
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
