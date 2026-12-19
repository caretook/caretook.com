// The production watch, against a local server standing in for the site and for
// Resend: no real email, no request to production.
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { readSettings, REMIND_MS, RETRY_MS, watch } from "./production-watch.mjs";

const CLI = fileURLToPath(new URL("./production-watch.mjs", import.meta.url));
const HEALTH_SECRET = "fake-health-secret";
const RESEND_API_KEY = "fake-resend-key";
const BODY_TEXT = "words from a response body";
const QUARTER = 15 * 60_000;

/** Each request path's answers: the last one repeats. `drop` closes the connection unanswered. */
let answers;
let requests;
let mails;
const server = createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", () => {
    requests.push({ url: req.url, headers: req.headers });
    const list = answers[req.url];
    const answer = list.length > 1 ? list.shift() : list[0];
    if (answer === "drop") return req.socket.destroy();
    const [status, json = {}] = answer;
    if (req.url === "/resend/emails" && status === 200)
      mails.push({
        ...JSON.parse(body),
        key: req.headers["idempotency-key"],
        auth: req.headers.authorization,
      });
    res.writeHead(status).end(JSON.stringify(json));
  });
});

let origin;
let dir;
let clock;
let waits;
let lines;
let duringWait;

beforeAll(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "production-watch-"));
  answers = {
    "/": [[200]],
    "/api/cron/health": [[200, { ok: true }]],
    "/resend": [[404]],
    "/resend/emails": [[200, { id: "1" }]],
  };
  [requests, mails, waits, lines] = [[], [], [], []];
  clock = Date.parse("2026-01-05T10:00:00Z");
  duringWait = () => {};
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const run = (options = {}) =>
  watch({
    settings: {
      APP_URL: origin,
      HEALTH_SECRET,
      RESEND_API_KEY,
      MAIL_FROM: "Watch <watch@example.com>",
      MAIL_TO: "owner@example.com",
    },
    statePath: join(dir, "state.json"),
    resendUrl: `${origin}/resend`,
    now: () => clock,
    wait: (ms) => {
      waits.push(ms);
      duringWait();
      return Promise.resolve();
    },
    log: (line) => lines.push(line),
    ...options,
  });
const later = (ms, options) => {
  clock += ms;
  return run(options);
};
const subjects = () => mails.map((m) => m.subject);
const FAILING = "Caretook production is failing";
const REMINDER = "Caretook production is still failing";
const RECOVERED = "Caretook production has recovered";
const unhealthy = [503, { ok: false, failing: ["job:outbox:stale", BODY_TEXT, 7], note: BODY_TEXT }];
const down = () => Object.assign(answers, { "/": ["drop"], "/api/cron/health": ["drop"] });
const offline = () => Object.assign(down(), { "/resend": ["drop"], "/resend/emails": ["drop"] });

describe("a check", () => {
  it("asks for the front page and the health check, and mails nothing when both are well", async () => {
    expect(await run()).toBe(0);
    expect(requests.map((r) => r.url).sort()).toEqual(["/", "/api/cron/health"]);
    const bearer = (url) => requests.find((r) => r.url === url).headers.authorization;
    expect(bearer("/api/cron/health")).toBe(`Bearer ${HEALTH_SECRET}`);
    expect(bearer("/")).toBeUndefined();
    expect(waits).toEqual([]);
    expect(lines).toEqual(["2026-01-05T10:00:00.000Z healthy"]);
  });

  it("tries a failure once more after a minute, and drops it if the second try is well", async () => {
    answers["/"] = [[500], [200]];
    expect(await run()).toBe(0);
    expect(waits).toEqual([RETRY_MS]);
    expect(mails).toEqual([]);
  });

  it("counts a redirect or a 401 as failing", async () => {
    answers["/"] = [[307]];
    answers["/api/cron/health"] = [[401]];
    await run();
    expect(mails[0].text).toContain("- front page answered 307\n- health check answered 401");
  });
});

