// Signs an agent's browser in on staging, for a release's quickcheck (B-3097).
//
//   node scripts/project/staging.mjs sign-in [--as member]   signs in, saves the browser's state, prints its path
//   node scripts/project/staging.mjs check [--as member]     the whole way: sign in, load the app's pages, write and
//                                                            delete a note, sign out (phone-sized WebKit)
//   node scripts/project/staging.mjs rotate                  a new password: GitHub's secret, the file, Seed staging
//
// A quickcheck script imports `openStaging` and gets a signed-in page:
//
//   const { page, context } = await openStaging(await webkit.launch(), { as: "member" });
//
// The seeded accounts' staging password lives in one private file on this Mac
// (PASSWORD_FILE), never in the repo. Nothing here prints it or takes it as an
// argument, and it is only ever typed on staging's own origin: there is no
// option for another host. Playwright writes what it fills into its errors and
// its debug log, so a failed fill is thrown again without its text, and
// signing in with that log on is refused. The saved state holds a live
// session: it is as private as the password.
//
// See docs/seed-accounts.md, "On staging".
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { devices, webkit } from "playwright";

import { TARGET_HOSTS } from "../../apps/web/app/.server/deployEnv.ts";
import {
  DEV_FAMILY,
  DEV_FAMILY_TIMELINE,
  addToTimeline,
  continueToPassword,
  passwordSubmit,
  signOut,
} from "../browser-checks/fixtures.mjs";

export const STAGING = `https://${TARGET_HOSTS.staging}`;
export const PRIVATE_DIR = join(homedir(), ".caretook-quickcheck", "staging");
export const PASSWORD_FILE = join(PRIVATE_DIR, "password");
const REPO = "caretook/caretook.com";
const SCRIPT = "node scripts/project/staging.mjs";

/** Throws unless `url` is on staging's own origin. */
export function assertStaging(url) {
  const { origin } = new URL(url);
  if (origin !== STAGING) throw new Error(`refused: ${origin} is not staging (${STAGING})`);
}

/** The seeded account's address for `name` ("member"). */
export function seededEmail(name) {
  if (!/^[a-z0-9]+$/.test(name)) throw new Error("--as takes a seeded account's name, such as member");
  return `${name}@example.com`;
}

/** Where `sign-in` saves the browser's state for the account `name`. */
export const stateFile = (name, dir = PRIVATE_DIR) => join(dir, `${seededEmail(name).split("@")[0]}.json`);

/** Writes `text` to a file only its owner can read, replacing it whole. */
export function writePrivate(file, text) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  chmodSync(dirname(file), 0o700);
  const next = `${file}.${process.pid}.next`;
  writeFileSync(next, text, { mode: 0o600, flag: "wx" });
  renameSync(next, file);
}

/** The staging password, from a plain file nobody else can read. */
export function readPassword(file = PASSWORD_FILE) {
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) throw new Error(`no staging password on this machine (${file}): run \`${SCRIPT} rotate\``);
  if (!stat.isFile()) throw new Error(`refused: ${file} is not a plain file`);
  if (stat.mode & 0o077) throw new Error(`refused: others can read ${file}: chmod 600 it, or rotate`);
  const password = readFileSync(file, "utf8").trim();
  if (!password) throw new Error(`${file} is empty: run \`${SCRIPT} rotate\``);
  return password;
}

/** Fills `locator` with a secret; a failure never carries the text. */
export async function fillSecret(locator, secret) {
  try {
    await locator.fill(secret);
  } catch (e) {
    // Playwright's message and call log quote what it was filling.
    // eslint-disable-next-line preserve-caught-error -- a `cause` would carry the password
    throw new Error(`couldn't fill the password box (${e instanceof Error ? e.name : "unknown error"})`);
  }
}

/** Throws when Playwright's debug log, which writes out what it fills, is on. */
export function refuseDebugLog(env = process.env) {
  if (/\bpw\b|\*/.test(env.DEBUG ?? "") || env.PWDEBUG)
    throw new Error("refused: unset DEBUG and PWDEBUG, whose log would hold the password");
}

