#!/usr/bin/env node
// Makes the TestFlight or App Store file (.ipa) from GitHub's unsigned archive
// (.github/workflows/testflight-archive.yml): lays in the web part built here, signs, exports to a file and checks
// what came out. IT SENDS NOTHING TO APPLE: the upload is a person's own step afterwards (ops/native-apps.md,
// "A TestFlight or App Store file with the device reader").
//
//   VITE_POWERSYNC_URL=<that server's> node scripts/build/testflight.mjs <artifact folder> \
//     --server staging|production (--profile <name or UUID> | --debugging)
//
// <artifact folder> holds `archive.zip`, `archive-commit.txt` and `archive-server.txt` (`gh run download`). --server is
// named each time, and is the archive's: staging for testers, production for the store. --profile names the App Store
// profile installed on this Mac (by its UUID where two share a name), and needs the team's Apple Distribution
// certificate. --debugging signs with the development certificate instead, to try every step before there is one; its
// file is never for TestFlight.
//
// It never passes -allowProvisioningUpdates, which may make certificates and profiles in the Apple account. It never
// prints the sync address, nor who signs: xcodebuild's own words go to a log in the build folder.

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs as readOptions } from "node:util";
import { APP_BUNDLE_ID } from "../../packages/data/src/constants/push.ts";
import { leftOutWords, stillThere } from "./leftOut.mjs";
import { buildWebPart, holdingBuild, IMAGE_MODEL_XCODE, nativeEnv, onlyBuild, SERVER_ORIGINS } from "./native.mjs";

/** The sync address GitHub's archive holds, as the real one isn't public. */
export const PLACEHOLDER = "placeholder.invalid";
const TEAM = /<key>teamID<\/key>\s*<string>([^<]+)</;

export function parseArgs(argv) {
  const usage =
    "usage: testflight.mjs <artifact folder> --server staging|production (--profile <name or UUID> | --debugging)";
  const options = { server: { type: "string" }, profile: { type: "string" }, debugging: { type: "boolean" } };
  let given;
  try {
    given = readOptions({ args: argv, options, allowPositionals: true });
  } catch (error) {
    throw new Error(`${error.message}\n${usage}`);
  }
  const [folder, ...rest] = given.positionals;
  const { server, profile, debugging = false } = given.values;
  if (!folder || rest.length || !Object.hasOwn(SERVER_ORIGINS, server ?? "") || debugging === Boolean(profile))
    throw new Error(usage);
  return debugging ? { folder, server, method: "debugging" } : { folder, server, method: "app-store-connect", profile };
}

/** What GitHub makes the archive with: its workflow and the setup it uses. */
const ARCHIVED_BY = /^\.github\/(workflows\/testflight-archive\.yml$|actions\/)/;
const NOT_THE_APP = /^(docs|ops|\.github)\/|\.md$|\.test\.\w+$|^scripts\/build\/(testflight|tryShell|startFirst)\.mjs$/;
/** Of the files changed since the archive's commit, those that could change the app: not docs, tests or this script. */
export const appFiles = (changed) =>
  changed.filter((file) => file && (ARCHIVED_BY.test(file) || !NOT_THE_APP.test(file)));

/** The export's options, always to a file here. An App Store one is signed by hand-made parts, so Xcode makes none. */
export function exportOptions({ method, profile, team }) {
  const text = (key, value) => `<key>${key}</key><string>${value.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</string>`;
  const signing = profile
    ? text("signingStyle", "manual") +
      text("signingCertificate", "Apple Distribution") +
      `<key>provisioningProfiles</key><dict>${text(APP_BUNDLE_ID, profile)}</dict>`
    : text("signingStyle", "automatic");
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>' +
    text("method", method) +
    text("destination", "export") +
    text("teamID", team) +
    signing +
    "<key>manageAppVersionAndBuildNumber</key><false/></dict></plist>\n"
  );
}

/** The export's command: no leave to change the Apple account (`-allowProvisioningUpdates`), whatever the signing. */
export const exportStep = ({ archive, to, options }) => [
  "xcodebuild",
  ["-exportArchive", "-archivePath", archive, "-exportPath", to, "-exportOptionsPlist", options],
];

