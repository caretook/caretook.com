import { isDemoEnv } from "@caretook/data/deployedEnvs";
import { useSyncExternalStore } from "react";

/**
 * Feature flags: hide unready work so a release to production can go out
 * without it. Client-safe, the same on web and native; no server part.
 *
 * Outside production every flag is on (dev, staging, tests, check builds; a native
 * release build with no `APP_ENV` counts as production), and
 * a tester can switch one off and on for this device (the Flags settings page;
 * `caretook:flags`, a name-to-boolean map). Production and the demo are fixed:
 * each flag's own `production` value, overrides never read. Storage can be
 * missing or throw: every access is wrapped, and the fallback is no overrides,
 * with a `console.warn` naming the key so a tester can see why: once per stored
 * value (screens read storage on every render), again when it changes.
 *
 * To add a flag, put an entry in `FLAGS` with `production: false`, check it
 * with `useFlag` in screens and `isFlagOn` elsewhere, and remove the entry and
 * its checks in the release that turns it on for good. See the guide,
 * docs/domain/feature-flags.md.
 */
export type FlagSpec = { description: string; production: boolean };

export const FLAGS = {
  // store-build:
  usageCounts: {
    description: "Record usage counts (pages opened, Jot's funnel) for the /admin Usage page",
    production: false,
  },
  // store-build end
  // The scan switches (these three and the four screen scans below; a new one's name ends in "Scan" too) are on for the
  // store release. It isn't promoted before the user has answered B-4742 (ops/runbook.md, "The main gate").
  labScan: {
    description: "Scan a lab report into a Lab results entry's values (Scan report on the entry)",
    production: true,
  },
  labelScan: {
    description: "Scan one medicine's label into the Add medication form",
    production: true,
  },
  listScan: {
    description: "Scan, paste or open a whole medication list or care team page, and Jot's Scan button",
    production: true,
  },
  // store-build:
  listAsk: {
    description:
      "One question for a scanned medication list: the lines nothing read, and whether any stops or changes a medication (a try)",
    production: false,
  },
  // store-build end
  // store-build:
  nutritionScan: {
    description: "Scan a Nutrition Facts panel into a food or drink entry",
    production: false,
  },
  // store-build end
  jotMic: {
    description: "Jot's own microphone in the iPhone app",
    production: true,
  },
  // store-build(ios):
  jotMicAndroid: {
    description: "Jot's own microphone in the Android app (off until a try on a phone passes)",
    production: false,
  },
  // store-build end
  // A photo of a device's screen into a vital, on iPhones with Apple's own model: one a kind of device, so a
  // kind that fails its photos can be switched off without the others (lib/scan/displayRead.ts).
  cuffScan: {
    description: "Scan a blood pressure cuff's screen",
    production: true,
  },
  oximeterScan: {
    description: "Scan a pulse oximeter's screen",
    production: true,
  },
  thermometerScan: {
    description: "Scan a thermometer's screen",
    production: true,
  },
  scaleScan: {
    description: "Scan a scale's screen",
    production: true,
  },
  // Every way to add a paper; one that exists always shows.
  paperwork: {
    description: "Add Paperwork (discharge papers, a doctor's orders) from the timeline's add menu",
    production: true,
  },
} satisfies Record<string, FlagSpec>;
export type FlagName = keyof typeof FLAGS;

export const FLAGS_KEY = "caretook:flags";

/**
 * What an unset (or blank) `APP_ENV` counts as: production in a native release build, which goes to the
 * app stores and must never show unready work; outside production in every other build (dev, tests, the
 * web check build; a web deploy always sets it). Read when called, so tests can stub the build.
 */
const unsetAppEnv = () =>
  import.meta.env.BUILD_TARGET === "native" && !import.meta.env.DEV ? "production" : undefined;

/** Do overrides and the Flags page exist in this environment? Not in production or the demo. */
export function flagsTestable(appEnv: string | undefined): boolean {
  const env = appEnv?.trim() || unsetAppEnv();
  return env !== "production" && !isDemoEnv(env);
}

const UNREADABLE = Symbol("unreadable");
let lastWarned: string | typeof UNREADABLE | undefined;

/**
 * The trace every storage fallback leaves: the choice still falls back, but a tester can see why.
 * `stored` is the value it fell back from (`UNREADABLE` when storage threw); the same one warns once.
 */
function warnStorage(stored: string | typeof UNREADABLE, what: string, error: unknown) {
  if (stored === lastWarned) return;
  lastWarned = stored;
  console.warn(`Feature flags (flags.ts): ${what} ${FLAGS_KEY}; using no overrides`, error);
}

/** A stored value → its boolean entries; anything else is none. */
export function parseOverrides(value: unknown): Record<string, boolean> {
  if (typeof value !== "string") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch (error) {
    warnStorage(value, "couldn't parse", error);
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    warnStorage(value, "found no name-to-boolean map in", value);
    return {};
  }
  const overrides: Record<string, boolean> = {};
  for (const [name, on] of Object.entries(parsed)) if (typeof on === "boolean") overrides[name] = on;
  return overrides;
}

export function readOverrides(): Record<string, boolean> {
  try {
    return parseOverrides(localStorage.getItem(FLAGS_KEY));
  } catch (error) {
    warnStorage(UNREADABLE, "couldn't read", error);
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
  } catch (error) {
    // Storage unavailable: the choice is not kept, and the switch shows the stored state.
    console.warn(`Feature flags (flags.ts): couldn't write ${FLAGS_KEY}; the change is not kept`, error);
  }
  notify();
}

/**
 * Sets this device's override for a flag; `undefined` drops it. Nothing in production or the demo.
 * The name is a `FLAGS` name; a caller with its own registry (tests, the Flags switches) names it:
 * `setFlagOverride<typeof registry>(name, on)`.
 */
export function setFlagOverride<R extends Record<string, FlagSpec> = typeof FLAGS>(
  name: keyof R & string,
  on: boolean | undefined,
) {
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

/** Calls `listener` after every override change, on this page and in other tabs; returns the unsubscribe. */
export function subscribeStore(listener: () => void) {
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
