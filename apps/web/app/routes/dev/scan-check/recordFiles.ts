import type { Directory } from "@capacitor/filesystem";
import type { RecordedPhoto, ScanRecording } from "~/lib/scan/recording";
import type { HeldPhoto } from "./recordSession";

import { toBase64 } from "@caretook/data/domain";
import { nativePlatform } from "~/lib/native/platform";
import { PHOTO_FILE, photoFile } from "~/lib/scan/recording";
import { outOfBackups } from "./displayTry";

// Where the label check keeps its recordings and their photos on the phone until a cable fetches them (pnpm
// scan:pull). On an iPhone that is the check app's own support folder, which the phone never empties by itself, and
// only once the phone confirms that it stays out of its backups; on any other phone the app's caches, which no backup
// takes. The one writer of a recording there is: only this route imports it
// (scripts/scan-check/recorderScope.test.mjs), so Caretook itself can never keep what it reads.

/** The folder's name; the pull reads it by this name (scripts/scan-check/pullRecordings.mjs). */
export const RECORDINGS_FOLDER = "scan-recordings";
/** The pull's list of the files it has: each is deleted when the app next opens (a cable can copy, not delete). */
const PULLED_FILE = "pulled.json";
/** A recording's own file, and nothing else in the folder or beyond it. */
const RECORDING_FILE = /^[0-9a-fA-F-]{36}\.json$/;

const load = async () => {
  const { Directory, Encoding, Filesystem } = await import("@capacitor/filesystem");
  return { Filesystem, Encoding, Directory };
};
type Place = { directory: Directory; path: string };

/** The caches, where every recording was kept before, and still is but on an iPhone. */
const caches = async () => ({ directory: (await load()).Directory.Cache, path: RECORDINGS_FOLDER });
/** Where recordings are kept. Throws where an iPhone doesn't confirm that no backup takes the folder. */
async function place() {
  if (nativePlatform() !== "ios") return caches();
  if (!(await outOfBackups(RECORDINGS_FOLDER)))
    throw new Error("the phone didn't confirm that the recordings' folder stays out of its backups");
  // Made by that very question, if it wasn't there.
  return { directory: (await load()).Directory.Library, path: `Application Support/${RECORDINGS_FOLDER}` };
}

/**
 * Every file in a recordings folder, by name. No folder yet is none, and its parent's own listing says so: a folder
 * that is there and can't be read throws, since "none" would hide real label text still on the phone.
 */
async function namesIn({ directory, path }: Place) {
  const { Filesystem } = await load();
  const parent = path.split("/").slice(0, -1).join("/");
  const { files: beside } = await Filesystem.readdir({ path: parent, directory });
  if (!beside.some(({ name }) => name === RECORDINGS_FOLDER)) return [];
  const { files: found } = await Filesystem.readdir({ path, directory });
  return found.map(({ name }) => name);
}

const sha256 = async (bytes: Uint8Array<ArrayBuffer>) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

/** Keeps a recording in a file of its own, each of its photos in one beside it: all of it, or nothing. */
export async function saveRecording(
  recording: ScanRecording,
  held: readonly HeldPhoto[] = [],
): Promise<void> {
  const { Filesystem, Encoding } = await load();
  const { directory, path } = await place();
  const id = crypto.randomUUID();
  const photos: RecordedPhoto[] = [];
  const written: string[] = [];
  try {
    for (const { picture, seen } of held) {
      const bytes = new Uint8Array(await picture.arrayBuffer());
      const file = photoFile(id, photos.length + 1, picture.type);
      written.push(file);
      // With no encoding the bytes are written, not their base64.
      await Filesystem.writeFile({
        path: `${path}/${file}`,
        data: toBase64(bytes),
        directory,
        recursive: true,
      });
      photos.push({ ...seen, file, bytes: bytes.length, sha256: await sha256(bytes) });
    }
    // The recording last: a scan is kept once its own file is.
    await Filesystem.writeFile({
      path: `${path}/${id}.json`,
      data: JSON.stringify({ ...recording, ...(photos.length > 0 && { photos }) }),
      directory,
      encoding: Encoding.UTF8,
      recursive: true,
    });
  } catch (error) {
    // Photos with no recording are of no use. One that stays all the same goes when the app next opens.
    for (const file of [...written, `${id}.json`])
      await Filesystem.deleteFile({ path: `${path}/${file}`, directory }).catch(() => {});
    throw error;
  }
}

/** Those kept in the caches by an app from before, moved to where they are kept now. */
async function moveOld(from: Place, to: Place) {
  if (from.directory === to.directory) return;
  const { Filesystem } = await load();
  for (const name of (await namesIn(from)).filter((one) => RECORDING_FILE.test(one)))
    await Filesystem.rename({
      from: `${from.path}/${name}`,
      to: `${to.path}/${name}`,
      directory: from.directory,
      toDirectory: to.directory,
    });
}

/** How many recordings are still on the phone. */
export const countRecordings = async () =>
  (await namesIn(await place())).filter((name) => RECORDING_FILE.test(name)).length;

/** Deletes the recordings in a folder that the pull's list there says it has, with their photos, then the list. */
async function forgetIn(where: Place): Promise<number> {
  const { Filesystem, Encoding } = await load();
  const { directory } = where;
  const inFolder = await namesIn(where);
  const drop = (name: string) => Filesystem.deleteFile({ path: `${where.path}/${name}`, directory });
  const photosOf = (name: string) =>
    inFolder.filter((one) => PHOTO_FILE.test(one) && one.startsWith(name.slice(0, 36)));
  let gone = 0;
  // No list: nothing was pulled. One that is there and can't be read throws, as a failed delete does.
  if (inFolder.includes(PULLED_FILE)) {
    const { data } = await Filesystem.readFile({
      path: `${where.path}/${PULLED_FILE}`,
      directory,
      encoding: Encoding.UTF8,
    });
    const names: unknown = JSON.parse(typeof data === "string" ? data : await data.text());
    const pulled = inFolder.filter(
      (name) => RECORDING_FILE.test(name) && Array.isArray(names) && names.includes(name),
    );
    for (const name of pulled) {
      // The photos first: what names them stays until they are gone.
      for (const photo of photosOf(name)) await drop(photo);
      await drop(name);
    }
    await drop(PULLED_FILE);
    gone = pulled.length;
  }
  // Left by an app closed as it saved: never said to be kept, and of no use without the recording.
  const orphans = inFolder.filter(
    (name) => PHOTO_FILE.test(name) && !inFolder.includes(`${name.slice(0, 36)}.json`),
  );
  for (const name of orphans) await drop(name);
  return gone;
}

/** Deletes the recordings the last pull said it has, wherever they were kept. Answers how many went. */
export async function forgetPulled(): Promise<number> {
  const [old, now] = [await caches(), await place()];
  const gone = old.directory === now.directory ? 0 : await forgetIn(old);
  await moveOld(old, now);
  return gone + (await forgetIn(now));
}
