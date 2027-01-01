// Builds a Swift command for this Mac out of its own file and the label check's, so that both read alike.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** The command `name` built from `sources` when they changed, in the app's build folder (git-ignored): its path. */
export function buildSwift(name, sources, into = join(ROOT, "apps/web/build", name)) {
  if (process.platform !== "darwin") throw new Error("the reader is the Mac's own: it runs on a Mac only");
  const files = sources.map((path) => join(ROOT, path));
  const hash = createHash("sha256");
  for (const file of files) hash.update(readFileSync(file));
  const tool = join(into, `${name}-${hash.digest("hex").slice(0, 12)}`);
  if (existsSync(tool)) return tool;
  mkdirSync(into, { recursive: true });
  // The label check's file is compiled only under its own flag.
  execFileSync("xcrun", ["swiftc", "-O", "-D", "LABEL_CHECK", "-o", `${tool}.part`, ...files], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  renameSync(`${tool}.part`, tool);
  return tool;
}