describe("the emails", () => {
  it("sends one when it starts failing and one when it recovers", async () => {
    answers["/api/cron/health"] = [unhealthy];
    for (const ms of [0, QUARTER, QUARTER]) await later(ms);
    expect(subjects()).toEqual([FAILING]);
    expect(mails[0]).toMatchObject({
      from: "Watch <watch@example.com>",
      to: ["owner@example.com"],
      auth: `Bearer ${RESEND_API_KEY}`,
    });
    expect(mails[0].text).toContain("Failing since 2026-01-05 10:00 UTC");
    expect(mails[0].text).toContain("- health check answered 503\n- job:outbox:stale\n");
    answers["/api/cron/health"] = [[200]];
    for (const ms of [QUARTER, QUARTER]) await later(ms);
    expect(subjects()).toEqual([FAILING, RECOVERED]);
  });

  it("sends a reminder only every few hours", async () => {
    answers["/"] = [[500]];
    await run();
    for (let passed = QUARTER; passed <= 2 * REMIND_MS; passed += QUARTER) await later(QUARTER);
    expect(subjects()).toEqual([FAILING, REMINDER, REMINDER]);
  });

  it("never print or mail a secret or a response body", async () => {
    answers["/api/cron/health"] = [unhealthy];
    answers["/resend/emails"] = [[401, { message: BODY_TEXT }], [200]];
    await run();
    await later(QUARTER);
    expect(mails).toHaveLength(1);
    const { auth: _auth, ...sent } = mails[0];
    const shown = JSON.stringify([lines, sent, readFileSync(join(dir, "state.json"), "utf8")]);
    for (const hidden of [HEALTH_SECRET, RESEND_API_KEY, BODY_TEXT]) expect(shown).not.toContain(hidden);
  });

  it("tries a failed send again next run, with the same key", async () => {
    answers["/"] = [[500]];
    answers["/resend/emails"] = ["drop", [500], [200]];
    expect(await run()).toBe(1);
    expect(await later(QUARTER)).toBe(1);
    expect(mails).toEqual([]);
    expect(await later(QUARTER)).toBe(0);
    await later(QUARTER);
    expect(subjects()).toEqual([FAILING]);
    const keys = requests.filter((r) => r.url === "/resend/emails").map((r) => r.headers["idempotency-key"]);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
  });

  it("sends both, in order, when the site recovers before the first could go", async () => {
    answers["/"] = [[500]];
    answers["/resend/emails"] = [[500], [200]];
    await run();
    answers["/"] = [[200]];
    await later(QUARTER);
    expect(subjects()).toEqual([FAILING, RECOVERED]);
  });
});

describe("a machine with no network", () => {
  it("says nothing, and keeps an incident as it was", async () => {
    offline();
    expect(await run()).toBe(0);
    expect(lines).toEqual(["2026-01-05T10:00:00.000Z no network on this machine: nothing checked"]);
    Object.assign(answers, { "/": [[500]], "/resend": [[404]], "/resend/emails": [[200]] });
    await later(QUARTER);
    offline();
    await later(REMIND_MS);
    Object.assign(answers, { "/": [[200]], "/api/cron/health": [[200]], "/resend/emails": [[200]] });
    await later(QUARTER);
    expect(subjects()).toEqual([FAILING, RECOVERED]);
  });

  it("says nothing when its network was away for the first try and only just came back", async () => {
    offline();
    duringWait = () => Object.assign(answers, { "/resend": [[404]], "/resend/emails": [[200]] });
    expect(await run()).toBe(0);
    expect(mails).toEqual([]);
  });

  it("mails when the site doesn't answer and the rest of the network does", async () => {
    down();
    await run();
    expect(mails[0].text).toContain("- front page did not answer\n- health check did not answer");
  });
});

