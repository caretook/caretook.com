import { useSyncExternalStore } from "react";

/**
 * Feature flags: hide unready work so a release to production can go out
 * without it. Client-safe, the same on web and native; no server part.
 *
 * Outside production every flag is on (dev, staging, tests, check builds), and
 * a tester can switch one off and on for this device (the Flags settings page;
 * `caretook:flags`, a name-to-boolean map). Production and the demo are fixed:
 * each flag's own `production` value, overrides never read. Storage can be
 * missing or throw: every access is wrapped, and the fallback is no overrides.
 *
 * To add a flag, put an entry in `FLAGS` with `production: false`, check it
 * with `useFlag` in screens and `isFlagOn` elsewhere, and remove the entry and
 * its checks in the release that turns it on for good. See "Feature flags" in
 * docs/domain/app-shell.md.
 */
export type FlagSpec = { description: string; production: boolean };

export const FLAGS = {} satisfies Record<string, FlagSpec>;
export type FlagName = keyof typeof FLAGS;

export const FLAGS_KEY = "caretook:flags";

/** Do overrides and the Flags page exist in this environment? Not in production or the demo. */
export function flagsTestable(appEnv: string | undefined): boolean {
  const env = appEnv?.trim();
  return env !== "production" && env !== "demo";
}

/** A stored value → its boolean entries; anything else is none. */
export function parseOverrides(value: unknown): Record<string, boolean> {
  if (typeof value !== "string") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
  const overrides: Record<string, boolean> = {};
  for (const [name, on] of Object.entries(parsed)) if (typeof on === "boolean") overrides[name] = on;
  return overrides;
}

export function readOverrides(): Record<string, boolean> {
  try {
    return parseOverrides(localStorage.getItem(FLAGS_KEY));
  } catch {
    return {};
  }
}

/** Is this flag on? The resolver: fixed environments use `production`, else the override, else on. */
export function flagOn<R extends Record<string, FlagSpec>>(
  registry: R,
  name: keyof R & string,
  appEnv: string | undefined,
  overrides: Record<string, boolean>,
): boolean {
  const spec = (registry as Record<string, FlagSpec | undefined>)[name];
  if (!spec) return false;
  if (!flagsTestable(appEnv)) return spec.production;
  const override = overrides[name];
  return typeof override === "boolean" ? override : true;
}

/** Is this flag on right now? `APP_ENV` and storage are read when called. */
export function isFlagOn(name: FlagName): boolean {
  return isOn(FLAGS, name);
}

function isOn<R extends Record<string, FlagSpec>>(registry: R, name: keyof R & string): boolean {
  const appEnv: string | undefined = import.meta.env.APP_ENV;
  return flagOn(registry, name, appEnv, flagsTestable(appEnv) ? readOverrides() : {});
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Calls `listener` after every override change on this page; returns the unsubscribe. */
export function subscribeFlags(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function writeOverrides(overrides: Record<string, boolean>) {
  try {
    if (Object.keys(overrides).length === 0) localStorage.removeItem(FLAGS_KEY);
    else localStorage.setItem(FLAGS_KEY, JSON.stringify(overrides));
  } catch {
    // Storage unavailable: the choice is not kept.
  }
  notify();
}

/** Sets this device's override for a flag; `undefined` drops it. Nothing in production or the demo. */
export function setFlagOverride(name: string, on: boolean | undefined) {
  if (!flagsTestable(import.meta.env.APP_ENV)) return;
  const overrides = readOverrides();
  if (on === undefined) delete overrides[name];
  else overrides[name] = on;
  writeOverrides(overrides);
}

/** Drops every override. Nothing in production or the demo. */
export function clearFlagOverrides() {
  if (!flagsTestable(import.meta.env.APP_ENV)) return;
  writeOverrides({});
}

function subscribeStore(listener: () => void) {
  const unsubscribe = subscribeFlags(listener);
  window.addEventListener("storage", listener);
  return () => {
    unsubscribe();
    window.removeEventListener("storage", listener);
  };
}

/** Is the flag on? Live: follows overrides here and in other tabs. The server renders the default. */
export function useFlag<R extends Record<string, FlagSpec> = typeof FLAGS>(
  name: keyof R & string,
  registry: R = FLAGS as unknown as R,
): boolean {
  return useSyncExternalStore(
    subscribeStore,
    () => isOn(registry, name),
    () => flagOn(registry, name, import.meta.env.APP_ENV, {}),
  );
}
