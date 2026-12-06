// Tracked paths that differ only in case. On a case-insensitive file system (macOS's
// default) two such files share one place on disk, so a checkout or merge silently
// keeps one of them. Pure: a path list in, the clashes out. Its test reads the repo.

/**
 * @typedef {object} CaseClash
 * @property {"file" | "folder"} kind what clashes: file names, or a folder (with a file or folder)
 * @property {string[]} names the spellings, each a path from the root (sorted)
 * @property {string[]} paths for each spelling, one tracked path that has it
 */

/**
 * The names equal ignoring case but spelled differently. A folder clash (`Foo/a.ts`
 * and `foo/b.ts`) is reported once, at the folder, not again for the files under it.
 * @param {readonly string[]} paths tracked paths, `/`-separated
 * @returns {CaseClash[]} sorted by the first spelling
 */
export function caseClashes(paths) {
  /** @type {Map<string, { kind: "file" | "folder", spellings: Map<string, string> }>} */
  const byKey = new Map();
  for (const path of paths) {
    const parts = path.split("/");
    // The parent stays lower-case, so a clash below a clashing folder groups with it.
    let parentKey = "";
    parts.forEach((part, i) => {
      const kind = i === parts.length - 1 ? "file" : "folder";
      // No trailing `/` in the key: a file `foo` and a folder `Foo/` clash on disk too.
      const key = `${parentKey}${part.toLowerCase()}`;
      const spelling = `${parts.slice(0, i).join("/")}${i ? "/" : ""}${part}${kind === "folder" ? "/" : ""}`;
      let entry = byKey.get(key);
      if (!entry) byKey.set(key, (entry = { kind, spellings: new Map() }));
      if (kind === "folder") entry.kind = "folder";
      if (!entry.spellings.has(spelling)) entry.spellings.set(spelling, path);
      parentKey = `${key}/`;
    });
  }
  /** @type {CaseClash[]} */
  const clashes = [];
  for (const { kind, spellings } of byKey.values()) {
    // One spelling per distinct last segment: `Foo/a.ts` and `foo/a.ts` clash at the
    // folder only.
    /** @type {Map<string, [string, string]>} */
    const byOwn = new Map();
    for (const [spelling, path] of spellings) {
      const own = lastSegment(spelling);
      if (!byOwn.has(own)) byOwn.set(own, [spelling, path]);
    }
    if (byOwn.size < 2) continue;
    const found = [...byOwn.values()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    clashes.push({ kind, names: found.map(([s]) => s), paths: found.map(([, p]) => p) });
  }
  return clashes.sort((a, b) => (a.names[0] < b.names[0] ? -1 : 1));
}

/** @param {string} spelling a path, a folder's ending in `/` */
const lastSegment = (spelling) => spelling.replace(/\/$/, "").split("/").pop() ?? "";

/**
 * One line per clash, naming the spellings and a tracked path for each.
 * @param {CaseClash} clash
 * @returns {string}
 */
export const describeClash = ({ kind, names, paths }) =>
  `${kind} ${names.map((n, i) => (n === paths[i] ? n : `${n} (${paths[i]})`)).join(" vs ")}`;
