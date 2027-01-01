import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { parseYaml } from "../../packages/data/src/db/roles/syncConfig.ts";
import { appFiles, exportOptions, exportStep, faults, parseArgs, PLACEHOLDER, pushHostsOf, serversIn } from "./testflight.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const domains = ["applinks:caretook.com", "webcredentials:caretook.com"];
const good = {
  method: "app-store-connect",
  info: { CFBundleIdentifier: "com.caretook.app", DTXcode: "2720" },
  entitlements: {
    "aps-environment": "production",
    "beta-reports-active": true,
    "get-task-allow": false,
    "com.apple.developer.associated-domains": domains,
    "com.apple.developer.declared-age-range": true,
  },
  wanted: { "com.apple.developer.associated-domains": domains },
  links: "cmd LC_LOAD_WEAK_DYLIB\n  cmdsize 96\n  name /System/Library/Frameworks/FoundationModels.framework/FoundationModels (offset 24)",
  symbols: "_$s16FoundationModels10AttachmentVMa",
  verified: true,
  placeholders: [],
  holdsSync: true,
  holdsServer: true,
  otherServer: [],
  leftIn: [],
  pushHosts: { production: true, sandbox: false },
};

describe("the TestFlight file", () => {
  it("is archived by GitHub on the free runner, with no secret and no real address, never for a pull request", () => {
    const text = read(".github/workflows/testflight-archive.yml");
    const doc = parseYaml(text);
    // The branch names the server, and none is taken for granted.
    expect(doc.on).toEqual({ push: { branches: ["testflight/staging/**", "testflight/production/**"] } });
    expect(doc.jobs.archive.env.SERVER).toBe(
      "${{ startsWith(github.ref_name, 'testflight/production/') && 'production' || 'staging' }}",
    );
    expect(Object.values(doc.jobs).map((job) => job["runs-on"])).toEqual(["xcode-27"]);
    expect(doc.permissions).toEqual({ contents: "read" });
    expect(text).not.toMatch(/secrets\./);
    expect(text.match(/VITE_POWERSYNC_URL: (.+)/g)).toEqual([`VITE_POWERSYNC_URL: https://${PLACEHOLDER}`]);
    expect(text).toMatch(/native\.mjs ios --release --unsigned-archive --server "\$SERVER"/);
  });

  it("is never sent anywhere, and never lets Xcode change the Apple account", () => {
    const [command, args] = exportStep({ archive: "a.xcarchive", to: "out", options: "o.plist" });
    expect([command, args[0]]).toEqual(["xcodebuild", "-exportArchive"]);
    expect(args).not.toContain("-allowProvisioningUpdates");
    for (const options of [{ method: "debugging" }, { method: "app-store-connect", profile: "Made up & co" }])
      expect(exportOptions({ ...options, team: "FICTIONAL0" })).toContain(
        "<key>destination</key><string>export</string>",
      );
    expect(exportOptions({ method: "app-store-connect", profile: "Made up & co", team: "FICTIONAL0" })).toContain(
      "<key>com.caretook.app</key><string>Made up &amp; co</string>",
    );
  });

  it("asks which server, and which signing: a profile by name or UUID, or the trial", () => {
    const staging = ["--server", "staging"];
    const trial = { folder: "in", server: "staging", method: "debugging" };
    expect(parseArgs(["in", ...staging, "--debugging"])).toEqual(trial);
    expect(parseArgs(["in", "--profile", "P", "--server", "production"])).toEqual({
      folder: "in",
      server: "production",
      method: "app-store-connect",
      profile: "P",
    });
    for (const argv of [
      [],
      ["in", ...staging],
      [...staging, "--debugging"],
      ["in", ...staging, "--profile"],
      ["in", ...staging, "--debugging", "x"],
      ["in", ...staging, "--debugging", "--profile", "P"],
      ["in", "--debugging"],
      ["in", "--server", "dev", "--debugging"],
    ])
      expect(() => parseArgs(argv)).toThrow("usage");
  });

  it("takes an archive whose app is this checkout's, whatever docs or tests moved since", () => {
    expect(appFiles(["docs/a.md", "ops/b.md", "scripts/build/testflight.mjs", "packages/x/y.test.ts", ""])).toEqual([]);
    const matter = [
      "apps/web/app/root.tsx",
      "pnpm-lock.yaml",
      ".github/workflows/testflight-archive.yml",
      ".github/actions/setup/action.yml",
    ];
    expect(appFiles([".github/workflows/ci.yml", ...matter])).toEqual(matter);
  });

  it("passes a right file, and names each thing that would make a bad upload", () => {
    expect(faults(good)).toEqual([]);
    const trial = { ...good.entitlements, "aps-environment": "development", "get-task-allow": true };
    delete trial["beta-reports-active"];
    expect(faults({ ...good, method: "debugging", entitlements: trial })).toEqual([]);
    // A trial's signature on a store file: push, use and profile are all wrong.
    expect(faults({ ...good, entitlements: trial })).toHaveLength(3);
    for (const [change, why] of [
      [{ info: { ...good.info, DTXcode: "2630" } }, /Xcode 2630/],
      [{ symbols: "" }, /reader isn't in it/],
      [{ links: good.links.replace("_WEAK", "") }, /older iPhones/],
      [{ entitlements: { ...good.entitlements, "com.apple.developer.associated-domains": undefined } }, /web links/],
      [{ entitlements: { ...good.entitlements, "com.apple.developer.declared-age-range": undefined } }, /age group/],
      [{ placeholders: ["public/a.js"] }, /public\/a\.js/],
      [{ holdsSync: false }, /sync address/],
      [{ holdsServer: false }, /the server's address/],
      [{ otherServer: ["assets/b.js"] }, /other server's address in assets\/b\.js/],
      [{ leftIn: ["assets/c.js: listAsk"] }, /leave out.*assets\/c\.js: listAsk/],
      [{ pushHosts: { production: false, sandbox: true } }, /push tokens/],
    ])
      expect(faults({ ...good, ...change })).toEqual([expect.stringMatching(why)]);
  });

  it("tells production's web part from staging's, whose address ends in the same words", () => {
    const dir = mkdtempSync(join(tmpdir(), "testflight-"));
    writeFileSync(join(dir, "a.js"), 'api="https://staging.caretook.com"');
    expect(serversIn(dir, "staging")).toEqual({ holdsServer: true, otherServer: [] });
    expect(serversIn(dir, "production")).toEqual({ holdsServer: false, otherServer: ["a.js"] });
    writeFileSync(join(dir, "a.js"), 'api="https://caretook.com"');
    expect(serversIn(dir, "staging")).toEqual({ holdsServer: false, otherServer: [] });
    expect(serversIn(dir, "production")).toEqual({ holdsServer: true, otherServer: [] });
  });

  it("reads the push host out of built scripts", () => {
    const giving = (host) => `v=()=>\`${host}\`,d=e=>({kind:\`apns\`,token:e.toLowerCase(),environment:v()})`;
    expect(pushHostsOf([giving("production"), "x=`sandbox`"])).toEqual({ production: true, sandbox: false });
    expect(pushHostsOf([giving("sandbox"), "x=`production`"])).toEqual({ production: false, sandbox: true });
  });
});
