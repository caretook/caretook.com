// The client address the preload gives a built server, run as apps/web's own `start` names it.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { get } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const WEB = fileURLToPath(new URL("../../apps/web", import.meta.url));
const { start } = JSON.parse(readFileSync(join(WEB, "package.json"), "utf8")).scripts;
const [, preload = "", server = ""] = /^node --import (\S+) (\S+) /.exec(start) ?? [];
// It ends with its input, which closes when this worker does, killed or not.
const ECHO = `process.stdin.on("close", () => process.exit()).resume();
require("node:http").createServer((q, s) => s.end(q.headers["x-forwarded-for"]))
  .listen(0, "127.0.0.1", function () { console.log(this.address().port); })`;

describe("the client address a built server is given", () => {
  /** @type {import("node:child_process").ChildProcessWithoutNullStreams} */
  let child;
  let port = 0;
  beforeAll(async () => {
    const env = { ...process.env };
    delete env.CLIENT_IP_HEADER;
    child = spawn("node", ["--import", preload, "-e", ECHO], { cwd: WEB, env });
    let said = "";
    child.stderr.on("data", (text) => (said += text));
    const ended = once(child, "close").then(([code]) => {
      throw new Error(`the server ended as it started (${code}): ${said}`);
    });
    const [line] = await Promise.race([once(child.stdout, "data"), ended]);
    port = Number(line);
  });
  afterAll(() => child.kill());

  const seen = async (/** @type {Record<string, string>} */ headers) => {
    const [response] = await once(get({ host: "127.0.0.1", port, headers }), "response");
    let body = "";
    for await (const chunk of response) body += chunk;
    return body;
  };

  it("is the caller's own, or the one a check's device names in its cookie, never over a header", async () => {
    expect(await seen({})).toBe("127.0.0.1");
    expect(await seen({ cookie: "a=1; check-client-ip=203.0.113.7; b=2" })).toBe("203.0.113.7");
    expect(await seen({ cookie: "check-client-ip=203.0.113.7", "x-forwarded-for": "203.0.113.9" })).toBe(
      "203.0.113.9",
    );
  });

  it("comes with apps/web's start, whose server is there", () => {
    expect(existsSync(join(WEB, server)), start).toBe(true);
  });
});
