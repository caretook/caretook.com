import { afterEach, describe, expect, it, vi } from "vitest";

import { DEPLOYED_ENVS } from "../../../../packages/data/src/utils/deployedEnvs";
import { DEFAULT_ROLE_NAMES, roleNamesFor } from "../../../../packages/data/src/db/roles/rolesSql";
import { DEV_SEED_PASSWORD as SEED_DEFAULT } from "../../../../packages/data/src/db/seeds/guard";
import { fcmAccount } from "../../../../packages/notifications/src/push/fcm";
import { MARKETING_LINKS } from "../routes/marketing/site/pages";
import {
  APNS_VARIABLES,
  checkDeployEnv,
  DEPLOY_ENV_VARIABLES,
  deployEnvRefusal,
  DEPLOY_TARGETS,
  DEV_SEED_PASSWORD,
  formatDeployEnvProblems,
  isDeployTarget,
  migrationsRoleFor,
  resetDeployEnvCheck,
  serverDeployEnvProblems,
  TARGET_HOSTS,
  type DeployTarget,
} from "./deployEnv";

// Fictional values throughout: long enough, on the right hosts.
const SECRET = "s".repeat(44);

const base = (target: DeployTarget) => {
  const origin = `https://${TARGET_HOSTS[target]}`;
  return {
    APP_ENV: target,
    APP_URL: origin,
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: SECRET,
    DATABASE_URL: `postgresql://${roleNamesFor(target).app}:pw@ep-fictional-123-pooler.us-east-2.aws.neon.tech/caretook`,
    MIGRATIONS_DATABASE_URL: `postgresql://${migrationsRoleFor(target)}:pw@ep-fictional-123.us-east-2.aws.neon.tech/caretook`,
    POWERSYNC_URL: "https://fictional.powersync.journeyapps.com",
    VITE_POWERSYNC_URL: "https://fictional.powersync.journeyapps.com",
    MAIL_SENDER: "resend",
    RESEND_API_KEY: "re_fictional",
    MAIL_FROM: "Caretook <no-reply@mail.caretook.com>",
    SUPPORT_EMAIL: "support@caretook.com",
    CRON_SECRET: SECRET,
    INVITE_LINK_KEY: SECRET,
    RESEND_WEBHOOK_SECRET: `whsec_${"w".repeat(32)}`,
    CLIENT_IP_HEADER: "x-vercel-forwarded-for",
  } as Record<string, string | undefined>;
};
const valid = {
  production: base("production"),
  staging: {
    ...base("staging"),
    MAIL_ALLOWLIST: "@caretook.com",
    SEED_USER_PASSWORD: "a-long-fictional-staging-password",
  },
  demo: {} as Record<string, string | undefined>,
};

const TARGETS = ["production", "staging"] as const;

const demo = { ...base("demo"), SEED_USER_PASSWORD: "a-long-fictional-demo-password" };
valid.demo = demo;

/** The variables with problems, for `env` (the valid one with `changes`). */
const problemsFor = (target: DeployTarget, changes: Record<string, string | undefined>) =>
  checkDeployEnv(target, { ...valid[target], ...changes });
const variables = (target: DeployTarget, changes: Record<string, string | undefined>) =>
  problemsFor(target, changes).map((p) => p.variable);

