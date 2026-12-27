// The fictional test env a CI run uses, generated fresh for each job. CI reads no
// GitHub secret, and nothing here is a real credential or host: secrets are
// random and start with `fictional-`, URLs are localhost, and the database is
// the job's own throwaway Postgres, whose password the workflow's plan job
// generates per run and passes in as CI_PG_PASSWORD.
//
//   node scripts/ci/env.mjs >> "$GITHUB_ENV"         the test jobs
//   node scripts/ci/env.mjs build >> "$GITHUB_ENV"   the build job
//   node scripts/ci/env.mjs browser >> "$GITHUB_ENV" the browser job
//   node scripts/ci/env.mjs zone >> "$GITHUB_ENV"    moves a job to the second zone
import { randomBytes } from "node:crypto";

import { PRIMARY_ZONE, secondZoneEnv } from "./zones.mjs";

/** The Postgres service's port: the integration tests' test port. */
export const CI_PG_PORT = "5435";

export const FICTIONAL_PREFIX = "fictional-";

/** Variables that hold a generated secret or password. */
export const SECRET_NAMES = ["BETTER_AUTH_SECRET", "SEED_USER_PASSWORD"];

/**
 * @param {(bytes: number) => string} [random] hex of that many random bytes
 * @param {string} [dbPassword] the Postgres service's password, when the job has one
 * @returns {Record<string, string>}
 */
export function ciEnv(
  random = (bytes) => randomBytes(bytes).toString("hex"),
  dbPassword = process.env.CI_PG_PASSWORD,
) {
  const password = dbPassword || `${FICTIONAL_PREFIX}${random(16)}`;
  if (!password.startsWith(FICTIONAL_PREFIX)) throw new Error("CI_PG_PASSWORD must be marked fictional");
  return {
    NODE_ENV: "test",
    PG_TEST_PORT: CI_PG_PORT,
    DATABASE_URL: `postgresql://caretook:${password}@localhost:${CI_PG_PORT}/caretook`,
    DATABASE_CONNECT_TIMEOUT_MS: "10000",
    CARETOOK_INT_WORKERS: "3",
    // The runner's 4 cores less one, as before the unit cap (vitest.config.ts):
    // a CI job has its runner to itself.
    CARETOOK_UNIT_WORKERS: "3",
    // Off: CI never defines the scratch test projects (vitest.config.ts).
    VITEST_SCRATCH: "0",
    // Off: CI replays no scan recording kept on someone's Mac (only `pnpm scan:replay` names their folder), and
    // never rewrites the committed ones' baseline (docs/domain/scan-recordings.md).
    SCAN_RECORDINGS_DIR: "",
    SCAN_REPLAY_ACCEPT: "0",
    // Off: the scan corpus prints its score table only when asked (corpus.test.ts).
    CORPUS_TABLE: "0",
    // Off: the paper sets print what each misses only when asked (paperMedicines.test.ts, paperGiven.test.ts).
    PAPERS_TABLE: "0",
    // Off: the lab report sets print their totals only when asked (labCorpus.test.ts).
    LAB_TABLE: "0",
    // The seeded sample: every place of every page is read only when asked, before a landing (listLaw.test.ts).
    LIST_LAW: "0",
    LIST_LAW_SEED: "1",
    // A file the swap test writes its counts to; none in CI.
    LAB_SWAP: "",
    UV_THREADPOOL_SIZE: "8",
    APP_URL: "http://localhost:5173",
    BETTER_AUTH_URL: "http://localhost:5173",
    BETTER_AUTH_SECRET: `${FICTIONAL_PREFIX}${random(32)}`,
    SEED_USER_PASSWORD: `${FICTIONAL_PREFIX}${random(16)}`,
  };
}

