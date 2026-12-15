// The Chromium image: Ubuntu, Node and the pinned Playwright's Chromium with its fonts
// (.github/chromium-image/Dockerfile), built by .github/workflows/chromium-image.yml and
// pulled by CI's component jobs in place of the per-job install. Node's own modules only.
//
//   node scripts/ci/chromium-image.mjs ref        the image's name and tag, its build args
//   node scripts/ci/chromium-image.mjs available  `image=<ref>` when anyone can pull it, else `image=`
//
// The tag is the Playwright version and a hash of what goes into the image (the Dockerfile,
// Playwright, Node), so a change to any of them names a new image. CI's plan job asks for
// it anonymously: an image not built yet, or not public, gives `image=` and the jobs
// install Chromium on the runner as before.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));

export const DOCKERFILE = ".github/chromium-image/Dockerfile";
export const REGISTRY = "ghcr.io";

/** The Playwright pin in the root package.json (exact, as pins.test.mjs asks). */
export const playwrightVersion = (pkg) => {
  const version = pkg.devDependencies?.playwright ?? pkg.dependencies?.playwright;
  if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) throw new Error(`no exact playwright pin: ${version}`);
  return version;
};

/**
 * The image's name and tag. `repository` is `owner/name` (GITHUB_REPOSITORY); the
 * registry wants it in lower case.
 */
export const imageRef = ({ repository, dockerfile, playwright, node }) => {
  const hash = createHash("sha256")
    .update(`${dockerfile}\0${playwright}\0${node}`)
    .digest("hex")
    .slice(0, 12);
  const name = `${repository.toLowerCase()}/chromium`;
  return { name, tag: `${playwright}-${hash}`, ref: `${REGISTRY}/${name}:${playwright}-${hash}` };
};

/** This checkout's image. */
export const currentImage = (env = process.env) => {
  const playwright = playwrightVersion(JSON.parse(readFileSync(`${root}package.json`, "utf8")));
  const node = readFileSync(`${root}.nvmrc`, "utf8").trim();
  const dockerfile = readFileSync(`${root}${DOCKERFILE}`, "utf8");
  const repository = env.GITHUB_REPOSITORY || "caretook/caretook.com";
  return { ...imageRef({ repository, dockerfile, playwright, node }), playwright, node };
};

const MANIFEST_TYPES = [
  "application/vnd.oci.image.index.v1+json",
  "application/vnd.oci.image.manifest.v1+json",
  "application/vnd.docker.distribution.manifest.list.v2+json",
  "application/vnd.docker.distribution.manifest.v2+json",
].join(",");

/** Whether an anonymous client (a job's `container:` pull) can pull the image. */
export const pullable = async ({ name, tag }, fetchFn = fetch) => {
  try {
    const signal = AbortSignal.timeout(10_000);
    const auth = await fetchFn(`https://${REGISTRY}/token?scope=repository:${name}:pull`, { signal });
    if (!auth.ok) return false;
    const { token } = await auth.json();
    const head = await fetchFn(`https://${REGISTRY}/v2/${name}/manifests/${tag}`, {
      method: "HEAD",
      headers: { Authorization: `Bearer ${token}`, Accept: MANIFEST_TYPES },
      signal,
    });
    return head.ok;
  } catch {
    return false;
  }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const command = process.argv[2];
  const image = currentImage();
  if (command === "ref") {
    console.log(`ref=${image.ref}`);
    console.log(`playwright=${image.playwright}`);
    console.log(`node=${image.node}`);
  } else if (command === "available") {
    const ok = await pullable(image);
    if (!ok) console.error(`${image.ref} isn't pullable: the jobs install Chromium on the runner`);
    console.log(`image=${ok ? image.ref : ""}`);
  } else {
    console.error("usage: chromium-image.mjs ref|available");
    process.exit(2);
  }
}
