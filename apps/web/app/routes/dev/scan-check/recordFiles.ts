import type { ScanRecording } from "~/lib/scan/recording";

// Where the label check keeps its recordings on the phone until a cable fetches them (pnpm scan:pull): the check
// app's own caches, which no backup takes. The one writer of a recording there is: only this route imports it
// (scripts/scan-check/recorderScope.test.mjs), so Caretook itself can never keep what it reads.

/** The folder in the app's caches; the pull reads it by this name (scripts/scan-check/device.mjs). */
export const RECORDINGS_FOLDER = "scan-recordings";
/** The pull's list of the files it has: each is deleted when the app next opens (a cable can copy, not delete). */
const PULLED_FILE = "pulled.json";
/** A recording's own file, and nothing else in the folder or beyond it. */
const RECORDING_FILE = /^[0-9a-fA-F-]{36}\.json$/;

const files = async () => {
  const { Directory, Encoding, Filesystem } = await import("@capacitor/filesystem");
  return { Filesystem, Encoding, directory: Directory.Cache };
};

/** Keeps a recording, in a file of its own. */
export async function saveRecording(recording: ScanRecording): Promise<void> {
  const { Filesystem, Encoding, directory } = await files();
  await Filesystem.writeFile({
    path: `${RECORDINGS_FOLDER}/${crypto.randomUUID()}.json`,
    data: JSON.stringify(recording),
    directory,
    encoding: Encoding.UTF8,
    recursive: true,
  });
}

const recordingNames = async () => {
  const { Filesystem, directory } = await files();
  try {
    const { files: found } = await Filesystem.readdir({ path: RECORDINGS_FOLDER, directory });
    return found.map(({ name }) => name).filter((name) => RECORDING_FILE.test(name));
  } catch {
    // No folder yet: nothing was recorded.
    return [];
  }
};

/** How many recordings are still on the phone. */
export const countRecordings = async () => (await recordingNames()).length;

/** Deletes the recordings the last pull said it has, then its list. Answers how many went. */
export async function forgetPulled(): Promise<number> {
  const { Filesystem, Encoding, directory } = await files();
  const path = `${RECORDINGS_FOLDER}/${PULLED_FILE}`;
  let names: unknown;
  try {
    const { data } = await Filesystem.readFile({ path, directory, encoding: Encoding.UTF8 });
    names = JSON.parse(typeof data === "string" ? data : await data.text());
  } catch {
    // No list, or one that can't be read: nothing was pulled.
    return 0;
  }
  const here = new Set(await recordingNames());
  const pulled = Array.isArray(names) ? names.filter((name): name is string => here.has(name as string)) : [];
  for (const name of pulled) await Filesystem.deleteFile({ path: `${RECORDINGS_FOLDER}/${name}`, directory });
  await Filesystem.deleteFile({ path, directory });
  return pulled.length;
}
