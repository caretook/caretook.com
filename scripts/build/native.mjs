#!/usr/bin/env node
// Build a native app: the native SPA (`BUILD_TARGET=native`)
// built against one server, then copied into the Capacitor project (`cap sync`).
//
//   node scripts/build/native.mjs <ios|android> [--server dev|staging|production] [--port <n>]
//   (pnpm native:ios, pnpm native:android)
//
// The server sets where the app finds the API (`VITE_API_ORIGIN`) and which
// environment it is (`APP_ENV`, read by feature flags at build):
// - dev (the default): a dev server on this Mac (the iOS simulator reaches it
//   at localhost, the Android emulator at 10.0.2.2), on `WEB_PORT` (a loop's
//   apps/web/.env) or --port; `APP_ENV` unset, which a native build's flags
//   read as production (lib/app-shell/flags.ts). Its PowerSync is the stack's
//   (`VITE_POWERSYNC_URL`, its host made the simulator's).
// - staging: https://staging.caretook.com, `APP_ENV=staging` (test tracks).
// - production: https://caretook.com, `APP_ENV=production`, so unfinished
//   features stay hidden (store builds, B-564).
// Staging and production take `VITE_POWERSYNC_URL` from the environment (that
// instance's URL, which the repo doesn't hold). Steps: ops/native-apps.md.

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const PLATFORMS = ["ios", "android"];
export const SERVERS = ["dev", "staging", "production"];

/** The deployed servers' origins. */
export const SERVER_ORIGINS = {
  staging: "https://staging.caretook.com",
  production: "https://caretook.com",
};

/** The dev server's host as each platform's simulator sees this Mac. */
const DEV_HOSTS = { ios: "localhost", android: "10.0.2.2" };

/** The dev server's port unless `--port` says otherwise. */
export const DEV_PORT = 5173;

/** The local stack's PowerSync unless the env names another (docker-compose.yml). */
const DEV_POWERSYNC_URL = "http://localhost:8080";

/** `url` with a loopback host made `host`, as a simulator sees this Mac. */
const seenFrom = (url, host) => {
  const parsed = new URL(url);
  if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") parsed.hostname = host;
  return parsed.origin;
};

/**
 * Read the command line: the platform, `--server` (dev by default) and `--port`.
 * Throws a usage message on anything else.
 */
export function parseArgs(argv) {
  const [platform, ...rest] = argv;
  if (!PLATFORMS.includes(platform)) throw new Error(`usage: native.mjs <${PLATFORMS.join("|")}> [--server …]`);
  const options = { platform, server: "dev" };
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i];
    const value = rest[++i];
    if (flag === "--server" && SERVERS.includes(value)) options.server = value;
    else if (flag === "--port" && /^\d+$/.test(value ?? "")) options.port = Number(value);
    else throw new Error(`unknown or incomplete option: ${flag}${value ? ` ${value}` : ""}`);
  }
  return options;
}

/**
 * The build's environment for `server` on `platform`, over `env` (the
 * caller's). Throws when staging or production has no `VITE_POWERSYNC_URL`.
 */
export function nativeEnv({ platform, server, port }, env = process.env) {
  // NATIVE_SERVER: for capacitor.config.ts (`cap sync` reads it), which lets only a dev build call plain http.
  const build = { ...env, BUILD_TARGET: "native", NATIVE_SERVER: server };
  if (server === "dev") {
    const host = DEV_HOSTS[platform];
    delete build.APP_ENV;
    return {
      ...build,
      VITE_API_ORIGIN: `http://${host}:${port ?? (Number(env.WEB_PORT) || DEV_PORT)}`,
      VITE_POWERSYNC_URL: seenFrom(env.VITE_POWERSYNC_URL?.trim() || DEV_POWERSYNC_URL, host),
    };
  }
  const powersync = env.VITE_POWERSYNC_URL?.trim();
  if (!powersync?.startsWith("https://"))
    throw new Error(`--server ${server} needs VITE_POWERSYNC_URL: that instance's https URL (ops/native-apps.md)`);
  return { ...build, VITE_API_ORIGIN: SERVER_ORIGINS[server], VITE_POWERSYNC_URL: powersync, APP_ENV: server };
}

const run = (command, args, options) => {
  const result = spawnSync(command, args, { stdio: "inherit", ...options });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let options;
  let env;
  try {
    options = parseArgs(process.argv.slice(2));
    // A dev build reads the worktree's ports as the dev server does; real env vars win.
    if (options.server === "dev") {
      try {
        process.loadEnvFile(new URL("../../apps/web/.env", import.meta.url));
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
      }
    }
    env = nativeEnv(options);
  } catch (error) {
    console.error(error.message);
    process.exit(64);
  }
  console.log(`native ${options.platform}: API ${env.VITE_API_ORIGIN}, APP_ENV ${env.APP_ENV ?? "(unset)"}`);
  const web = fileURLToPath(new URL("../../apps/web/", import.meta.url));
  run("pnpm", ["exec", "react-router", "build"], { cwd: web, env });
  run("pnpm", ["exec", "cap", "sync", options.platform], { cwd: web, env });
}
