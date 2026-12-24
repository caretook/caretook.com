import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { RECORDINGS_ENV, recordingsDir } from "./recordingsDir.mjs";
import { main } from "./replayLocal.mjs";

const root = realpathSync(mkdtempSync(join(tmpdir(), "replay-local-")));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const env = { [RECORDINGS_ENV]: join(root, "raw"), PATH: "/usr/bin" };

/** What the command would run, and with which settings of its own. */
const ran = (argv, status = 0) => {
  let call;
  const code = main(argv, {
    env,
    run: (command, args, options) => ((call = { command, args, env: options.env }), { status }),
  });
  const own = Object.fromEntries(Object.entries(call.env).filter(([name]) => name.startsWith("SCAN_")));
  return { ...call, own, code };
};

describe("scan:replay", () => {
  it("runs the one local test with the recordings folder, and answers its exit code", () => {
    const { args, own, code } = ran([], 1);
    expect(args.filter((arg) => arg.endsWith(".test.ts"))).toEqual([
      "apps/web/app/routes/dev/scan-check/replayLocal.test.ts",
    ]);
    expect(own).toEqual({ SCAN_RECORDINGS_DIR: recordingsDir(env) });
    expect(code).toBe(1);
  });

  it("hands on what it was asked", () => {
    expect(ran(["--show", "--strict", "--save", "fill-first", "--against", "careful"]).own).toMatchObject({
      SCAN_REPLAY_SHOW: "1",
      SCAN_REPLAY_STRICT: "1",
      SCAN_REPLAY_SAVE: "fill-first",
      SCAN_REPLAY_AGAINST: "careful",
    });
  });

  it("refuses a run's name that is a path, and anything it doesn't know", () => {
    for (const argv of [["--save", "../out"], ["--save"], ["--loud"]])
      expect(() => ran(argv)).toThrow(/usage/);
  });
});