/** Loads `path` on staging, and says plainly when Vercel's firewall stopped it. */
export async function visit(page, path) {
  // A page still starting up rewrites its own address, which can cut off the next load: once more.
  const response = await page.goto(STAGING + path).catch((e) => {
    if (!/interrupted by another navigation/.test(e.message)) throw e;
    return page.goto(STAGING + path);
  });
  const stopped = response?.headers()["x-vercel-mitigated"];
  if (stopped)
    throw new Error(`Vercel's firewall stopped ${path} (${stopped}): ops/runbook.md, Agents on staging`);
  if (response && !response.ok()) throw new Error(`${path} answered ${response.status()}`);
  assertStaging(page.url());
}

/** Signs `page` in on staging as the seeded account `as`. */
export async function signInOnStaging(page, { as = "member", passwordFile = PASSWORD_FILE } = {}) {
  refuseDebugLog();
  const email = seededEmail(as);
  const password = readPassword(passwordFile);
  await visit(page, "/sign-in");
  await continueToPassword(page, email);
  // Again, right before the secret goes in.
  assertStaging(page.url());
  await fillSecret(page.locator('input[name="password"]'), password);
  const answer = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/auth/sign-in/email");
  await passwordSubmit(page).click();
  const status = (await answer).status();
  if (status !== 200)
    throw new Error(
      `staging refused ${email} (${status})${status === 401 ? `: is the seed behind the password (\`${SCRIPT} rotate\`), or does the account have a passkey? With one and no two-factor, its password alone doesn't sign in` : ""}`,
    );
  await page.waitForURL((url) => /^\/(app|passkey-offer)\b/.test(url.pathname), { timeout: 45_000 });
  // The offer sends itself on where the browser can't make a passkey, so its button may never come.
  const notNow = page.getByRole("button", { name: "Not now", exact: true });
  await Promise.race([
    page.waitForURL((url) => url.pathname.startsWith("/app"), { timeout: 45_000 }),
    notNow.click({ timeout: 45_000 }).catch(() => undefined),
  ]);
  await page.waitForURL((url) => url.pathname.startsWith("/app"), { timeout: 45_000 });
}

/**
 * A new phone-sized context of `browser` (`options` override it), signed in on
 * staging as `as`. `{ save: true }` keeps its state in `stateFile(as)`, for
 * `browser.newContext({ storageState })`.
 */
export async function openStaging(browser, { as = "member", save = false, ...options } = {}) {
  const context = await browser.newContext({
    ...devices["iPhone 14"],
    locale: "en-US",
    timezoneId: "America/Los_Angeles",
    ...options,
  });
  const page = await context.newPage();
  await signInOnStaging(page, { as });
  if (save) writePrivate(stateFile(as), JSON.stringify(await context.storageState()));
  return { context, page };
}

const GROUP = `/app/groups/${DEV_FAMILY}`;
/** The pages `check` loads: more than the ten or so after which Vercel stopped a robot browser. */
export const CHECK_PAGES = [
  `${GROUP}/timeline`,
  `${GROUP}/planner`,
  `${GROUP}/planner/tags`,
  `${GROUP}/medications/schedule`,
  `${GROUP}/medications/list`,
  `${GROUP}/medications/passes`,
  `${GROUP}/todos`,
  `${GROUP}/contacts`,
  `${GROUP}/profile`,
  `${GROUP}/periods`,
  `${GROUP}/search`,
  `${GROUP}/lab-results`,
  `${GROUP}/settings`,
  `${GROUP}/settings/members`,
  "/app/settings",
  "/app/settings/devices",
];

/**
 * Watches `page`'s uploads. `sent()` counts those the server took;
 * `since(n)` resolves once one more than `n` has, and none has run for 2 s.
 */
function watchUploads(page) {
  let running = 0;
  let taken = 0;
  let last = Date.now();
  const upload = (r) => new URL(r.url()).pathname === "/rpc/sync/upload";
  page.on("request", (r) => void (upload(r) && running++));
  page.on("requestfailed", (r) => void (upload(r) && (running--, (last = Date.now()))));
  page.on("requestfinished", async (r) => {
    if (!upload(r)) return;
    const response = await r.response().catch(() => null);
    running--;
    last = Date.now();
    if (response?.ok()) taken++;
  });
  return {
    sent: () => taken,
    since: async (n) => {
      const end = Date.now() + 30_000;
      while (taken <= n || running > 0 || Date.now() - last < 2_000) {
        if (Date.now() > end) throw new Error("the change didn't upload in 30 s");
        await page.waitForTimeout(200);
      }
    },
  };
}

async function check(as) {
  const browser = await webkit.launch();
  try {
    const { page } = await openStaging(browser, { as });
    console.log(`✓ signed in as ${seededEmail(as)}`);
    for (const path of CHECK_PAGES) {
      await visit(page, path);
      await page.locator("main h1, main h2").first().waitFor({ timeout: 45_000 });
      if (new URL(page.url()).pathname === "/sign-in") throw new Error(`${path} asked to sign in again`);
    }
    console.log(`✓ ${CHECK_PAGES.length} pages loaded`);

    const uploads = watchUploads(page);
    const title = `Staging check ${new Date().toISOString()}`;
    await visit(page, DEV_FAMILY_TIMELINE);
    await addToTimeline(page, "Note");
    await page.waitForURL(/\/entries\/new/);
    const before = uploads.sent();
    const saved = page.waitForURL(/\/entries\/[0-9a-f-]{36}$/, { timeout: 30_000 });
    await page.locator("main header textarea").first().fill(title);
    await page.locator(".ProseMirror").click();
    await page.keyboard.insertText("A made-up note from the staging check.");
    await saved;
    const note = new URL(page.url()).pathname;
    try {
      await uploads.since(before);
      console.log("✓ wrote a note");
      const written = uploads.sent();
      await page.locator('main header [data-region="actions"] button[aria-label^="Actions for"]').click();
      await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
      await page.waitForURL((url) => !url.pathname.startsWith(note), { timeout: 15_000 });
      await uploads.since(written);
    } catch (e) {
      console.error(`The note "${title}" may still be on staging: ${note}`);
      throw e;
    }
    await visit(page, note);
    await page.getByText("Not found", { exact: true }).waitFor({ timeout: 30_000 });
    console.log("✓ deleted it");

    await visit(page, DEV_FAMILY_TIMELINE);
    await signOut(page);
    await page.waitForURL((url) => url.pathname === "/sign-in", { timeout: 30_000 });
    await visit(page, "/app");
    await page.waitForURL((url) => url.pathname === "/sign-in", { timeout: 30_000 });
    console.log("✓ signed out");
  } finally {
    await browser.close();
  }
}

/**
 * A new random password: into GitHub's `staging` environment by stdin, then
 * the file, then Seed staging, which moves the seeded accounts to it. `gh` runs
 * the GitHub CLI with these arguments and this stdin. The file changes only
 * once GitHub took the secret, so a refusal there leaves the old one working.
 */
export function rotate({
  file = PASSWORD_FILE,
  gh = (args, input = "") => execFileSync("gh", args, { input, stdio: ["pipe", "ignore", "inherit"] }),
} = {}) {
  const password = randomBytes(32).toString("base64url");
  gh(["secret", "set", "SEED_USER_PASSWORD", "--env", "staging", "--repo", REPO], password);
  writePrivate(file, password);
  gh(["workflow", "run", "seed-staging.yml", "--ref", "staging", "--repo", REPO]);
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { as: { type: "string", default: "member" } },
  });
  const [command, ...rest] = positionals;
  if (rest.length || !["sign-in", "check", "rotate"].includes(command)) {
    console.error(`usage: ${SCRIPT} sign-in|check [--as <seeded account>] | rotate`);
    process.exit(2);
  }
  if (command === "rotate") {
    rotate();
    console.log(
      `✓ New password in ${PASSWORD_FILE} and GitHub's staging environment; Seed staging is starting.`,
    );
    console.log(`  It works once that run is green: gh run list --workflow seed-staging.yml --limit 1`);
  } else if (command === "check") {
    await check(values.as);
  } else {
    const browser = await webkit.launch();
    try {
      await openStaging(browser, { as: values.as, save: true });
      console.log(stateFile(values.as));
    } finally {
      await browser.close();
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => {
    console.error(`✗ ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