describe("checkDeployEnv", () => {
  it.each(TARGETS)("passes a complete %s environment", (target) => {
    expect(checkDeployEnv(target, valid[target])).toEqual([]);
  });

  it.each(TARGETS)("names every required variable that's missing or blank (%s)", (target) => {
    const required = [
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
      ...(target === "staging" ? ["MAIL_ALLOWLIST", "SEED_USER_PASSWORD"] : []),
    ];
    for (const name of required) {
      expect(problemsFor(target, { [name]: undefined })).toContainEqual({
        variable: name,
        problem: "is not set",
      });
      expect(variables(target, { [name]: "  " })).toContain(name);
    }
    const none = checkDeployEnv(target, {});
    expect(none.map((p) => p.variable).sort()).toEqual([...required].sort());
  });

  describe("documents storage", () => {
    const ALL = {
      BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_fictional_token",
      FILES_KMS_KEY_ARN: "arn:aws:kms:us-east-2:111122223333:key/fictional-key-id",
      FILES_AWS_ROLE_ARN: "arn:aws:iam::111122223333:role/fictional-role",
    };
    const NONE = {
      BLOB_READ_WRITE_TOKEN: undefined,
      FILES_KMS_KEY_ARN: undefined,
      FILES_AWS_ROLE_ARN: undefined,
    };

    it.each(TARGETS)("passes with all three set (%s)", (target) => {
      expect(problemsFor(target, ALL)).toEqual([]);
    });

    it.each(TARGETS)("passes with none set: documents stay off (%s)", (target) => {
      expect(problemsFor(target, NONE)).toEqual([]);
    });

    it.each(TARGETS)("with one set, names the other two and never a value (%s)", (target) => {
      for (const set of Object.keys(ALL)) {
        const found = problemsFor(target, { ...NONE, [set]: ALL[set as keyof typeof ALL] });
        expect(found.map((p) => p.variable).sort()).toEqual(
          Object.keys(ALL)
            .filter((name) => name !== set)
            .sort(),
        );
        expect(JSON.stringify(found)).not.toContain(ALL[set as keyof typeof ALL]);
      }
    });

    it("with two set, names the third", () => {
      expect(variables("staging", { ...ALL, FILES_AWS_ROLE_ARN: " " })).toEqual(["FILES_AWS_ROLE_ARN"]);
    });

    it.each(TARGETS)("takes AWS_REGION and FILES_MASTER_KEY alone as no problem (%s)", (target) => {
      expect(problemsFor(target, { AWS_REGION: "us-east-2" })).toEqual([]);
      expect(problemsFor(target, { FILES_MASTER_KEY: "dev-key" })).toEqual([]);
    });
  });

  it("knows every variable it checks", () => {
    for (const name of Object.keys(valid.staging)) expect(DEPLOY_ENV_VARIABLES).toContain(name);
    expect(DEPLOY_ENV_VARIABLES).toContain("NATIVE_APP_ORIGINS");
  });

  it.each(TARGETS)("takes an optional BETTER_AUTH_SECRETS list of long, versioned secrets (%s)", (target) => {
    const other = "t".repeat(44);
    expect(DEPLOY_ENV_VARIABLES).toContain("BETTER_AUTH_SECRETS");
    expect(variables(target, { BETTER_AUTH_SECRETS: `2:${other}, 1:${SECRET}` })).toEqual([]);
    expect(problemsFor(target, { BETTER_AUTH_SECRETS: `2:${other},${SECRET}` })).toEqual([
      { variable: "BETTER_AUTH_SECRETS", problem: "entry 2 must be <version>:<secret>" },
    ]);
    expect(problemsFor(target, { BETTER_AUTH_SECRETS: `1:${other},01:${SECRET}` })).toEqual([
      { variable: "BETTER_AUTH_SECRETS", problem: "entry 2 repeats version 01" },
    ]);
    expect(problemsFor(target, { BETTER_AUTH_SECRETS: "1:short" })).toEqual([
      { variable: "BETTER_AUTH_SECRETS", problem: "entry 1 must be at least 32 characters" },
    ]);
    // Names only, never the value.
    const lines = formatDeployEnvProblems(problemsFor(target, { BETTER_AUTH_SECRETS: "1:short" }));
    expect(lines.join("\n")).not.toContain("short");
  });

  it.each(TARGETS)("needs CLIENT_IP_HEADER to be one header name (%s)", (target) => {
    expect(variables(target, { CLIENT_IP_HEADER: "X-Vercel-Forwarded-For" })).toEqual([]);
    for (const bad of ["x-vercel-forwarded-for, x-forwarded-for", "x vercel", "x-real-ip:"])
      expect(variables(target, { CLIENT_IP_HEADER: bad }), bad).toEqual(["CLIENT_IP_HEADER"]);
  });

  it.each(TARGETS)("takes NATIVE_APP_ORIGINS unset or 1, nothing else (%s)", (target) => {
    expect(variables(target, { NATIVE_APP_ORIGINS: undefined })).toEqual([]);
    expect(variables(target, { NATIVE_APP_ORIGINS: "" })).toEqual([]);
    expect(variables(target, { NATIVE_APP_ORIGINS: "1" })).toEqual([]);
    for (const bad of ["0", "true", "yes", "capacitor://localhost"])
      expect(variables(target, { NATIVE_APP_ORIGINS: bad }), bad).toEqual(["NATIVE_APP_ORIGINS"]);
  });

  it.each(TARGETS)("takes ADMIN_PASSKEY_ONLY unset or 1, nothing else (%s)", (target) => {
    expect(variables(target, { ADMIN_PASSKEY_ONLY: "" })).toEqual([]);
    expect(variables(target, { ADMIN_PASSKEY_ONLY: "1" })).toEqual([]);
    for (const bad of ["0", "true"])
      expect(variables(target, { ADMIN_PASSKEY_ONLY: bad }), bad).toEqual(["ADMIN_PASSKEY_ONLY"]);
  });

  it.each(TARGETS)(
    "takes either app link variable, alone or with the other, each its shape (%s)",
    (target) => {
      // Fictional: a made-up team id and fingerprint.
      const print = Array.from({ length: 32 }, () => "AB").join(":");
      expect(
        variables(target, { APPLE_TEAM_ID: "AB12CD34EF", ANDROID_CERT_SHA256: `${print}, ${print}` }),
      ).toEqual([]);
      expect(variables(target, { APPLE_TEAM_ID: "AB12CD34EF" })).toEqual([]);
      expect(variables(target, { ANDROID_CERT_SHA256: print })).toEqual([]);
      expect(variables(target, { APPLE_TEAM_ID: "ab12" })).toEqual(["APPLE_TEAM_ID"]);
      expect(variables(target, { ANDROID_CERT_SHA256: "AB:CD" })).toEqual(["ANDROID_CERT_SHA256"]);
      expect(variables(target, { APPLE_TEAM_ID: "ab12", ANDROID_CERT_SHA256: "AB:CD" })).toEqual([
        "APPLE_TEAM_ID",
        "ANDROID_CERT_SHA256",
      ]);
    },
  );

  describe("the phones' push keys", () => {
    // Fictional: a made-up key, ids and account.
    const pem = "-----BEGIN PRIVATE KEY-----\nbWFkZS11cA==\n-----END PRIVATE KEY-----\n";
    const encode = (text: string) => Buffer.from(text).toString("base64");
    const APNS = { APNS_KEY_P8: encode(pem), APNS_KEY_ID: "AB12CD34EF", APNS_TEAM_ID: "GH56IJ78KL" };
    const NONE = { APNS_KEY_P8: "", APNS_KEY_ID: "", APNS_TEAM_ID: "" };
    const ACCOUNT = { project_id: "fictional", client_email: "push@fictional.example", private_key: pem };

    it.each(TARGETS)("takes Apple's three or none, naming what's missing (%s)", (target) => {
      expect(problemsFor(target, NONE)).toEqual([]);
      expect(problemsFor(target, APNS)).toEqual([]);
      for (const left of APNS_VARIABLES)
        expect(variables(target, { ...APNS, [left]: " " }), left).toEqual([left]);
      expect(variables(target, { ...NONE, APNS_KEY_ID: APNS.APNS_KEY_ID }).sort()).toEqual([
        "APNS_KEY_P8",
        "APNS_TEAM_ID",
      ]);
    });

    it("refuses a value of the wrong shape, and never says it", () => {
      const bad = { APNS_KEY_P8: pem, APNS_KEY_ID: "short-id", APNS_TEAM_ID: "ab12cd34ef" };
      const found = problemsFor("staging", { ...bad, FCM_SERVICE_ACCOUNT: JSON.stringify(ACCOUNT) });
      expect(found.map((p) => p.variable)).toEqual([...APNS_VARIABLES, "FCM_SERVICE_ACCOUNT"]);
      for (const value of [...Object.values(bad), ACCOUNT.client_email])
        expect(JSON.stringify(found)).not.toContain(value);
    });

    it("agrees with the sender on what a service account is", () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const files = [
        ACCOUNT,
        ...Object.keys(ACCOUNT).map((left) => ({ ...ACCOUNT, [left]: undefined })),
        { ...ACCOUNT, project_id: 7 },
      ];
      const taken = files.map((file) => {
        const env = { FCM_SERVICE_ACCOUNT: encode(JSON.stringify(file)) };
        const good = variables("staging", env).length === 0;
        expect(fcmAccount(env) !== null).toBe(good);
        return good;
      });
      expect(taken).toEqual([true, false, false, false, false]);
      vi.restoreAllMocks();
    });
  });

  it.each(TARGETS)("needs APP_ENV to name the target (%s)", (target) => {
    const other = target === "production" ? "staging" : "production";
    expect(variables(target, { APP_ENV: other })).toContain("APP_ENV");
  });

  describe("APP_URL", () => {
    it.each(TARGETS)("is https on the target's host, with no path (%s)", (target) => {
      const host = target === "production" ? "caretook.com" : "staging.caretook.com";
      const wrongHost = target === "production" ? "staging.caretook.com" : "caretook.com";
      for (const url of [
        `http://${host}`,
        `https://${wrongHost}`,
        `https://www.${host}`,
        `https://${host}:8443`,
        `https://${host}/app`,
        "not a url",
      ]) {
        expect(variables(target, { APP_URL: url, BETTER_AUTH_URL: url }), url).toContain("APP_URL");
      }
      expect(variables(target, { APP_URL: `https://${host}/`, BETTER_AUTH_URL: `https://${host}` })).toEqual(
        [],
      );
    });

    it.each(TARGETS)("is what BETTER_AUTH_URL says too (%s)", (target) => {
      expect(variables(target, { BETTER_AUTH_URL: "https://other.caretook.com" })).toEqual([
        "BETTER_AUTH_URL",
      ]);
    });
  });

  it.each(TARGETS)("needs POWERSYNC_URL https and equal to VITE_POWERSYNC_URL (%s)", (target) => {
    expect(variables(target, { VITE_POWERSYNC_URL: "https://elsewhere.powersync.journeyapps.com" })).toEqual([
      "VITE_POWERSYNC_URL",
    ]);
    expect(
      variables(target, {
        POWERSYNC_URL: "http://localhost:8080",
        VITE_POWERSYNC_URL: "http://localhost:8080",
      }),
    ).toEqual(["POWERSYNC_URL"]);
  });

  describe("email", () => {
    it.each(TARGETS)("sends with Resend (%s)", (target) => {
      expect(variables(target, { MAIL_SENDER: "log" })).toEqual(["MAIL_SENDER"]);
      expect(variables(target, { MAIL_SENDER: "memory" })).toEqual(["MAIL_SENDER"]);
      expect(variables(target, { RESEND_API_KEY: "" })).toEqual(["RESEND_API_KEY"]);
    });

    it.each(TARGETS)("sends from a mail. subdomain (%s)", (target) => {
      expect(variables(target, { MAIL_FROM: "Caretook <no-reply@caretook.com>" })).toEqual(["MAIL_FROM"]);
      expect(variables(target, { MAIL_FROM: "Caretook" })).toEqual(["MAIL_FROM"]);
      expect(variables(target, { MAIL_FROM: "no-reply@mail.caretook.com" })).toEqual([]);
    });

    it.each(TARGETS)("has a real support address (%s)", (target) => {
      expect(variables(target, { SUPPORT_EMAIL: "support@example.com" })).toEqual(["SUPPORT_EMAIL"]);
      expect(variables(target, { SUPPORT_EMAIL: "support" })).toEqual(["SUPPORT_EMAIL"]);
    });

    it("mails only the allowlist on staging, and everyone in production", () => {
      expect(variables("staging", { MAIL_ALLOWLIST: "" })).toEqual(["MAIL_ALLOWLIST"]);
      expect(variables("production", { MAIL_ALLOWLIST: "@caretook.com" })).toEqual(["MAIL_ALLOWLIST"]);
      expect(variables("production", { MAIL_ALLOWLIST: "" })).toEqual([]);
    });
  });

  describe("secrets", () => {
    it.each(TARGETS)("are long enough (%s)", (target) => {
      for (const name of [
        "BETTER_AUTH_SECRET",
        "CRON_SECRET",
        "INVITE_LINK_KEY",
        "HEALTH_SECRET",
        "DEMO_WAITLIST_SECRET",
      ]) {
        expect(variables(target, { [name]: "short" })).toEqual([name]);
        expect(variables(target, { [name]: "x".repeat(31) })).toEqual([name]);
        expect(variables(target, { [name]: "x".repeat(32) })).toEqual([]);
      }
    });

    it.each(TARGETS)("include a Svix webhook secret (%s)", (target) => {
      expect(variables(target, { RESEND_WEBHOOK_SECRET: "w".repeat(40) })).toEqual(["RESEND_WEBHOOK_SECRET"]);
      expect(variables(target, { RESEND_WEBHOOK_SECRET: "whsec_short" })).toEqual(["RESEND_WEBHOOK_SECRET"]);
    });
  });

  describe("DATABASE_URL", () => {
    it.each(TARGETS)("goes through Neon's pooler (%s)", (target) => {
      expect(
        variables(target, {
          DATABASE_URL: "postgresql://caretook_app:pw@ep-fictional-123.us-east-2.aws.neon.tech/caretook",
        }),
      ).toEqual(["DATABASE_URL"]);
      expect(variables(target, { DATABASE_URL: "mysql://x@y-pooler.z/db" })).toEqual(["DATABASE_URL"]);
    });

    it.each(DEPLOY_TARGETS)("isn't the migrations role (%s)", (target) => {
      const asMigrations = `postgresql://${migrationsRoleFor(target)}:pw@ep-fictional-123-pooler.us-east-2.aws.neon.tech/caretook`;
      expect(variables(target, { DATABASE_URL: asMigrations })).toEqual(["DATABASE_URL"]);
      // Without MIGRATIONS_DATABASE_URL (the server's env), the role's name still gives it away.
      expect(variables(target, { DATABASE_URL: asMigrations, MIGRATIONS_DATABASE_URL: undefined })).toEqual([
        "DATABASE_URL",
      ]);
      // A differently named migrations role, matched through MIGRATIONS_DATABASE_URL.
      expect(
        variables(target, {
          DATABASE_URL: "postgresql://owner:pw@ep-fictional-123-pooler.us-east-2.aws.neon.tech/caretook",
          MIGRATIONS_DATABASE_URL: "postgresql://owner:pw@ep-fictional-123.us-east-2.aws.neon.tech/caretook",
        }),
      ).toEqual(["DATABASE_URL"]);
    });
  });

  describe("SUPPORT_PAYMENT_LINK", () => {
    const LIVE = "https://buy.stripe.com/fictional0001";
    const TEST = "https://buy.stripe.com/test_fictional0001";

    it("takes a live link everywhere, a test link only off production, and none at all", () => {
      for (const target of DEPLOY_TARGETS) {
        expect(variables(target, { SUPPORT_PAYMENT_LINK: LIVE })).toEqual([]);
        expect(variables(target, { SUPPORT_PAYMENT_LINK: undefined })).toEqual([]);
        expect(variables(target, { SUPPORT_PAYMENT_LINK: " " })).toEqual([]);
      }
      expect(variables("staging", { SUPPORT_PAYMENT_LINK: TEST })).toEqual([]);
      expect(problemsFor("production", { SUPPORT_PAYMENT_LINK: TEST })).toEqual([
        { variable: "SUPPORT_PAYMENT_LINK", problem: "must be a live link in production" },
      ]);
    });

    it.each(TARGETS)("refuses what isn't an https Stripe Payment Link (%s)", (target) => {
      for (const [link, problem] of [
        ["buy.stripe.com/fictional0001", "is not a URL"],
        ["http://buy.stripe.com/fictional0001", "must be https"],
        [
          "https://buy.stripe.com.example.com/fictional0001",
          "must be a Stripe Payment Link (buy.stripe.com)",
        ],
      ]) {
        expect(problemsFor(target, { SUPPORT_PAYMENT_LINK: link }), link).toEqual([
          { variable: "SUPPORT_PAYMENT_LINK", problem },
        ]);
      }
    });

    it("never stops the running server", () => {
      expect(serverDeployEnvProblems({ ...valid.production, SUPPORT_PAYMENT_LINK: "not a url" })).toEqual([]);
    });
  });

  describe("SEED_USER_PASSWORD", () => {
    it("is the seed's dev default here too", () => {
      expect(DEV_SEED_PASSWORD).toBe(SEED_DEFAULT);
    });

    it("is set on staging, and not the dev default", () => {
      expect(variables("staging", { SEED_USER_PASSWORD: DEV_SEED_PASSWORD })).toEqual(["SEED_USER_PASSWORD"]);
      expect(variables("staging", { SEED_USER_PASSWORD: "short" })).toEqual(["SEED_USER_PASSWORD"]);
    });

    it("isn't needed in production, or by the staging server (the seed runs in the Action)", () => {
      expect(variables("production", { SEED_USER_PASSWORD: undefined })).toEqual([]);
      expect(
        checkDeployEnv("staging", { ...valid.staging, SEED_USER_PASSWORD: undefined }, { scope: "server" }),
      ).toEqual([]);
    });
  });

  it("never puts a value in a problem", () => {
    const env = Object.fromEntries(Object.keys(valid.staging).map((name) => [name, `value-of-${name}-xyz`]));
    const lines = formatDeployEnvProblems(checkDeployEnv("staging", env)).join("\n");
    expect(lines).not.toMatch(/value-of-/);
  });
});