describe("--test-failure", () => {
  it("mails a marked failure without asking the site, then its recovery", async () => {
    await run({ testFailure: true });
    expect(requests.map((r) => r.url)).toEqual(["/resend/emails"]);
    await later(QUARTER);
    await later(QUARTER);
    expect(subjects()).toEqual([`[Test] ${FAILING}`, `[Test] ${RECOVERED}`]);
  });

  it("hides no real failure, and changes nothing during one", async () => {
    await run({ testFailure: true });
    answers["/"] = [[500]];
    await later(QUARTER);
    await later(QUARTER, { testFailure: true });
    answers["/"] = [[200]];
    await later(QUARTER);
    expect(subjects()).toEqual([`[Test] ${FAILING}`, FAILING, RECOVERED]);
  });
});

describe("the settings file", () => {
  const good = {
    APP_URL: "https://example.com/",
    HEALTH_SECRET,
    RESEND_API_KEY,
    MAIL_FROM: "Watch <watch@example.com>",
    MAIL_TO: "owner@example.com",
  };
  const write = (values, mode = 0o600) => {
    const path = join(dir, "settings");
    const text = Object.entries(values).map(([key, value]) => `${key}=${value}`);
    writeFileSync(path, ["# a comment", "", ...text].join("\n"));
    chmodSync(path, mode);
    return path;
  };

  it("is read when only this account can open it", () => {
    expect(readSettings(write({ ...good, MAIL_TO: '"owner@example.com"' }))).toEqual({
      ...good,
      APP_URL: "https://example.com",
    });
  });

  it.each([0o640, 0o604, 0o620, 0o644])("is refused at mode %o", (mode) => {
    expect(() => readSettings(write(good, mode))).toThrow("other accounts can open the settings file");
  });

  it.each([
    [{ HEALTH_SECRET: "" }, "HEALTH_SECRET is not set"],
    [{ RESEND_API_KEY: "two words" }, "RESEND_API_KEY has a character"],
    [{ APP_URL: "http://example.com" }, "APP_URL must be an https origin"],
    [{ APP_URL: "https://example.com/app" }, "APP_URL must be an https origin"],
    [{ APP_URL: "example.com" }, "APP_URL must be an https origin"],
  ])("is refused with %o", (change, message) => {
    expect(() => readSettings(write({ ...good, ...change }))).toThrow(message);
  });

  it("stops the command, which names the fault and no value", () => {
    const home = join(dir, "home");
    const cli = (...args) =>
      spawnSync(process.execPath, [CLI, ...args], { env: { HOME: home }, encoding: "utf8" });
    expect(cli()).toMatchObject({ status: 1, stderr: expect.stringContaining("(ENOENT)") });
    mkdirSync(join(home, ".caretook-watch"), { recursive: true });
    const path = join(home, ".caretook-watch", "settings");
    writeFileSync(
      path,
      Object.entries(good)
        .map(([k, v]) => `${k}=${v}`)
        .join("\n"),
    );
    chmodSync(path, 0o644);
    const refused = cli("--test-failure");
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("chmod 600");
    expect(refused.stdout + refused.stderr).not.toContain(HEALTH_SECRET);
    expect(cli("--other").stderr).toContain("the only option is --test-failure");
  });

  it("has a state file beside it that only this account can open", async () => {
    await run();
    expect(statSync(join(dir, "state.json")).mode & 0o777).toBe(0o600);
  });
});

describe("the timer templates", () => {
  const read = (name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");

  it("run the script every 15 minutes, with the placeholders the README fills in", () => {
    const plist = read("com.caretook.production-watch.plist");
    expect([...plist.matchAll(/<key>Minute<\/key><integer>(\d+)</g)].map((m) => m[1])).toEqual([
      "0",
      "15",
      "30",
      "45",
    ]);
    expect(read("caretook-production-watch.timer")).toContain("OnCalendar=*:0/15");
    const service = read("caretook-production-watch.service");
    for (const text of [plist, service]) {
      expect(text).toContain("__NODE__");
      expect(text).toContain("/.caretook-watch/production-watch.mjs");
    }
  });
});