/** What is wrong with the finished app, from the `facts` read out of it: an empty list when nothing is. */
export function faults({ method, info, entitlements, wanted, links, symbols, placeholders, holdsSync, holdsServer, otherServer, leftIn, pushHosts, verified }) {
  const store = method === "app-store-connect";
  const key = "com.apple.developer.associated-domains";
  const sorted = (list) => JSON.stringify([...(list ?? [])].sort());
  const all = [
    [info.CFBundleIdentifier === APP_BUNDLE_ID, `its id is ${info.CFBundleIdentifier}`],
    [Number(info.DTXcode) >= IMAGE_MODEL_XCODE * 100, `it was built by Xcode ${info.DTXcode}, which can't make the device reader`],
    [/LC_LOAD_WEAK_DYLIB\s+cmdsize \d+\s+name \S*\/FoundationModels\.framework\//.test(links),
      "the phone's own model isn't linked, or older iPhones would need it to open the app"],
    [/FoundationModels10Attachment/.test(symbols), "the device reader isn't in it"],
    [verified, "its signature doesn't verify"],
    [sorted(entitlements[key]) === sorted(wanted[key]), "its web links (associated domains) aren't the app's"],
    [entitlements["com.apple.developer.declared-age-range"] === true, "it has no right to ask for an age group (Declared Age Range)"],
    [entitlements["aps-environment"] === (store ? "production" : "development"), `its push right is ${entitlements["aps-environment"]}`],
    [entitlements["get-task-allow"] === true ? !store : store, "it is signed for the wrong use"],
    [!store || entitlements["beta-reports-active"] === true, "its profile isn't an App Store one"],
    [placeholders.length === 0, `a placeholder is left in ${placeholders.join(", ")}`],
    [holdsSync, "it doesn't hold the sync address"],
    [holdsServer, "it doesn't hold the server's address"],
    [otherServer.length === 0, `it holds the other server's address in ${otherServer.join(", ")}`],
    [leftIn.length === 0, `it holds what the store apps leave out (leftOut.mjs): ${leftIn.join(", ")}`],
    [pushHosts.production && !pushHosts.sandbox, "its web part doesn't send push tokens to Apple's production host"],
  ];
  return all.filter(([ok]) => !ok).map(([, why]) => why);
}

