// What the store apps leave out (B-5300): work that is switched off in production, which Apple bans an app from
// holding unseen (guideline 2.5.19). The sources mark it, in comments, which no other build sees:
//
//   // store-build: <what stands there instead, or nothing>
//   …the lines left out…
//   // store-build end
//
// Only a production build of the phone apps takes the lines out (`leaveOut`, in apps/web/vite.config.ts), and it is
// refused where its finished files still hold their words or names (`stillThere`, run by buildWebPart in native.mjs).
// To bring something back, delete its marks, and its names here.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/** Switches and events that no store build may name; every sentence in a marked part of the words or switches is held to the same. */
const NAMES = ["listAsk", "usageCounts", "page.opened", "jot.saved", "jot.editOpened", "jot.command", "jot.abandoned"];
/** Words beside the ones left out, in each language: not finding these means the check looked in the wrong place. */
const BESIDE = ["Doesn't change these medications", "No cambia estos medicamentos"];
/** Where the marked words and switches are. */
const SAID = ["packages/data/src/i18n/en/scan.ts", "packages/data/src/i18n/es/scan.ts", "apps/web/app/lib/app-shell/flags.ts"];

const START = /^\s*(?:\/\/|\{?\/\*) store-build:(.*?)(?:\*\/\}?)?\s*$/;
const END = /^\s*(?:\/\/|\{?\/\*) store-build end\s*(?:\*\/\}?)?\s*$/;

/** Is this the build that goes to the stores? */
export const isStoreBuild = (env) => env.BUILD_TARGET === "native" && env.APP_ENV?.trim() === "production";

/** A source without its marked parts, on the same lines, and those parts. */
export function withoutMarked(code, file) {
  const out = [];
  let inside = false;
  const kept = code.split("\n").map((line, at) => {
    const starts = START.exec(line);
    if (starts ? inside : END.test(line) && !inside) throw new Error(`${file}:${at + 1}: a store-build mark out of place`);
    if (starts) {
      inside = true;
      return starts[1].trim();
    }
    if (!inside) return line;
    if (END.test(line)) inside = false;
    else out.push(line);
    return "";
  });
  if (inside) throw new Error(`${file}: a store-build mark with no end`);
  return { code: kept.join("\n"), out: out.join("\n") };
}

/** The Vite plugin. It reads the sources first, while they still have their comments. */
export const leaveOut = () => ({
  name: "caretook:leave-out",
  enforce: "pre",
  apply: () => isStoreBuild(process.env),
  transform: {
    filter: { code: /store-build:/ },
    handler: (code, id) => ({ code: withoutMarked(code, id).code, map: null }),
  },
});

/** The text of every string in some lines of code, from 12 letters. */
const sentences = (code) =>
  [...code.matchAll(/"(?:[^"\\\n]|\\.)*"/g)].map(([text]) => JSON.parse(text)).filter((text) => text.length >= 12);

/** All that may not be in a store build. */
export function leftOutWords(root = fileURLToPath(new URL("../../", import.meta.url))) {
  const said = SAID.flatMap((file) => {
    const found = sentences(withoutMarked(readFileSync(join(root, file), "utf8"), file).out);
    if (!found.length) throw new Error(`${file}: nothing is marked to be left out of the store build (scripts/build/leftOut.mjs)`);
    return found;
  });
  return [...NAMES, ...said];
}

/** What of it a finished web part still holds, a line each; throws where it holds none of the words beside it. */
export function stillThere(client, words = leftOutWords()) {
  const files = readdirSync(client, { recursive: true, withFileTypes: true })
    .filter((one) => one.isFile() && /\.(?:m?js|html|json|css|map)$/.test(one.name))
    .map((one) => join(one.parentPath, one.name))
    .map((path) => ({
      path: relative(client, path),
      text: readFileSync(path, "utf8")
        .replace(/\\u([\da-f]{4})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
        .replace(/\\(["'`])/g, "$1"),
    }));
  for (const word of BESIDE)
    if (!files.some(({ text }) => text.includes(word)))
      throw new Error(`the store build's check found no "${word}" in ${client}: it isn't reading the app's words`);
  return words.flatMap((word) =>
    files.filter(({ text }) => text.includes(word)).map(({ path }) => `${path}: ${word}`),
  );
}
