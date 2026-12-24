import { isNativeApp } from "~/lib/native/platform";
import type { DISPLAY_PHOTO_KIND } from "./displayTryNames";

import {
  DISPLAY_TRY_KIND,
  PHOTOS_FOLDER,
  RESULT_FILE,
  RESULT_FOLDER,
  SETS,
  SETS_FOLDER,
} from "./displayTryNames";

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

export const DEVICES = ["thermometer", "cuff", "oximeter", "scale", "glucose"] as const;
export type Device = (typeof DEVICES)[number];
export const DEVICE_NAMES: Record<Device, string> = {
  thermometer: "Thermometer",
  cuff: "BP cuff",
  oximeter: "Oximeter",
  scale: "Scale",
  glucose: "Glucose meter",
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
  kind: typeof DISPLAY_TRY_KIND;
  build: string;
  /** Snaps judged, by "<device> <real|picture>", and each arm's outcomes among them. */
  snaps: Record<string, number>;
  tallies: Record<string, Partial<Record<Arm, ArmTally>>>;
  /** Snaps that gave no photo at all, by the kind of failure. */
  failed: Record<string, number>;
  /** Counted photos kept on the phone for the Mac. */
  keptPhotos?: number;
  /** Whether the phone says the photos' folder is kept out of its backups, as last asked. */
  photosOutOfBackups?: boolean;
  /** Photos taken, judged or not, by who gave them. */
  stills?: Record<string, number>;
};

export const emptyResult = (build: string): DisplayTryResult => ({
  kind: DISPLAY_TRY_KIND,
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
  keep(options: {
    id: string;
    note: KeptPhoto;
    folder: string;
  }): Promise<{ ok: true; original: boolean } | { failed: string }>;
  guard(options: { folder: string }): Promise<{ excluded: boolean } | { failed: string }>;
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

/** What is kept beside a counted photo: which device it was, and what the person said of each way. Nothing read. */
export type KeptPhoto = {
  kind: typeof DISPLAY_PHOTO_KIND;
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

/**
 * Keeps the counted photo on the phone (as it was read, and the whole photo it was cut from) with its note, for
 * the Mac to fetch. Says whether it was kept.
 */
export async function keepPhoto(note: KeptPhoto): Promise<boolean> {
  try {
    return "ok" in (await (await load()).DisplayTry.keep({ id: note.id, note, folder: PHOTOS_FOLDER }));
  } catch {
    return false;
  }
}

/**
 * Whether the phone says the photos' folder is kept out of its backups: asked for, then read back. Null where
 * there is no plugin to ask.
 */
export async function photosOutOfBackups(): Promise<boolean | null> {
  try {
    const plugin = (await load()).DisplayTry;
    const answer = await plugin.guard({ folder: PHOTOS_FOLDER });
    // The picture sets' folders too, made here by the app so that they are its own (displayTryNames.ts). Their
    // answer isn't the photos': a set that couldn't be guarded says so when it is read.
    for (const set of SETS) await plugin.guard({ folder: `${SETS_FOLDER}/${set}` }).catch(() => undefined);
    return "excluded" in answer ? answer.excluded : false;
  } catch {
    return null;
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

/**
 * What this build has counted so far on this phone, or a fresh count. `setAside`: a file of counts was there and
 * couldn't be read; it was moved aside under another name, never written over, for the person to be told.
 */
export async function kept(build: string): Promise<{ result: DisplayTryResult; setAside: boolean }> {
  const { Directory, Encoding, Filesystem } = await import("@capacitor/filesystem");
  const directory = Directory.Cache;
  const fresh = { result: emptyResult(build), setAside: false };
  // No folder or no file yet is a fresh count; any failure past that is said.
  const { files: caches } = await Filesystem.readdir({ path: "", directory });
  if (!caches.some(({ name }) => name === RESULT_FOLDER)) return fresh;
  const { files } = await Filesystem.readdir({ path: RESULT_FOLDER, directory });
  if (!files.some(({ name }) => name === RESULT_FILE)) return fresh;
  const path = `${RESULT_FOLDER}/${RESULT_FILE}`;
  try {
    const { data } = await Filesystem.readFile({ path, directory, encoding: Encoding.UTF8 });
    const result = JSON.parse(typeof data === "string" ? data : "") as DisplayTryResult;
    if (result.kind !== DISPLAY_TRY_KIND) throw new Error("not a display try's counts");
    // Another build's counts stay another build's: this one starts its own.
    return result.build === build ? { result, setAside: false } : fresh;
  } catch {
    await Filesystem.rename({
      from: path,
      to: `${RESULT_FOLDER}/unreadable-${Date.now()}.json`,
      directory,
      toDirectory: directory,
    });
    return { ...fresh, setAside: true };
  }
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