/** Which of Apple's push hosts the built script that gives a phone's token names (lib/native/push.ts, folded by the build). */
export const pushHostsOf = (scripts) => {
  const giving = scripts.filter((code) => /kind:\s*["'`]apns["'`],\s*token:\s*[\w$]+\.toLowerCase\(\)/.test(code));
  const names = (host) => giving.some((code) => new RegExp(`["'\`]${host}["'\`]`).test(code));
  return { production: names("production"), sandbox: names("sandbox") };
};

/** What a command prints; its own reason in the error when it fails. */
const read = (command, args) => {
  const { status, stdout, stderr, error } = spawnSync(command, args, { encoding: "utf8", maxBuffer: 1 << 28 });
  if (status !== 0) throw new Error(`${command} ${args[0]} failed: ${error?.message ?? stderr.trim().slice(-300)}`);
  return stdout;
};
const plist = (path) => JSON.parse(read("plutil", ["-convert", "json", "-o", "-", path]));
/** Every file under `dir`. */
export const files = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
/** The files under `dir` that hold `text`, named from it. */
export const holding = (dir, text) => files(dir).filter((path) => readFileSync(path).includes(text)).map((path) => path.slice(dir.length + 1));

/**
 * Which servers the web part in `dir` names: its own by its address, the other by its host, read whole. Production's
 * host is the end of staging's and stands in links of either build, so only staging's tells the two apart.
 */
export const serversIn = (dir, server) => ({
  holdsServer: holding(dir, SERVER_ORIGINS[server]).length > 0,
  otherServer: server === "production" ? holding(dir, new URL(SERVER_ORIGINS.staging).host) : [],
});

/** Whether a server's own page may reach `address`, by the `connect-src` of its headers: another server's sync address isn't there. */
export const isServersSync = (headers, address) => {
  const allowed = /^content-security-policy:.*?\bconnect-src ([^;\r\n]*)/im.exec(headers)?.[1].split(/\s+/) ?? [];
  return allowed.includes(new URL(address).origin);
};

/** Read `app` (a signed App.app) for `faults`; `work` takes the files read on the way. */
function factsOf({ app, work, method, wanted, address, server }) {
  const rights = join(work, "entitlements.plist");
  writeFileSync(rights, read("codesign", ["-d", "--entitlements", "-", "--xml", app]));
  return {
    method,
    wanted,
    info: plist(join(app, "Info.plist")),
    entitlements: plist(rights),
    links: read("otool", ["-l", join(app, "App")]),
    symbols: read("nm", ["-u", join(app, "App")]),
    verified: spawnSync("codesign", ["--verify", "--deep", "--strict", app]).status === 0,
    placeholders: holding(app, PLACEHOLDER),
    holdsSync: holding(join(app, "public"), new URL(address).host).length > 0,
    ...serversIn(join(app, "public"), server),
    leftIn: server === "production" ? stillThere(join(app, "public"), leftOutWords("ios")) : [],
    pushHosts: pushHostsOf(files(join(app, "public")).filter((path) => path.endsWith(".js")).map((path) => readFileSync(path, "utf8"))),
  };
}

function main() {
  const { folder, server, method, profile } = parseArgs(process.argv.slice(2));
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const web = join(root, "apps/web");
  const from = resolve(folder);
  const git = (...args) => read("git", ["-C", root, ...args]).trim();

  const env = nativeEnv({ platform: "ios", server, release: true });
  const address = env.VITE_POWERSYNC_URL;
  if (address.includes(PLACEHOLDER)) throw new Error("VITE_POWERSYNC_URL is the placeholder");
  if (!isServersSync(read("curl", ["-sSI", "--max-time", "30", `${SERVER_ORIGINS[server]}/app`]), address))
    throw new Error(`VITE_POWERSYNC_URL isn't ${server}'s: its own is in that server's Content-Security-Policy header (connect-src)`);

  const identity = profile ? "Apple Distribution" : "Apple Development";
  if (!read("security", ["find-identity", "-v", "-p", "codesigning"]).includes(`"${identity}: `))
    throw new Error(`this Mac has no ${identity} certificate (ops/native-apps.md says how the user makes it)`);

  const commit = readFileSync(join(from, "archive-commit.txt"), "utf8").trim();
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error("archive-commit.txt names no commit");
  const archived = readFileSync(join(from, "archive-server.txt"), "utf8").trim();
  if (archived !== server) throw new Error(`the archive is for ${archived}, not ${server}`);
  if (git("status", "--porcelain")) throw new Error("this checkout has changes: the web part would not be the archive's commit");
  const changed = appFiles(git("diff", "--name-only", commit, "HEAD").split("\n"));
  if (changed.length) throw new Error(`the archive is ${commit.slice(0, 9)}, and the app differs here: ${changed.slice(0, 5).join(", ")}`);

  onlyBuild(`${web}/`);
  const out = join(web, "build/testflight");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const log = join(out, "xcodebuild.log");
  const run = (what, command, args, options = {}) => {
    const result = spawnSync(command, args, { encoding: "utf8", maxBuffer: 1 << 28, stdio: holdingBuild("pipe"), ...options });
    writeFileSync(log, `== ${what}\n${result.stdout ?? ""}${result.stderr ?? ""}\n`, { flag: "a" });
    if (result.status !== 0) throw new Error(`${what} failed: read ${log} (it may name who signs: don't share it)`);
  };

  run("unpacking the archive", "ditto", ["-x", "-k", join(from, "archive.zip"), out]);
  const archive = join(out, readdirSync(out).find((name) => name.endsWith(".xcarchive")) ?? "no.xcarchive");
  const app = join(archive, "Products/Applications/App.app");
  if (!existsSync(join(app, "public"))) throw new Error("the archive holds no App.app with a web part");
  const outside = holding(app, PLACEHOLDER).filter((path) => !path.startsWith("public/"));
  if (outside.length) throw new Error(`the placeholder is outside the web part: ${outside.join(", ")}`);

  console.log("testflight: building the web part");
  const client = buildWebPart({ web: `${web}/`, env, run: (...step) => run("the web build", ...step) });
  // Capacitor's own files, which `cap sync` adds and the web build doesn't make, stay as the archive has them.
  for (const name of readdirSync(join(app, "public")))
    if (!/^cordova(_plugins)?\.js$/.test(name)) rmSync(join(app, "public", name), { recursive: true });
  cpSync(client, join(app, "public"), { recursive: true });

  // The export keeps the rights it finds in the archive's signature, so an unsigned app would lose push and links.
  console.log("testflight: signing");
  const rights = join(web, "ios/App/App/App.entitlements");
  const frameworks = join(app, "Frameworks");
  for (const name of existsSync(frameworks) ? readdirSync(frameworks) : [])
    run(`signing ${name}`, "codesign", ["-f", "-s", identity, join(frameworks, name)]);
  run("signing the app", "codesign", ["-f", "-s", identity, "--entitlements", rights, "--generate-entitlement-der", app]);

  console.log("testflight: exporting to a file");
  const team = TEAM.exec(readFileSync(join(web, "ios/ExportOptions.plist"), "utf8"))[1];
  const options = join(out, "ExportOptions.plist");
  writeFileSync(options, exportOptions({ method, profile, team }));
  const exported = join(out, method);
  run("the export", ...exportStep({ archive, to: exported, options }));

  const ipa = join(exported, readdirSync(exported).find((name) => name.endsWith(".ipa")) ?? "no.ipa");
  const opened = join(out, "opened");
  run("opening the file", "ditto", ["-x", "-k", ipa, opened]);
  const facts = factsOf({ app: join(opened, "Payload/App.app"), work: out, method, wanted: plist(rights), address, server });
  const wrong = faults(facts);
  if (wrong.length) throw new Error(`the file is made but wrong:\n- ${wrong.join("\n- ")}`);
  console.log(`testflight: version ${facts.info.CFBundleShortVersionString} (${facts.info.CFBundleVersion}), ${server}, commit ${commit.slice(0, 9)}, the device reader in it, push to production`);
  console.log(`testflight: ${method === "debugging" ? "a trial, NOT for TestFlight" : "ready to upload by hand"}; nothing was sent to Apple: ${ipa}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`testflight: ${error.message}`);
    process.exit(1);
  }
}
