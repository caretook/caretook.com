// The iPhone in reach, for the label check (ops/native-apps.md): find it, install the check app, and copy files
// from and to the app's own container. All through `xcrun devicectl`, which gives its answers only in the file
// `--json-output` names, and can copy a file but not delete one.
//
// `run(command, args)` is the caller's command runner: it answers `{ status }` and never throws.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LABEL_CHECK_ID } from "../build/native.mjs";

/** As long as one command to the phone may take: a phone that stopped answering once held one for 45 minutes. */
export const PHONE_WAIT_MS = 180_000;

/**
 * The real runner: quiet, since devicectl's own lines can name files. A command that outlasts the wait is
 * stopped and counts as failed, so no caller hangs on a phone that doesn't answer.
 */
export const runQuiet = (command, args) => {
  const { status } = spawnSync(command, args, {
    stdio: "ignore",
    timeout: PHONE_WAIT_MS,
    killSignal: "SIGKILL",
  });
  return { status: status ?? 1 };
};

/** One devicectl command's answer, from its JSON file; null when it failed. */
function ask(run, args) {
  const folder = mkdtempSync(join(tmpdir(), "devicectl-"));
  const file = join(folder, "answer.json");
  try {
    const { status } = run("xcrun", ["devicectl", ...args, "--json-output", file]);
    if (status !== 0) return null;
    return JSON.parse(readFileSync(file, "utf8")).result ?? null;
  } catch {
    return null;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const container = (phone) => [
  "--device",
  phone.id,
  "--domain-type",
  "appDataContainer",
  "--domain-identifier",
  LABEL_CHECK_ID,
];

/** A command's arguments without its `--phone <name>`, and that name (an iPhone's, or its id): null when not given. */
export function phoneArg(argv) {
  const at = argv.indexOf("--phone");
  if (at < 0) return { wanted: null, args: argv };
  const wanted = argv[at + 1];
  if (!wanted || wanted.startsWith("--")) throw new Error("--phone needs the iPhone's name");
  return { wanted, args: argv.toSpliced(at, 2) };
}

/** A phone's name as typed: iOS writes "Lee’s iPhone" with a curly mark. */
const asTyped = (name) => name.replaceAll("’", "'").trim().toLowerCase();

/**
 * The one iPhone in reach: the one `wanted` names (`phoneArg`), else the one on a cable, else the one this Mac
 * reaches over the network (a phone paired once stays in reach when unplugged). None, or several of a kind, is an
 * error that names them.
 */
export function connectedPhone(run, wanted = null) {
  const result = ask(run, ["list", "devices"]);
  if (!result) throw new Error("xcrun devicectl failed: is Xcode installed?");
  const inReach = (result.devices ?? []).filter(
    ({ hardwareProperties: hardware, connectionProperties: connection }) =>
      hardware?.platform === "iOS" && ["connected", "disconnected"].includes(connection?.tunnelState),
  );
  const named = (devices) =>
    devices.map((device) => ({
      id: device.identifier,
      name: device.deviceProperties?.name ?? device.identifier,
    }));
  if (wanted) {
    const all = named(inReach);
    const meant = all.filter(({ id, name }) => id === wanted || asTyped(name) === asTyped(wanted));
    if (meant.length === 1) return meant[0];
    const there = all.map(({ id, name }) => `${name} (${id})`).join(", ") || "none";
    throw new Error(
      `${meant.length ? "more than one iPhone" : "no iPhone"} called ${wanted} in reach (in reach: ${there})`,
    );
  }
  const wired = inReach.filter(({ connectionProperties }) => connectionProperties.transportType === "wired");
  const phones = named(wired.length ? wired : inReach);
  if (phones.length === 1) return phones[0];
  if (!phones.length) throw new Error("no iPhone in reach: plug it in, unlock it and trust this Mac");
  throw new Error(
    `more than one iPhone in reach (${phones.map(({ name }) => name).join(", ")}): name the one meant (--phone "<name>"), or plug it in alone`,
  );
}

/** Puts a built app on the phone. */
export function installCheck(run, phone, app) {
  const { status } = run("xcrun", ["devicectl", "device", "install", "app", "--device", phone.id, app]);
  if (status !== 0) throw new Error("the app didn't install: unlock the phone and try again");
}

const NO_ANSWER = "the phone didn't answer: unlock it, keep it near or on its cable, and try again";

/** Whether the check app is on the phone. Throws when the phone doesn't say. */
export function checkOnPhone(run, phone) {
  const result = ask(run, ["device", "info", "apps", "--device", phone.id, "--bundle-id", LABEL_CHECK_ID]);
  if (!result) throw new Error(NO_ANSWER);
  return (result.apps ?? []).some(({ bundleIdentifier }) => bundleIdentifier === LABEL_CHECK_ID);
}

/** What one folder of the check app's container holds. Throws when the phone doesn't say. */
function listing(run, phone, folder) {
  const result = ask(run, [
    "device",
    "info",
    "files",
    ...container(phone),
    "--subdirectory",
    folder,
    "--no-recurse",
  ]);
  if (!result) throw new Error(NO_ANSWER);
  return result.files ?? [];
}

/**
 * The files in a folder of the check app's container, by name; null when the folder isn't there, which its
 * parent's own listing says. A phone that doesn't answer is an error, never "none": the caller may be about to
 * install over what it couldn't see.
 */
export function filesOnPhone(run, phone, folder) {
  const cut = folder.lastIndexOf("/");
  const [parent, name] = [folder.slice(0, cut), folder.slice(cut + 1)];
  const there = listing(run, phone, parent).some((one) => one.name === name && one.resources?.isDirectory);
  if (!there) return null;
  return listing(run, phone, folder)
    .filter(({ resources }) => !resources?.isDirectory)
    .map((one) => one.name);
}

/**
 * Whose a folder of the check app's container is and whether it is kept out of the phone's backups, as the
 * phone's own file list says: `{owner, excluded}`; null when the folder isn't there. A folder the Mac's copy made
 * is root's (0), and the app can neither guard it nor write in it; one the app made is the app's (501).
 */
export function folderOnPhone(run, phone, folder) {
  const cut = folder.lastIndexOf("/");
  const [parent, name] = [folder.slice(0, cut), folder.slice(cut + 1)];
  const one = listing(run, phone, parent).find((each) => each.name === name && each.resources?.isDirectory);
  if (!one) return null;
  return {
    owner: one.metadata?.ownerUid,
    excluded: "com.apple.metadata:com_apple_backup_excludeItem" in (one.metadata?.extendedAttributes ?? {}),
  };
}

/** Copies one file out of the check app's container. */
export function copyFromPhone(run, phone, source, destination) {
  const args = [
    "devicectl",
    "device",
    "copy",
    "from",
    ...container(phone),
    "--source",
    source,
    "--destination",
    destination,
  ];
  if (run("xcrun", args).status !== 0) throw new Error("a file didn't copy from the phone");
}

/** Copies one file into the check app's container. */
export function copyToPhone(run, phone, file, destination) {
  const args = [
    "devicectl",
    "device",
    "copy",
    "to",
    ...container(phone),
    "--source",
    file,
    "--destination",
    destination,
  ];
  if (run("xcrun", args).status !== 0) throw new Error("a file didn't copy to the phone");
}
