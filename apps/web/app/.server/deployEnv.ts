// The deploy environment check: is this environment
// complete and consistent enough to serve `target`? Pure, and server only
// (it reads secrets). Two callers:
//
//   - `pnpm deploy:env <target>` (scripts/deploy/env.mjs), the deploy
//     Action's first step: it prints the problems and exits 1;
//   - the server itself, when `APP_ENV` is set or on Vercel (`deployEnvRefusal`): it
//     answers 503 until the problems are fixed, so a change made in Vercel's
//     dashboard can't silently break a deploy.
//
// A problem names the variable, never its value. No imports, so Node runs this
// file directly (type stripping) from the CLI.

// Kept as its own list (the type check refuses an import with a `.ts`
// extension); deployEnv.test.ts asserts it equals the data package's DEPLOYED_ENVS.
export const DEPLOY_TARGETS = ["staging", "production", "demo"] as const;
export type DeployTarget = (typeof DEPLOY_TARGETS)[number];

export type DeployEnvProblem = { variable: string; problem: string };

type Env = Record<string, string | undefined>;

/** Where the check runs: the deploy Action (every variable) or the server (what the server reads). */
export type DeployEnvScope = "deploy" | "server";

/** The canonical host of each target's `APP_URL`. */
export const TARGET_HOSTS: Record<DeployTarget, string> = {
  production: "caretook.com",
  staging: "staging.caretook.com",
  demo: "demo.caretook.com",
};

/** The seed's dev password (packages/data/.env.example): never a deployed one. */
export const DEV_SEED_PASSWORD = "caretook-dev-password";

/** The dev support address's domain: a deploy mails a real inbox. */
const DEV_SUPPORT_DOMAIN = "example.com";

/**
 * The migrations role of `target` (DDL rights, held only by the deploy
 * Action): the demo's own, else the default. The same rule as the data
 * package's `roleNamesFor` (deployEnv.test.ts keeps them in step).
 */
export const migrationsRoleFor = (target: string | undefined) =>
  target?.trim() === "demo" ? "caretook_demo_migrations" : "caretook_migrations";

/** Secrets shorter than this are refused (`openssl rand -base64 32` gives 44). */
export const MIN_SECRET_LENGTH = 32;

/** Every target needs these, on the server and in the Action. */
const REQUIRED = [
  "APP_ENV",
  "APP_URL",
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "DATABASE_URL",
  "POWERSYNC_URL",
  "VITE_POWERSYNC_URL",
  "MAIL_SENDER",
  "RESEND_API_KEY",
  "MAIL_FROM",
  "SUPPORT_EMAIL",
  "CRON_SECRET",
  "INVITE_LINK_KEY",
  "RESEND_WEBHOOK_SECRET",
  "CLIENT_IP_HEADER",
] as const;

/**
 * Staging also needs these. The seed password is only the Action's (the
 * seed runs there, never on the server), so the server's check skips it.
 */
const REQUIRED_STAGING = ["MAIL_ALLOWLIST"] as const;
const REQUIRED_STAGING_DEPLOY = ["SEED_USER_PASSWORD"] as const;

/**
 * The documents storage group (the Vercel Blob store, the KMS key, the AWS
 * role Vercel signs in with). All or none on a deployed target: none leaves
 * documents off (`storageUnavailable`), some is a half-set-up environment.
 * No `AWS_REGION`: the key's ARN holds the region. `FILES_MASTER_KEY` is
 * ignored when deployed.
 */
export const STORAGE_VARIABLES = [
  "BLOB_READ_WRITE_TOKEN",
  "FILES_KMS_KEY_ARN",
  "FILES_AWS_ROLE_ARN",
] as const;

/**
 * The app link group (routes/web/wellKnown.ts), set in Vercel
 * only, read at run time: the Apple team id and the Android signing keys'
 * fingerprints. All or none: none serves no app link files, one alone opens
 * links on one platform only.
 */
export const APP_LINK_VARIABLES = ["APPLE_TEAM_ID", "ANDROID_CERT_SHA256"] as const;

/**
 * The Apple push group (packages/notifications push/apns.ts), set in Vercel
 * only, read at run time: the `.p8` key in base64, its id and the team's. All
 * or none: some of them reads as "off", with reminders silently unsent.
 * `FCM_SERVICE_ACCOUNT`, Android's, is one variable: unset, or whole.
 */