describe("role names per environment", () => {
  it("gives the demo its own three roles and staging, production and local today's", () => {
    const demoNames = roleNamesFor("demo");
    for (const role of ["migrations", "app", "replication"] as const) {
      expect(demoNames[role]).not.toBe(roleNamesFor("staging")[role]);
      expect(demoNames[role]).toMatch(/^caretook_demo_/);
    }
    expect(demoNames.publication).toBe(DEFAULT_ROLE_NAMES.publication);
    for (const env of ["staging", "production", undefined, ""])
      expect(roleNamesFor(env)).toEqual(DEFAULT_ROLE_NAMES);
  });

  it.each(DEPLOY_TARGETS)(
    "names the deploy check's migrations role as the data package does (%s)",
    (target) => {
      expect(migrationsRoleFor(target)).toBe(roleNamesFor(target).migrations);
    },
  );
});

describe("the demo target", () => {
  const demoVariables = (changes: Record<string, string | undefined>) =>
    checkDeployEnv("demo", { ...demo, ...changes }).map((p) => p.variable);

  it("refuses ADMIN_PASSKEY_ONLY: its sign-in page has no passkey button", () => {
    expect(demoVariables({ ADMIN_PASSKEY_ONLY: undefined })).toEqual([]);
    expect(demoVariables({ ADMIN_PASSKEY_ONLY: "1" })).toEqual(["ADMIN_PASSKEY_ONLY"]);
  });

  it("is a deploy target, and the targets are the data package's deployed environments", () => {
    expect(isDeployTarget("demo")).toBe(true);
    expect([...DEPLOY_TARGETS]).toEqual([...DEPLOYED_ENVS]);
  });

  it("is where caretook.com's demo link goes", () => {
    expect(MARKETING_LINKS.demo).toBe(`https://${TARGET_HOSTS.demo}`);
  });

  it("links back to the main site", () => {
    expect(MARKETING_LINKS.mainSite).toBe(`https://${TARGET_HOSTS.production}`);
  });

  it("passes with APP_ENV=demo on demo.caretook.com and an empty allowlist", () => {
    expect(checkDeployEnv("demo", demo)).toEqual([]);
    expect(demoVariables({ MAIL_ALLOWLIST: "" })).toEqual([]);
  });

  it("refuses an allowlist, another host, and a missing or dev seed password", () => {
    expect(demoVariables({ MAIL_ALLOWLIST: "@caretook.com" })).toEqual(["MAIL_ALLOWLIST"]);
    expect(demoVariables({ APP_URL: "https://staging.caretook.com" })).toEqual([
      "APP_URL",
      "BETTER_AUTH_URL",
    ]);
    expect(demoVariables({ SEED_USER_PASSWORD: undefined })).toEqual(["SEED_USER_PASSWORD"]);
    expect(demoVariables({ SEED_USER_PASSWORD: DEV_SEED_PASSWORD })).toEqual(["SEED_USER_PASSWORD"]);
    expect(demoVariables({ SEED_USER_PASSWORD: "short" })).toEqual(["SEED_USER_PASSWORD"]);
  });

  it("refuses APP_ENV=staging under the demo target, and needs no seed password on the server", () => {
    expect(demoVariables({ APP_ENV: "staging" })).toEqual(["APP_ENV"]);
    expect(checkDeployEnv("demo", { ...demo, SEED_USER_PASSWORD: undefined }, { scope: "server" })).toEqual(
      [],
    );
    expect(serverDeployEnvProblems({ ...demo, SEED_USER_PASSWORD: undefined })).toEqual([]);
  });
});

