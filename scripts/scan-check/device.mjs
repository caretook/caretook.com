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

/** The real runner: quiet, since devicectl's own lines can name files. */
export const runQuiet = (command, args) => {
  const { status } = spawnSync(command, args, { stdio: "ignore" });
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

/**
 * The one iPhone in reach: the one on a cable, else the one this Mac reaches over the network (a phone paired
 * once stays in reach when unplugged). None, or several of a kind, is an error that names them.
 */
export function connectedPhone(run) {
  const result = ask(run, ["list", "devices"]);
  if (!result) throw new Error("xcrun devicectl failed: is Xcode installed?");
  const inReach = (result.devices ?? []).filter(
    ({ hardwareProperties: hardware, connectionProperties: connection }) =>
      hardware?.platform === "iOS" && ["connected", "disconnected"].includes(connection?.tunnelState),
  );
  const wired = inReach.filter(({ connectionProperties }) => connectionProperties.transportType === "wired");
  const phones = (wired.length ? wired : inReach).map((device) => ({
    id: device.identifier,
    name: device.deviceProperties?.name ?? device.identifier,
  }));
  if (phones.length === 1) return phones[0];
  if (!phones.length) throw new Error("no iPhone in reach: plug it in, unlock it and trust this Mac");
  throw new Error(
    `more than one iPhone in reach (${phones.map(({ name }) => name).join(", ")}): plug in the one meant, alone`,
  );
}

/** Puts a built app on the phone. */
export function installCheck(run, phone, app) {
  const { status } = run("xcrun", ["devicectl", "device", "install", "app", "--device", phone.id, app]);
  if (status !== 0) throw new Error("the app didn't install: unlock the phone and try again");
}

/** The files in a folder of the check app's container, by name; null when the app or the folder isn't there. */
export function filesOnPhone(run, phone, folder) {
  const result = ask(run, [
    "device",
    "info",
    "files",
    ...container(phone),
    "--subdirectory",
    folder,
    "--no-recurse",
  ]);
  if (!result) return null;
  return (result.files ?? []).filter(({ resources }) => !resources?.isDirectory).map(({ name }) => name);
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
