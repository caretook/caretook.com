import type * as Data from "@caretook/data";
import type { CallEntry, LimitDef } from "./callLimits";

import { readFileSync } from "node:fs";
import { createAuth } from "@caretook/auth";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PRERENDER_PATHS } from "../../../apps/web/app/routes/marketing/site/pages";
import { composeRoutes } from "../../../apps/web/app/routes";
import { BETTER_AUTH_COPIED_FROM, CALL_LIMITS, LIMITS, surfaceOf } from "./callLimits";

// The limits manifest against what it was copied from: the betterAuth.*
// numbers against the rate-limit rules Better Auth applies to each listed
// /api/auth path (its plugins' rules as packages/auth builds them; the core
// rules, which no config exposes, by the version they were copied from), and
// the HTTP routes against apps/web's routes.ts. callLimits.int.test.ts
// sweeps the oRPC procedures and the Better Auth endpoints served.

// Building the instance starts its OAuth provider, which looks up its resource
// and creates it if missing. Auth's database here answers that one lookup with
// a row (already seeded, so nothing is written) and has no other query.
vi.mock("@caretook/data", async (importOriginal) => ({
  ...(await importOriginal<typeof Data>()),
  getDb: () => ({
    select: () => ({ from: () => ({ where: () => Promise.resolve([{ id: "seeded-resource" }]) }) }),
  }),
}));

/** One Better Auth rate-limit rule: `max` requests per `window` seconds on the paths it matches. */
type Rule = { pathMatcher: (path: string) => boolean; window: number; max: number };

/** A rule and where it's from, for the messages. */
type SourcedRule = Rule & { from: string };

/**
 * Better Auth's core rules, as its rate limiter applies them (no config
 * exposes them): the default, then its special rules, first match wins.
 * Copied from the version in BETTER_AUTH_COPIED_FROM.
 */
const CORE_RULES: SourcedRule[] = [
  {
    from: "core: sign-in special rule",
    pathMatcher: (path) =>
      ["/sign-in", "/sign-up", "/change-password", "/change-email"].some((p) => path.startsWith(p)),
    window: 10,
    max: 3,
  },
  {
    from: "core: email special rule",
    pathMatcher: (path) =>
      ["/request-password-reset", "/send-verification-email"].includes(path) ||
      path.startsWith("/forget-password") ||
      ["/email-otp/send-verification-otp", "/email-otp/request-password-reset"].includes(path),
    window: 60,
    max: 3,
  },
];
const CORE_DEFAULT = { from: "core: default rule", window: 10, max: 100 };

/** The rule Better Auth applies to `path` (under /api/auth): a plugin's (the last match) over a core one. */
const ruleFor = (path: string, pluginRules: readonly SourcedRule[]) =>
  [...pluginRules].reverse().find((rule) => rule.pathMatcher(path)) ??
  CORE_RULES.find((rule) => rule.pathMatcher(path)) ??
  CORE_DEFAULT;

const perWindow = (max: number | undefined, windowMs: number | undefined) =>
  `${max} per ${(windowMs ?? 0) / 1000} s`;

/** Each listed /api/auth call whose betterAuth.* limit isn't the rule Better Auth applies to it. */
const authRuleDrift = (
  manifest: Record<string, CallEntry>,
  limits: Record<string, LimitDef>,
  pluginRules: readonly SourcedRule[],
) =>
  Object.entries(manifest)
    .filter(([call]) => surfaceOf(call) === "auth")
    .flatMap(([call, entry]) => {
      const named = entry.limits.filter((name) => name.startsWith("betterAuth."));
      if (named.length !== 1) return [`${call}: lists ${named.length} betterAuth.* limits, not one`];
      const name = named[0]!;
      const listed = limits[name];
      // Better Auth matches the concrete path; a `:param` stands for any segment.
      const path = call.slice("/api/auth".length).replace(/:[^/]+/g, "x");
      const rule = ruleFor(path, pluginRules);
      if (listed?.limit === rule.max && listed?.windowMs === rule.window * 1000) return [];
      return [
        `${call}: lists ${name} (${perWindow(listed?.limit, listed?.windowMs)}), ` +
          `Better Auth applies ${perWindow(rule.max, rule.window * 1000)} (${rule.from})`,
      ];
    });

