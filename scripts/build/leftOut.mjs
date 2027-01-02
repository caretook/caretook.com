// What the store apps leave out (B-5300): work that is switched off in production, which Apple bans an app from
// holding unseen (guideline 2.5.19). The sources mark it, in comments, which no other build sees:
//
//   // store-build: <what stands there instead, or nothing>
//   …the lines left out…
//   // store-build end
//
// `store-build(ios):` takes them out of the iPhone app alone, `store-build(android):` out of the Android app alone.
// Only a production build of the phone apps takes the lines out (`leaveOut`, in apps/web/vite.config.ts), and it is
// refused where its finished files still hold their words or names (`stillThere`, run by buildWebPart in native.mjs).
// To bring something back, delete its marks, and its names here.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/** Switches and events that no store build may name; every sentence in a marked part of the words or switches is held to the same. */
const NAMES = ["listAsk", "nutritionScan", "usageCounts", "page.opened", "jot.saved", "jot.editOpened", "jot.command", "jot.abandoned"];
/** The same, of one phone's app alone. */
const NAMES_ON = { ios: ["jotMicAndroid"], android: [] };
/** Throws for no phone or another: nothing could say what to leave out of it. */
const known = (platform) => {
  if (!Object.hasOwn(NAMES_ON, platform ?? "")) throw new Error(`a store build is for ios or android, not ${platform} (NATIVE_PLATFORM)`);
};
/** Words beside the ones left out, in each language: not finding these means the check looked in the wrong place. */
const BESIDE = ["Doesn't change these medications", "No cambia estos medicamentos"];
/** Where the marked words and switches are. */
export const SAID = ["packages/data/src/i18n/en/scan.ts", "packages/data/src/i18n/es/scan.ts", "packages/data/src/i18n/en/connections.ts", "packages/data/src/i18n/es/connections.ts", "packages/data/src/i18n/en/groupSettings.ts", "packages/data/src/i18n/es/groupSettings.ts", "apps/web/app/lib/app-shell/flags.ts"];

const START = /^\s*(?:\/\/|\{?\/\*) store-build(?:\((ios|android)\))?:(.*?)(?:\*\/\}?)?\s*$/;
const END = /^\s*(?:\/\/|\{?\/\*) store-build end\s*(?:\*\/\}?)?\s*$/;

/** Is this the build that goes to the stores? */
export const isStoreBuild = (env) => env.BUILD_TARGET === "native" && env.APP_ENV?.trim() === "production";

/** A source without the parts marked for this phone's app, on the same lines, and those parts. */
export function withoutMarked(code, file, platform) {
  const out = [];
  let inside = false;
  /** In a part marked for the other phone's app alone: its lines stay. */
  let stays = false;
  const kept = code.split("\n").map((line, at) => {
    const starts = START.exec(line);
    if (starts ? inside : END.test(line) && !inside) throw new Error(`${file}:${at + 1}: a store-build mark out of place`);
    if (starts) {
      if (starts[1]) known(platform);
      inside = true;
      stays = !!starts[1] && starts[1] !== platform;
      return stays ? "" : starts[2].trim();
    }
    if (!inside || (stays && !END.test(line))) return line;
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
    filter: { code: /store-build(?:\(\w+\))?:/ },
    handler: (code, id) => ({ code: withoutMarked(code, id, process.env.NATIVE_PLATFORM).code, map: null }),
  },
});

/** The text of every string in some lines of code, in double or single quotes, from 12 letters. */
const sentences = (code) =>
  [...code.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'/g)]
    .map(([, double, single]) => (double ?? single).replace(/\\(["'])/g, "$1"))
    .filter((text) => text.length >= 12);

/** All that may not be in this phone's store build. */
export function leftOutWords(platform, root = fileURLToPath(new URL("../../", import.meta.url))) {
  known(platform);
  const said = SAID.flatMap((file) => {
    const found = sentences(withoutMarked(readFileSync(join(root, file), "utf8"), file, platform).out);
    if (!found.length) throw new Error(`${file}: nothing is marked to be left out of the store build (scripts/build/leftOut.mjs)`);
    return found;
  });
  return [...NAMES, ...NAMES_ON[platform], ...said];
}

/** What of it a finished web part still holds, a line each; throws where it holds none of the words beside it. */
export function stillThere(client, words) {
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
