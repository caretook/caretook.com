// Every dependency is pinned to an exact version (AGENTS.md): a manifest's
// specifiers are an exact semver version, a `workspace:` link, or a git
// dependency at a full commit hash (Risa's `github:owner/repo#<sha>`).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const DEPENDENCY_GROUPS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
];

const EXACT = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

const GIT_COMMIT = /^(?:github:|git\+https:\/\/|git\+ssh:\/\/)[^#\s]+#[0-9a-f]{40}$/;

export const isPinned = (specifier) =>
  EXACT.test(specifier) || specifier.startsWith("workspace:") || GIT_COMMIT.test(specifier);

// The `packages:` list of pnpm-workspace.yaml (plain `- "glob"` lines).
export const workspaceGlobs = (yaml) => {
  const globs = [];
  let inPackages = false;
  for (const line of yaml.split("\n")) {
    if (/^\S/.test(line)) inPackages = /^packages:\s*$/.test(line);
    else if (inPackages) {
      const m = line.match(/^\s+-\s+["']?([^"'#]+?)["']?\s*(?:#.*)?$/);
      if (m) globs.push(m[1]);
    }
  }
  return globs;
};

// Manifests outside the workspace globs: packages installed on their own.
const STANDALONE = ["tools/deploy/package.json", "apps/docs/package.json"];

// The manifests of the root, every workspace package and the standalone ones,
// relative to root.
export const manifestPaths = (root) => {
  for (const path of STANDALONE) {
    if (!existsSync(join(root, path))) throw new Error(`standalone manifest missing: ${path}`);
  }
  const paths = ["package.json", ...STANDALONE];
  const globs = workspaceGlobs(readFileSync(join(root, "pnpm-workspace.yaml"), "utf8"));
  const manifestsIn = (glob) =>
    (glob.endsWith("/*")
      ? readdirSync(join(root, glob.slice(0, -2)), { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => `${glob.slice(0, -2)}/${d.name}`)
      : [glob]
    )
      .map((dir) => `${dir}/package.json`)
      .filter((path) => existsSync(join(root, path)));
  // A `!` entry leaves a folder out of the workspace, so its manifest must be in STANDALONE.
  const left = globs.filter((glob) => glob.startsWith("!")).flatMap((glob) => manifestsIn(glob.slice(1)));
  for (const path of left)
    if (!STANDALONE.includes(path))
      throw new Error(`left out of the workspace and unchecked: ${path} (add it to STANDALONE in pins.mjs)`);
  for (const glob of globs.filter((g) => !g.startsWith("!")))
    paths.push(...manifestsIn(glob).filter((path) => !left.includes(path)));
  return paths;
};

// One message per specifier that isn't pinned: "<file>: <group> <name> <specifier>".
export const unpinned = (file, manifest) =>
  DEPENDENCY_GROUPS.flatMap((group) =>
    Object.entries(manifest[group] ?? {})
      .filter(([, specifier]) => !isPinned(specifier))
      .map(([name, specifier]) => `${file}: ${group} ${name} ${specifier}`),
  );