describe("serverDeployEnvProblems", () => {
  it("checks nothing when APP_ENV is unset (dev, tests, check builds)", () => {
    expect(serverDeployEnvProblems({})).toEqual([]);
    expect(serverDeployEnvProblems({ APP_ENV: " " })).toEqual([]);
  });

  it("refuses an unset APP_ENV on Vercel", () => {
    const missing = [{ variable: "APP_ENV", problem: "is not set" }];
    expect(serverDeployEnvProblems({ VERCEL: "1" })).toEqual(missing);
    expect(serverDeployEnvProblems({ ...valid.production, VERCEL: "1", APP_ENV: " " })).toEqual(missing);
    expect(serverDeployEnvProblems({ ...valid.production, VERCEL: "1" })).toEqual([]);
  });

  it("refuses an unknown APP_ENV", () => {
    expect(serverDeployEnvProblems({ APP_ENV: "prod" }).map((p) => p.variable)).toEqual(["APP_ENV"]);
  });
});

describe("deployEnvRefusal", () => {
  const page = new Request("https://caretook.com/features");
  afterEach(resetDeployEnvCheck);

  it("serves normally when APP_ENV is unset", () => {
    const logged: string[] = [];
    expect(deployEnvRefusal(page, { NODE_ENV: "production" }, (line) => logged.push(line))).toBeNull();
    expect(logged).toEqual([]);
  });

  it("answers 503 on Vercel when APP_ENV is unset, naming only it", () => {
    const logged: string[] = [];
    const env = { ...valid.production, APP_ENV: undefined, VERCEL: "1" };
    expect(deployEnvRefusal(page, env, (line) => logged.push(line))?.status).toBe(503);
    expect(logged).toEqual(["deploy env: refusing to serve until these are fixed: APP_ENV"]);
  });

  it("serves normally with a complete environment", () => {
    expect(deployEnvRefusal(page, { ...valid.production }, () => {})).toBeNull();
  });

  it("answers 503 and logs the variables' names, never their values, once", async () => {
    const logged: string[] = [];
    const env = { ...valid.production, CRON_SECRET: "tiny-secret-value", RESEND_API_KEY: undefined };
    const response = deployEnvRefusal(page, env, (line) => logged.push(line));
    expect(response?.status).toBe(503);
    const body = await response!.text();
    expect(logged).toHaveLength(1);
    expect(logged[0]).toContain("CRON_SECRET");
    expect(logged[0]).toContain("RESEND_API_KEY");
    for (const text of [logged[0], body]) {
      expect(text).not.toContain("tiny-secret-value");
      expect(text).not.toContain(SECRET);
    }
    // The body names nothing: the public needn't know what's missing.
    expect(body).not.toContain("CRON_SECRET");

    // Checked once per server: later requests get the same answer, logged once.
    expect(deployEnvRefusal(page, env, (line) => logged.push(line))?.status).toBe(503);
    expect(logged).toHaveLength(1);
  });

  it("lets the build prerender pages without the deploy's secrets", () => {
    const logged: string[] = [];
    const prerender = new Request("http://127.0.0.1:61234/features", {
      headers: { "X-React-Router-Prerender": "yes" },
    });
    const build = { APP_ENV: "staging", IS_RR_BUILD_REQUEST: "yes" };
    expect(deployEnvRefusal(prerender, build, (line) => logged.push(line))).toBeNull();
    const vercelBuild = { VERCEL: "1", IS_RR_BUILD_REQUEST: "yes" };
    expect(deployEnvRefusal(prerender, vercelBuild, (line) => logged.push(line))).toBeNull();
    expect(logged).toEqual([]);
    // The header alone, on a deployed server, is refused like any request.
    expect(deployEnvRefusal(prerender, { APP_ENV: "staging" }, () => {})?.status).toBe(503);
  });
});