export const APNS_VARIABLES = ["APNS_KEY_P8", "APNS_KEY_ID", "APNS_TEAM_ID"] as const;

/** Every variable this check knows (the deploy workflows' secrets are checked against it). */
export const DEPLOY_ENV_VARIABLES: readonly string[] = [
  ...REQUIRED,
  ...REQUIRED_STAGING,
  ...REQUIRED_STAGING_DEPLOY,
  "MIGRATIONS_DATABASE_URL",
  // Optional: the health check's bearer (unset, the endpoint answers 503).
  "HEALTH_SECRET",
  // Optional: the demo waitlist endpoint's bearer (unset, it answers 503).
  "DEMO_WAITLIST_SECRET",
  "NATIVE_APP_ORIGINS",
  "BETTER_AUTH_SECRETS",
  // Optional: the Stripe Payment Link the marketing site points at (read at build).
  "SUPPORT_PAYMENT_LINK",
  ...STORAGE_VARIABLES,
];

export const isDeployTarget = (value: string | undefined): value is DeployTarget =>
  (DEPLOY_TARGETS as readonly string[]).includes(value ?? "");

const value = (env: Env, name: string) => env[name]?.trim() ?? "";

/** Apple's ids, a team's and a key's. */
const TEAM_ID = /^[A-Z0-9]{10}$/;
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/**
 * The Apple team id (`APPLE_TEAM_ID`), or null when unset or not one. The
 * check below and the app link files (routes/web/wellKnown.ts) both read it here.
 */
export const appleTeamId = (env: Env = process.env) => {
  const id = value(env, "APPLE_TEAM_ID");
  return id && TEAM_ID.test(id) ? id : null;
};

/** The Android signing fingerprints (`ANDROID_CERT_SHA256`, upper case), or null when unset or any isn't one. */
export const androidFingerprints = (env: Env = process.env) => {
  const list = value(env, "ANDROID_CERT_SHA256")
    .split(",")
    .map((print) => print.trim().toUpperCase())
    .filter(Boolean);
  return list.length > 0 && list.every((print) => FINGERPRINT.test(print)) ? list : null;
};

const fromBase64 = (encoded: string) => Buffer.from(encoded, "base64").toString("utf8");

/** Does base64 `encoded` hold a private key's PEM (what Apple's `.p8` file is)? */
const isPrivateKey = (encoded: string) =>
  /^-----BEGIN (EC )?PRIVATE KEY-----\s[\s\S]+-----END (EC )?PRIVATE KEY-----\s*$/.test(fromBase64(encoded));

/** The service account's fields the server needs (push/fcm.ts `fcmAccount`; deployEnv.test.ts keeps them in step). */
const SERVICE_ACCOUNT_FIELDS = ["project_id", "client_email", "private_key"];

/** Does base64 `encoded` hold a Google service account's JSON? */
const isServiceAccount = (encoded: string) => {
  try {
    const file = JSON.parse(fromBase64(encoded)) as Record<string, unknown> | null;
    return SERVICE_ACCOUNT_FIELDS.every((field) => typeof file?.[field] === "string");
  } catch {
    // The parser's message could hold part of the key: the problem names the variable alone.
    return false;
  }
};

const parseUrl = (raw: string): URL | undefined => {
  try {
    return new URL(raw);
  } catch {
    return undefined;
  }
};

/** The address in `Name <a@b>` or `a@b`, lower-cased; undefined if it isn't one. */
const addressOf = (raw: string) => {
  const match = /<([^<>\s]+@[^<>\s]+)>\s*$/.exec(raw) ?? /^([^<>\s]+@[^<>\s]+)$/.exec(raw);
  return match?.[1]?.toLowerCase();
};

const domainOf = (address: string) => address.slice(address.lastIndexOf("@") + 1);

/** An origin with nothing after it: `https://host` (a trailing `/` allowed). */
const isBareOrigin = (url: URL) => url.pathname === "/" && !url.search && !url.hash && !url.username;

const sameUrl = (a: string, b: string) => a.replace(/\/+$/, "") === b.replace(/\/+$/, "");

/**
 * What's wrong with `env` for a deploy to `target`: missing, malformed or
 * inconsistent variables, each named once per problem. Empty means good.
 * `scope: "server"` skips the variables only the deploy Action holds.
 */
