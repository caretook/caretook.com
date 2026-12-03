// The quarantined files a local Vitest run names on its command line: a run that
// names a quarantined test's file (`pnpm exec vitest run <file>`) runs its quarantined
// tests, as RISA_QUARANTINE_RUN's files do (quarantineRunFiles, lists.mjs, which
// drops both in CI). Node only: vitest.config.ts reads it, not the setup file.
import { basename, isAbsolute, relative, resolve, sep } from "node:path";

import { parseCLI } from "vitest/node";

/**
 * The file filters of a Vitest command line (`vitest run <filters…>`), each without a
 * `:line` suffix; none when `argv` isn't Vitest's (a worker, a script importing the config).
 * @param {string[]} argv process.argv
 * @returns {string[]}
 */
export function cliFilters(argv = process.argv) {
  if (!/^vitest(\.m?js)?$/.test(basename(argv[1] ?? ""))) return [];
  try {
    return parseCLI(["vitest", ...argv.slice(2)]).filter.map((f) => String(f).replace(/:\d+$/, ""));
  } catch {
    return [];
  }
}

/**
 * The quarantine's files some filter selects, as Vitest matches them: a filter is a
 * case-blind substring of the file's path, taken as typed or resolved from `cwd`.
 * @param {{ file: string }[]} entries the quarantine's
 * @param {string[]} filters cliFilters'
 * @param {string} root the repo's root
 * @param {string} [cwd]
 * @returns {string[]}
 */
export function filteredRunFiles(entries, filters, root, cwd = process.cwd()) {
  const forms = filters
    .filter(Boolean)
    .flatMap((f) => [
      f,
      relative(root, isAbsolute(f) ? f : resolve(cwd, f))
        .split(sep)
        .join("/"),
    ])
    .filter((f) => f && !f.startsWith(".."))
    .map((f) => f.toLowerCase());
  return [...new Set(entries.map((e) => e.file))].filter((file) =>
    forms.some((f) => file.toLowerCase().includes(f)),
  );
}
