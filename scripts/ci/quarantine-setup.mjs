// A Vitest setup file for every project: skips quarantined tests, or under
// CARETOOK_QUARANTINE=run every test but those; a listed test of a file in `runFiles` runs, and
// with `notify` (outside CI) a skip says so on stderr, once per file. The
// lists arrive through `provide` (vitest.config.ts), so this also runs in the browser project.
import { beforeEach, inject } from "vitest";

import { skipsTest } from "./lists.mjs";

/** The name Vitest's JSON reporter gives a test: its suites and title. */
function fullName(/** @type {any} */ task) {
  const names = [task.name];
  for (let suite = task.suite; suite?.name && suite !== task.file; suite = suite.suite)
    names.unshift(suite.name);
  return names.join(" ");
}

const { entries, mode, runFiles, notify } = /** @type {any} */ (
  inject(/** @type {never} */ ("caretookQuarantine"))
);

// The files whose skip has been told (`notify`, outside CI): one line each.
const told = new Set();

if (entries.length || mode === "run")
  beforeEach((context) => {
    const file = context.task.file.filepath;
    if (!skipsTest(entries, file, fullName(context.task), mode, runFiles)) return;
    if (notify && mode !== "run" && !told.has(file)) {
      told.add(file);
      const line = `quarantine: skipping ${file}'s tests listed in scripts/ci/quarantine.txt; name the file on the command line or in RISA_QUARANTINE_RUN to run them`;
      // Straight to stderr in Node, past the reporters (a JSON-only run prints no console);
      // the browser has only the console.
      const stderr = globalThis.process?.stderr;
      if (typeof stderr?.write === "function") stderr.write(`${line}\n`);
      else console.error(line);
    }
    context.skip();
  });
