import { MemoryVFS } from "@journeyapps/wa-sqlite/src/examples/MemoryVFS.js";

// A new test database starts as a copy of the page's first one, as that was once PowerSync had opened it and
// before anything was written: creating the device schema (some 270 tables, views, indexes and triggers) is most
// of what opening one costs, and every test opens one. PowerSync still opens the copy as it opens any database,
// and compares its schema with the app's. What a copy shares with the first is PowerSync's client id, which only a
// device that connects sends.

type MemoryFile = { pathname: string; flags: number; size: number; data: ArrayBuffer };
type MemoryFiles = {
  mapNameToFile: Map<string, MemoryFile>;
  jOpen: (name: string | null, id: number, flags: number, out: DataView) => number;
};

const TEST_DATABASE = /^\/test-device-[0-9a-f-]+\.sqlite$/;

let template: ArrayBuffer | null = null;
/** The first databases' files, until one of them is the template. */
const opened = new Map<string, MemoryFile>();

const files = MemoryVFS.prototype as unknown as MemoryFiles;
const jOpen = files.jOpen;
files.jOpen = function (name, id, flags, out) {
  const path = name ? new URL(name, "file://").pathname : "";
  const ours = TEST_DATABASE.test(path);
  if (ours && template && !this.mapNameToFile.has(path))
    this.mapNameToFile.set(path, {
      pathname: path,
      flags,
      size: template.byteLength,
      data: template.slice(0),
    });
  const result = jOpen.call(this, name, id, flags, out);
  const file = this.mapNameToFile.get(path);
  if (ours && !template && file) opened.set(path, file);
  return result;
};

/** Keep the database just opened as `dbFilename`, still empty, for the next ones to start from. */
export const keepTemplate = (dbFilename: string) => {
  const file = opened.get(`/${dbFilename}`);
  if (template || !file) return;
  template = file.data.slice(0, file.size);
  opened.clear();
};