/** The rules each plugin of a built instance sets, by plugin id. */
const pluginRulesOf = (auth: ReturnType<typeof createAuth>): SourcedRule[] =>
  (auth.options.plugins as { id: string; rateLimit?: Rule[] }[]).flatMap((plugin) =>
    (plugin.rateLimit ?? []).map((rule) => ({ ...rule, from: `plugin ${plugin.id}` })),
  );

/** Our own rateLimit options that would replace the core rules the manifest copied. */
const coreOverrides = (options: Record<string, unknown> | undefined) =>
  ["window", "max", "customRules"].filter((key) => options?.[key] !== undefined);

/** Each package.json whose better-auth pin isn't the version the core rules were copied from. */
const versionDrift = (pins: Record<string, string | undefined>, copiedFrom: string) =>
  Object.entries(pins)
    .filter(([, pin]) => pin !== copiedFrom)
    .map(
      ([file, pin]) =>
        `${file} pins better-auth ${pin}, but betterAuth.default, betterAuth.signIn and betterAuth.email ` +
        `(and CORE_RULES here) were copied from ${copiedFrom}: recheck them against that version's ` +
        `rate limiter (its default window and max, getDefaultSpecialRules), then set BETTER_AUTH_COPIED_FROM`,
    );

/** A route config entry, as React Router's route helpers build them (its type is apps/web's). */
type RouteConfigEntry = { path?: string; id?: string; children?: RouteConfigEntry[] };

type Flat = { path: string; id?: string; leaf: boolean; under: string[] };

const flatten = (routes: RouteConfigEntry[], parent = "", under: string[] = []): Flat[] =>
  routes.flatMap((r) => {
    const path = r.path ? `${parent}/${r.path}` : parent;
    const ids = r.id ? [...under, r.id] : under;
    return [
      { path: path || "/", id: r.id, leaf: !r.children?.length, under },
      ...flatten(r.children ?? [], path, ids),
    ];
  });

/** The web-only paths outside /api/auth and /rpc that a request can reach (prerendered files left out). */
const httpRoutesOf = (routes: RouteConfigEntry[], prerendered: readonly string[]) =>
  flatten(routes)
    .filter((r) => r.leaf && r.under.includes("web"))
    .map((r) => r.path)
    .filter((path) => !["/api/auth/*", "/rpc/*"].includes(path) && !prerendered.includes(path));

/** Whether a manifest entry covers `path`: the same path, or `<prefix>/*` covering the prefix and below. */
const covers = (call: string, path: string) =>
  call.endsWith("/*") ? path === call.slice(0, -2) || path.startsWith(call.slice(0, -1)) : call === path;

/** HTTP routes served but not in the manifest, and manifest HTTP entries no route serves. */
const routeDrift = (manifest: Record<string, CallEntry>, served: readonly string[]) => {
  const listed = Object.keys(manifest).filter((call) => surfaceOf(call) === "http");
  return [
    ...served
      .filter((path) => !listed.some((call) => covers(call, path)))
      .map((path) => `${path}: served (routes.ts) but not in CALL_LIMITS`),
    ...listed
      .filter((call) => !served.some((path) => covers(call, path)))
      .map((call) => `${call}: in CALL_LIMITS but no route serves it`),
  ];
};