/** What a build reads that the build job leaves unset on purpose, and why. */
export const BUILD_UNSET = {
  APP_ENV: "only a deployed build names its environment",
  APP_VERSION: "vite.config.ts defines it, from the commit",
  SUPPORT_PAYMENT_LINK: "optional: only a deployed site has a Stripe Payment Link",
  DEMO_BUILD: "vite.config.ts defines it, from APP_ENV",
  BUILD_SUPPORT_LINK: "vite.config.ts defines it, from SUPPORT_PAYMENT_LINK",
  BUILD_TARGET: "set by `build:native` itself",
  LABEL_CHECK: "set by `native.mjs --label-check` itself, for the label scan's own check",
  VITE_SCAN_BUILD: "only a trial build of the label scan says which commit it is",
  GITHUB_SHA: "GitHub sets it itself",
  VERCEL_GIT_COMMIT_SHA: "Vercel sets it itself, on the deploy",
  VERCEL: "Vercel's preset is for the deploy; CI keeps the plain build",
  IS_RR_BUILD_REQUEST: "React Router sets it itself, only while a build prerenders",
  VITE_CHECK_BUILD: "would keep window.caretookSync, which the job greps for",
  VITEST: "set only by Vitest",
  WEB_BUILD_DIR: "set by `build:budget` itself, for its own build",
  WEB_PORT: "the dev server's",
  OPENAI_APPS_CHALLENGE: "read at run time only: production's code for OpenAI's domain check",
  APPLE_TEAM_ID: "read at run time only: the app link files of a deployed site",
  ANDROID_CERT_SHA256: "read at run time only: the app link files of a deployed site",
  VITE_CACHE_DIR: "a second dev server's own pre-bundle cache; builds don't pre-bundle",
  VITE_APNS_ENVIRONMENT:
    "the native app's release builds only (scripts/build/native.mjs --release); the web never reads a push token",
};

/**
 * The env for production builds: the test env's fictional values, plus the public
 * URLs bundled into the client. The API origin stays empty, as on the web.
 * @param {Parameters<typeof ciEnv>} args
 * @returns {Record<string, string>}
 */
export function ciBuildEnv(...args) {
  return {
    ...ciEnv(...args),
    NODE_ENV: "production",
    POWERSYNC_URL: "http://localhost:8080",
    VITE_POWERSYNC_URL: "http://localhost:8080",
    VITE_API_ORIGIN: "",
  };
}

/** The zone CI's server and runner use: the one the browser contexts pin. */
export const CI_ZONE = PRIMARY_ZONE;

/** The browser job's Compose project, and so its Postgres container's name. */
export const CI_STACK = "caretook-ci";

const CI_WEB_PORT = "5173";
const CI_STACK_PG_PORT = "5434";

/**
 * The env for the browser job: a check build served on this runner against the
 * Docker stack. NODE_ENV stays unset, since the seed refuses production and the
 * build and server steps set their own. The database password is
 * docker-compose.yml's local one. The server binds every interface because on
 * Linux `host.docker.internal` is the bridge address, where PowerSync's
 * container fetches the JWKS.
 * @param {Parameters<typeof ciEnv>} args
 * @returns {Record<string, string>}
 */
export function ciBrowserEnv(...args) {
  const [random = (/** @type {number} */ bytes) => randomBytes(bytes).toString("hex")] = args;
  const env = { ...ciBuildEnv(random, args[1]) };
  delete env.NODE_ENV;
  delete env.PG_TEST_PORT;
  return {
    ...env,
    CARETOOK_STACK: CI_STACK,
    PG_CONTAINER: `${CI_STACK}-postgres-1`,
    PG_PORT: CI_STACK_PG_PORT,
    DATABASE_URL: `postgresql://caretook:password@localhost:${CI_STACK_PG_PORT}/caretook`,
    POWERSYNC_PORT: "8080",
    PS_JWKS_URL: `http://host.docker.internal:${CI_WEB_PORT}/api/auth/jwks`,
    BASE: `http://localhost:${CI_WEB_PORT}`,
    HOST: "0.0.0.0",
    PORT: CI_WEB_PORT,
    TZ: CI_ZONE,
    VITE_CHECK_BUILD: "1",
    MAIL_SENDER: "log",
    INVITE_LINK_KEY: `${FICTIONAL_PREFIX}${random(32)}`,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const makers = { build: ciBuildEnv, browser: ciBrowserEnv, zone: secondZoneEnv };
  const env = (makers[/** @type {keyof typeof makers} */ (process.argv[2])] ?? ciEnv)();
  for (const [name, value] of Object.entries(env)) console.log(`${name}=${value}`);
}