export function checkDeployEnv(
  target: DeployTarget,
  env: Env,
  { scope = "deploy" }: { scope?: DeployEnvScope } = {},
): DeployEnvProblem[] {
  const problems: DeployEnvProblem[] = [];
  const problem = (variable: string, text: string) => problems.push({ variable, problem: text });
  const has = (name: string) => value(env, name) !== "";

  const required: string[] = [...REQUIRED];
  if (target === "staging") required.push(...REQUIRED_STAGING);
  // The demo's seed refuses without the seed password, as staging's does.
  if ((target === "staging" || target === "demo") && scope === "deploy")
    required.push(...REQUIRED_STAGING_DEPLOY);
  for (const name of required) if (!has(name)) problem(name, "is not set");

  // APP_ENV names the target (both run with NODE_ENV=production).
  if (has("APP_ENV") && value(env, "APP_ENV") !== target) problem("APP_ENV", `must be "${target}"`);

  // The origin every link is built from.
  if (has("APP_URL")) {
    const url = parseUrl(value(env, "APP_URL"));
    if (!url) problem("APP_URL", "is not a URL");
    else {
      if (url.protocol !== "https:") problem("APP_URL", "must be https");
      if (url.hostname !== TARGET_HOSTS[target] || url.port)
        problem("APP_URL", `must be on ${TARGET_HOSTS[target]}`);
      if (!isBareOrigin(url)) problem("APP_URL", "must be an origin, with no path");
    }
  }
  if (
    has("APP_URL") &&
    has("BETTER_AUTH_URL") &&
    !sameUrl(value(env, "BETTER_AUTH_URL"), value(env, "APP_URL"))
  )
    problem("BETTER_AUTH_URL", "must equal APP_URL");

  // The support page's link: only the deploy checks it, so a bad one never 503s the site.
  if (scope === "deploy" && has("SUPPORT_PAYMENT_LINK")) {
    const url = parseUrl(value(env, "SUPPORT_PAYMENT_LINK"));
    if (!url) problem("SUPPORT_PAYMENT_LINK", "is not a URL");
    else {
      if (url.protocol !== "https:") problem("SUPPORT_PAYMENT_LINK", "must be https");
      if (url.host !== "buy.stripe.com")
        problem("SUPPORT_PAYMENT_LINK", "must be a Stripe Payment Link (buy.stripe.com)");
      else if (target === "production" && url.pathname.startsWith("/test_"))
        problem("SUPPORT_PAYMENT_LINK", "must be a live link in production");
    }
  }

  // PowerSync: the server's JWT audience and the browser's endpoint are one URL.
  if (has("POWERSYNC_URL")) {
    const url = parseUrl(value(env, "POWERSYNC_URL"));
    if (!url) problem("POWERSYNC_URL", "is not a URL");
    else if (url.protocol !== "https:") problem("POWERSYNC_URL", "must be https");
  }
  if (
    has("POWERSYNC_URL") &&
    has("VITE_POWERSYNC_URL") &&
    !sameUrl(value(env, "POWERSYNC_URL"), value(env, "VITE_POWERSYNC_URL"))
  )
    problem("VITE_POWERSYNC_URL", "must equal POWERSYNC_URL");

  // Email.
  if (has("MAIL_SENDER") && value(env, "MAIL_SENDER") !== "resend")
    problem("MAIL_SENDER", 'must be "resend"');
  if (has("MAIL_FROM")) {
    const address = addressOf(value(env, "MAIL_FROM"));
    if (!address) problem("MAIL_FROM", "is not an email address");
    else if (!domainOf(address).startsWith("mail.")) problem("MAIL_FROM", "must send from a mail. subdomain");
  }
  if (has("SUPPORT_EMAIL")) {
    const address = addressOf(value(env, "SUPPORT_EMAIL"));
    if (!address) problem("SUPPORT_EMAIL", "is not an email address");
    else if (domainOf(address) === DEV_SUPPORT_DOMAIN) problem("SUPPORT_EMAIL", "is the dev default");
  }
  // Staging mails only the allowlist; production and the demo mail everyone,
  // so an allowlist there would be a staging setting copied by mistake.
  if (target !== "staging" && has("MAIL_ALLOWLIST")) problem("MAIL_ALLOWLIST", `must be empty in ${target}`);

  // Secrets.
  for (const name of [
    "BETTER_AUTH_SECRET",
    "CRON_SECRET",
    "INVITE_LINK_KEY",
    "HEALTH_SECRET",
    "DEMO_WAITLIST_SECRET",
  ]) {
    if (has(name) && value(env, name).length < MIN_SECRET_LENGTH)
      problem(name, `must be at least ${MIN_SECRET_LENGTH} characters`);
  }
  // Optional: Better Auth's versioned secrets, `<version>:<secret>`, current
  // first, for rotating BETTER_AUTH_SECRET (ops/runbook.md, _Rotation_).
  if (has("BETTER_AUTH_SECRETS")) {
    const versions = new Set<string>();
    value(env, "BETTER_AUTH_SECRETS")
      .split(",")
      .forEach((entry, i) => {
        const match = /^\s*(\d+):(.*)$/.exec(entry);
        const secret = match?.[2]?.trim() ?? "";
        if (!match?.[1]) problem("BETTER_AUTH_SECRETS", `entry ${i + 1} must be <version>:<secret>`);
        else if (versions.has(String(Number(match[1]))))
          problem("BETTER_AUTH_SECRETS", `entry ${i + 1} repeats version ${match[1]}`);
        else if (secret.length < MIN_SECRET_LENGTH)
          problem("BETTER_AUTH_SECRETS", `entry ${i + 1} must be at least ${MIN_SECRET_LENGTH} characters`);
        if (match?.[1]) versions.add(String(Number(match[1])));
      });
  }
  if (has("RESEND_WEBHOOK_SECRET")) {
    const secret = value(env, "RESEND_WEBHOOK_SECRET");
    if (!secret.startsWith("whsec_")) problem("RESEND_WEBHOOK_SECRET", "must start with whsec_");
    else if (secret.length - "whsec_".length < MIN_SECRET_LENGTH)
      problem("RESEND_WEBHOOK_SECRET", `must be at least ${MIN_SECRET_LENGTH} characters after whsec_`);
  }

  // The database: the app connects through Neon's pooler, as the app role.
  if (has("DATABASE_URL")) {
    const url = parseUrl(value(env, "DATABASE_URL"));
    if (!url || !/^postgres(ql)?:$/.test(url.protocol)) problem("DATABASE_URL", "is not a postgres URL");
    else {
      if (!url.hostname.split(".")[0]?.endsWith("-pooler"))
        problem("DATABASE_URL", "must use the pooled (-pooler) host");
      const user = decodeURIComponent(url.username);
      const migrations = parseUrl(value(env, "MIGRATIONS_DATABASE_URL"));
      const migrationsUser = migrations && decodeURIComponent(migrations.username);
      if (user === migrationsRoleFor(target) || (migrationsUser && user === migrationsUser))
        problem("DATABASE_URL", "must not be the migrations role");
    }
  }

  // The client IP: the host's own header, which a client
  // can't set (x-vercel-forwarded-for on Vercel). One header name.
  if (has("CLIENT_IP_HEADER") && !/^[a-z0-9-]+$/i.test(value(env, "CLIENT_IP_HEADER")))
    problem("CLIENT_IP_HEADER", "must be one header name");

  // The native app's origins: off (unset) until the app ships, or exactly 1.
  if (has("NATIVE_APP_ORIGINS") && value(env, "NATIVE_APP_ORIGINS") !== "1")
    problem("NATIVE_APP_ORIGINS", 'must be unset or "1"');

  // Staff sign in with their passkey alone: off (unset), or exactly 1. Never on the
  // demo, whose sign-in page has no passkey button.
  if (has("ADMIN_PASSKEY_ONLY")) {
    if (target === "demo") problem("ADMIN_PASSKEY_ONLY", "must be empty in demo");
    else if (value(env, "ADMIN_PASSKEY_ONLY") !== "1") problem("ADMIN_PASSKEY_ONLY", 'must be unset or "1"');
  }

  // Documents storage: all three or none; the problem names the missing ones.
  const storageSet = STORAGE_VARIABLES.filter(has);
  if (storageSet.length > 0 && storageSet.length < STORAGE_VARIABLES.length)
    for (const name of STORAGE_VARIABLES)
      if (!has(name)) problem(name, "is not set (documents storage needs all of them or none)");

  // The app link files: both or neither, each its shape.
  const appLinksSet = APP_LINK_VARIABLES.filter(has);
  if (appLinksSet.length === 1)
    for (const name of APP_LINK_VARIABLES)
      if (!has(name)) problem(name, "is not set (the app link files need both or neither)");
  if (has("APPLE_TEAM_ID") && appleTeamId(env) === null)
    problem("APPLE_TEAM_ID", "must be the ten-character Apple team id");
  if (has("ANDROID_CERT_SHA256") && androidFingerprints(env) === null)
    problem("ANDROID_CERT_SHA256", "must be SHA-256 fingerprints (AB:CD:…), comma-separated");

  // The phones' push keys: Apple's three or none, each key its shape.
  const apnsSet = APNS_VARIABLES.filter(has);
  if (apnsSet.length > 0 && apnsSet.length < APNS_VARIABLES.length)
    for (const name of APNS_VARIABLES)
      if (!has(name)) problem(name, "is not set (iPhone push needs all of them or none)");
  if (has("APNS_KEY_P8") && !isPrivateKey(value(env, "APNS_KEY_P8")))
    problem("APNS_KEY_P8", "must be Apple's .p8 key file, in base64");
  for (const name of ["APNS_KEY_ID", "APNS_TEAM_ID"])
    if (has(name) && !TEAM_ID.test(value(env, name))) problem(name, "must be Apple's ten-character id");
  if (has("FCM_SERVICE_ACCOUNT") && !isServiceAccount(value(env, "FCM_SERVICE_ACCOUNT")))
    problem("FCM_SERVICE_ACCOUNT", "must be a service account's JSON key file, in base64");

  // The seed's accounts on a public staging or demo need a secret password.
  if ((target === "staging" || target === "demo") && has("SEED_USER_PASSWORD")) {
    if (value(env, "SEED_USER_PASSWORD") === DEV_SEED_PASSWORD)
      problem("SEED_USER_PASSWORD", "is the dev default");
    else if (value(env, "SEED_USER_PASSWORD").length < 16)
      problem("SEED_USER_PASSWORD", "must be at least 16 characters");
  }

  return problems;
}