const pinOf = (file: string) => {
  const pkg = JSON.parse(readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8")) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  return pkg.dependencies?.["better-auth"] ?? pkg.devDependencies?.["better-auth"];
};
const PIN_FILES = ["packages/auth/package.json", "packages/data/package.json"];

describe("the limits manifest against Better Auth", () => {
  let auth: ReturnType<typeof createAuth>;
  beforeAll(async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "unit-test-secret-not-used-for-anything");
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:5173");
    auth = createAuth();
    // Its plugins' startup is over (and worked) before the environment is restored.
    await auth.$context;
  });
  afterAll(() => vi.unstubAllEnvs());

  it("lists the rule Better Auth applies to each /api/auth call", () => {
    const rules = pluginRulesOf(auth);
    expect(rules.map((rule) => rule.from)).toEqual(
      expect.arrayContaining(["plugin magic-link", "plugin email-otp"]),
    );
    expect(authRuleDrift(CALL_LIMITS, LIMITS, rules)).toEqual([]);
  });

  it("sets none of the core rules the manifest copied", () => {
    expect(coreOverrides(auth.options.rateLimit as Record<string, unknown> | undefined)).toEqual([]);
  });

  it("was copied from the Better Auth version pinned", () => {
    const pins = Object.fromEntries(PIN_FILES.map((file) => [file, pinOf(file)]));
    expect(versionDrift(pins, BETTER_AUTH_COPIED_FROM)).toEqual([]);
  });

  it("names a drifted number, from the manifest or from a plugin", () => {
    const rules = pluginRulesOf(auth);
    const drifted = { ...LIMITS, "betterAuth.signIn": { ...LIMITS["betterAuth.signIn"], limit: 5 } };
    expect(authRuleDrift(CALL_LIMITS, drifted, rules)).toContain(
      "/api/auth/sign-in/email: lists betterAuth.signIn (5 per 10 s), " +
        "Better Auth applies 3 per 10 s (core: sign-in special rule)",
    );

    const tokenRule = rules.find((rule) => rule.pathMatcher("/oauth2/token"))!;
    const moved = [...rules, { ...tokenRule, max: 40 }];
    expect(authRuleDrift(CALL_LIMITS, LIMITS, moved)).toEqual([
      "/api/auth/oauth2/token: lists betterAuth.oauthToken (20 per 60 s), " +
        `Better Auth applies 40 per 60 s (${tokenRule.from})`,
    ]);
  });

  it("names a core rule replaced in our config", () => {
    expect(coreOverrides({ storage: "database", max: 50 })).toEqual(["max"]);
  });

  it("names a version bump and what to recheck", () => {
    const [message, ...rest] = versionDrift(
      { "packages/auth/package.json": "1.8.0", "packages/data/package.json": BETTER_AUTH_COPIED_FROM },
      BETTER_AUTH_COPIED_FROM,
    );
    expect(rest).toEqual([]);
    expect(message).toContain(`packages/auth/package.json pins better-auth 1.8.0`);
    expect(message).toContain(`copied from ${BETTER_AUTH_COPIED_FROM}`);
    expect(message).toContain("getDefaultSpecialRules");
  });
});

describe("the limits manifest against routes.ts", () => {
  const served = httpRoutesOf(composeRoutes(false), PRERENDER_PATHS);

  it("lists every HTTP route served, and none that's gone", () => {
    expect(served).toEqual(expect.arrayContaining(["/mcp", "/api/cron/outbox", "/admin/users/:userId"]));
    expect(routeDrift(CALL_LIMITS, served)).toEqual([]);
  });

  it("names an unlisted route and a listed one that's gone", () => {
    expect(routeDrift(CALL_LIMITS, [...served, "/api/new-hook"])).toEqual([
      "/api/new-hook: served (routes.ts) but not in CALL_LIMITS",
    ]);
    const { "/mcp": _mcp, ...withoutMcp } = CALL_LIMITS;
    expect(routeDrift(withoutMcp, served)).toEqual(["/mcp: served (routes.ts) but not in CALL_LIMITS"]);
    expect(
      routeDrift(
        CALL_LIMITS,
        served.filter((path) => path !== "/api/webhooks/resend"),
      ),
    ).toEqual(["/api/webhooks/resend: in CALL_LIMITS but no route serves it"]);
  });
});
