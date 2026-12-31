// Makes Home's film files (Jot's section, apps/web/app/routes/marketing/home/JotFilm.tsx)
// from one finished cut, so a new cut needs only a new source file:
//
//   node scripts/project/home-film.mjs <source.mp4> --still <seconds> [--out <folder>]
//
// It writes, into `--out` (default ~/.caretook/home-film, outside the repo):
//
//   jot-film-1080.mp4   the source's own picture and sound, copied, set to start fast
//   jot-film-720.mp4    720 px wide, for phones
//
// and the still at `--still` seconds, shown before it plays, over home/jot-film.jpg
// in the repo. No video file is ever committed: the user uploads the two with
// `scripts/project/screenshots-upload.mjs --film <folder>` (ops/runbook.md,
// "Home's film"). The source's own notes (its metadata) are left out of both.
// Needs ffmpeg.
import { execFileSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { FILM_WIDTHS, filmFile } from "./screenshots-upload.mjs";

const STILL = fileURLToPath(
  new URL("../../apps/web/app/routes/marketing/home/jot-film.jpg", import.meta.url),
);

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { still: { type: "string" }, out: { type: "string" } },
});
const [source] = positionals;
const still = Number(values.still);
if (!source || !values.still || !(still >= 0)) {
  console.error("usage: node scripts/project/home-film.mjs <source.mp4> --still <seconds> [--out <folder>]");
  process.exit(1);
}
const out = values.out ?? join(homedir(), ".caretook/home-film");
mkdirSync(out, { recursive: true });

/** @param {string[]} args */
const ffmpeg = (...args) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { stdio: "inherit" });
const PLAIN = ["-map_metadata", "-1", "-movflags", "+faststart"];
const [wide, narrow] = FILM_WIDTHS;
ffmpeg("-i", source, "-c", "copy", ...PLAIN, join(out, filmFile(wide)));
ffmpeg(
  ...["-i", source, "-vf", `scale=${narrow}:-2:flags=lanczos`],
  ...["-c:v", "libx264", "-preset", "slow", "-crf", "27", "-pix_fmt", "yuv420p"],
  ...["-c:a", "aac", "-b:a", "96k", ...PLAIN, join(out, filmFile(narrow))],
);
ffmpeg("-ss", String(still), "-i", source, "-frames:v", "1", "-map_metadata", "-1", "-q:v", "3", STILL);
for (const file of [...FILM_WIDTHS.map((w) => join(out, filmFile(w))), STILL])
  console.log(`${file}: ${(statSync(file).size / 1024).toFixed(0)} KB`);