/** The problems as lines: `NAME problem`. Names only, never values. */
export const formatDeployEnvProblems = (problems: readonly DeployEnvProblem[]) =>
  problems.map((p) => `${p.variable} ${p.problem}`);

/**
 * The server's own check: nothing when `APP_ENV` is unset off Vercel (dev,
 * tests, check builds), a problem when it's unset on Vercel (which sets
 * `VERCEL`), so a deploy can't lose its checks with it (B-346); else
 * `checkDeployEnv` for it (an unknown `APP_ENV` is a problem).
 */
export function serverDeployEnvProblems(env: Env): DeployEnvProblem[] {
  const appEnv = value(env, "APP_ENV");
  if (!appEnv) return value(env, "VERCEL") ? [{ variable: "APP_ENV", problem: "is not set" }] : [];
  if (!isDeployTarget(appEnv))
    return [{ variable: "APP_ENV", problem: 'must be "staging", "production" or "demo"' }];
  return checkDeployEnv(appEnv, env, { scope: "server" });
}

let checked: DeployEnvProblem[] | undefined;

/**
 * A page React Router prerenders at build (marketing pages, robots.txt,
 * sitemap.xml). The build doesn't hold the deploy's secrets (`vercel pull`
 * leaves sensitive values empty), and its pages need none, so it isn't
 * refused. React Router's own test: its build sets `IS_RR_BUILD_REQUEST=yes`
 * in its process and the header on each request; a deployed server never has
 * the env var, so the header alone changes nothing.
 */
export const isPrerenderRequest = (request: Request, env: Env = process.env) =>
  env.IS_RR_BUILD_REQUEST === "yes" && request.headers.get("X-React-Router-Prerender") === "yes";

/**
 * Every request starts here (documents, `.data` and web-only resource
 * routes): a 503 while the environment is wrong, else null. Checked once per
 * server (lazily, on the first request, as config is read), and the names
 * logged once; Vercel's env changes only with a new deploy.
 */
export function deployEnvRefusal(
  request: Request,
  env: Env = process.env,
  log: (line: string) => void = (line) => console.error(line),
): Response | null {
  if (isPrerenderRequest(request, env)) return null;
  if (!checked) {
    checked = serverDeployEnvProblems(env);
    if (checked.length) {
      const names = [...new Set(checked.map((p) => p.variable))].join(", ");
      log(`deploy env: refusing to serve until these are fixed: ${names}`);
    }
  }
  if (!checked.length) return null;
  return new Response("Service unavailable: this deploy's configuration is incomplete.", {
    status: 503,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "60" },
  });
}

/** Tests only: forget the cached answer. */
export const resetDeployEnvCheck = () => {
  checked = undefined;
};
