#!/usr/bin/env node
// The production watch (B-2950): run every 15 minutes by a timer on a machine
// of ours (README.md here), it asks the live site for its front page and its
// health check, and emails through Resend when they start failing, every few
// hours while they still do, and when they recover. One file, plain Node 20 or
// later, no packages: copy it to the machine alone.
//
//   node production-watch.mjs                 one check
//   node production-watch.mjs --test-failure  pretend it failed (no request to the
//                                             site): the next check reports the recovery
//
// Settings: ~/.caretook-watch/settings, KEY=value lines, readable by this
// account only. state.json beside it holds what was mailed and what is still to
// send. Nothing here prints or mails a secret, a response body (only the health
// check's failing names) or a caught error's message (one can quote a header).
import { randomUUID } from "node:crypto";
import {
  closeSync,
  fstatSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const RETRY_MS = 60_000;
export const REMIND_MS = 4 * 60 * 60_000;
const TIMEOUT_MS = 30_000;
const RESEND_URL = "https://api.resend.com";
const KEYS = ["APP_URL", "HEALTH_SECRET", "RESEND_API_KEY", "MAIL_FROM", "MAIL_TO"];

/** A problem whose message is ours, so safe to print. */
class WatchError extends Error {}

/** The settings in `path`; refuses a file other accounts can open, and names keys, never values. */
export const readSettings = (path) => {
  let text;
  let fd;
  try {
    fd = openSync(path, "r");
    const { mode, uid } = fstatSync(fd);
    if (uid !== process.getuid()) throw new WatchError("the settings file belongs to another account");
    if (mode & 0o077) throw new WatchError("other accounts can open the settings file: chmod 600 it");
    text = readFileSync(fd, "utf8");
  } catch (error) {
    if (error instanceof WatchError) throw error;
    throw new WatchError(`cannot read the settings file (${error.code ?? "unknown"})`);
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  const settings = {};
  for (const line of text.split(/\r?\n/)) {
    const at = line.indexOf("=");
    if (at < 0 || line.trim().startsWith("#")) continue;
    settings[line.slice(0, at).trim()] = line
      .slice(at + 1)
      .trim()
      .replace(/^(["'])(.*)\1$/, "$2");
  }
  for (const key of KEYS) if (!settings[key]) throw new WatchError(`${key} is not set`);
  for (const key of ["HEALTH_SECRET", "RESEND_API_KEY"])
    if (!/^[\x21-\x7e]+$/.test(settings[key]))
      throw new WatchError(`${key} has a character a header can't hold`);
  const url = URL.canParse(settings.APP_URL) ? new URL(settings.APP_URL) : undefined;
  // The health secret travels to this address: https, except to this machine itself.
  const safe = url?.protocol === "https:" || (url?.protocol === "http:" && url.hostname === "127.0.0.1");
  if (!safe || settings.APP_URL.replace(/\/$/, "") !== url.origin)
    throw new WatchError("APP_URL must be an https origin, with no path");
  return { ...settings, APP_URL: url.origin };
};

const readState = (path) => {
  try {
    const { incident = null, outbox = [] } = JSON.parse(readFileSync(path, "utf8"));
    return { incident, outbox };
  } catch {
    return { incident: null, outbox: [] }; // the first run, or a damaged file
  }
};

const writeState = (path, state) => {
  try {
    writeFileSync(`${path}.tmp`, JSON.stringify(state), { mode: 0o600 });
    renameSync(`${path}.tmp`, path);
  } catch (error) {
    throw new WatchError(`cannot save the state file (${error.code ?? "unknown"})`);
  }
};

/** The answer's status and, with `read`, its text; no status when nothing answered within the limit. */
const ask = async (url, { read = false, ...init } = {}) => {
  try {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), ...init });
    const text = read ? await res.text() : void (await res.body?.cancel());
    return { status: res.status, text };
  } catch {
    return {};
  }
};

/** The failing names in a 503's body, and only what looks like a name. */
const failingNames = (text) => {
  try {
    return JSON.parse(text).failing.filter((n) => typeof n === "string" && /^[a-z][a-z:-]{0,59}$/.test(n));
  } catch {
    return [];
  }
};

/** watch.yml's two requests: what is wrong, and whether anything answered at all. */
const checkSite = async ({ APP_URL, HEALTH_SECRET }) => {
  const [front, health] = await Promise.all([
    ask(`${APP_URL}/`),
    ask(`${APP_URL}/api/cron/health`, { read: true, headers: { authorization: `Bearer ${HEALTH_SECRET}` } }),
  ]);
  const says = ({ status }) => (status ? `answered ${status}` : "did not answer");
  const problems = [];
  if (front.status !== 200) problems.push(`front page ${says(front)}`);
  if (health.status !== 200) problems.push(`health check ${says(health)}`);
  if (health.status === 503) problems.push(...failingNames(health.text));
  return { problems, answered: Boolean(front.status ?? health.status) };
};

const at = (ms) => `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;

const mail = (kind, { since, test }, problems, now) => {
  const subject = {
    failing: "Caretook production is failing",
    reminder: "Caretook production is still failing",
    recovered: "Caretook production has recovered",
  }[kind];
  const lines =
    kind === "recovered"
      ? [`Both checks passed at ${at(now)}. Failing since ${at(since)}.`]
      : [
          `Failing since ${at(since)}:`,
          ...problems.map((p) => `- ${p}`),
          "",
          "See ops/runbook.md, Production watch.",
        ];
  if (test) lines.unshift("This is a test of the production watch. Nothing was wrong.", "");
  return { id: randomUUID(), subject: test ? `[Test] ${subject}` : subject, text: lines.join("\n") };
};

/** The state after a check: the incident it opens, keeps or closes, and the mail that takes. */
const advance = ({ incident, outbox }, { problems, test = false }, now) => {
  if (problems.length === 0)
    return incident
      ? { incident: null, outbox: [...outbox, mail("recovered", incident, [], now)] }
      : { incident, outbox };
  // A real failure during a test is news of its own.
  if (!incident || (incident.test && !test)) {
    const opened = { since: now, mailedAt: now, test };
    return { incident: opened, outbox: [...outbox, mail("failing", opened, problems, now)] };
  }
  if (test || outbox.length > 0 || now - incident.mailedAt < REMIND_MS) return { incident, outbox };
  return { incident: { ...incident, mailedAt: now }, outbox: [mail("reminder", incident, problems, now)] };
};

/** Sends one message; its id is the idempotency key, so one resent after a lost answer arrives once. */
const send = async ({ id, subject, text }, settings, resendUrl) => {
  const { status } = await ask(`${resendUrl}/emails`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${settings.RESEND_API_KEY}`,
      "content-type": "application/json",
      "idempotency-key": id,
    },
    body: JSON.stringify({ from: settings.MAIL_FROM, to: [settings.MAIL_TO], subject, text }),
  });
  return status;
};

/** One run. Returns the exit code: 1 when mail is left unsent, else 0, whatever the site's health. */
export const watch = async ({
  settings,
  statePath,
  testFailure = false,
  resendUrl = RESEND_URL,
  now = Date.now,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log = console.log,
}) => {
  const say = (line) => log(`${new Date(now()).toISOString()} ${line}`);
  let result = { problems: ["a pretend failure"], test: true };
  if (!testFailure) {
    // Nothing answered: the site is down only if this machine can reach something else.
    const offline = async ({ problems, answered }) =>
      problems.length > 0 && !answered && !(await ask(resendUrl)).status;
    result = await checkSite(settings);
    if (result.problems.length > 0) {
      const wasOffline = await offline(result);
      await wait(RETRY_MS);
      result = await checkSite(settings);
      if ((await offline(result)) || (wasOffline && !result.answered)) {
        say("no network on this machine: nothing checked");
        return 0;
      }
    }
  }
  say(result.problems.length > 0 ? `failing: ${result.problems.join(", ")}` : "healthy");

  let state = advance(readState(statePath), result, now());
  writeState(statePath, state); // before sending, so a run cut short neither forgets nor repeats a mail
  while (state.outbox.length > 0) {
    const [next, ...rest] = state.outbox;
    const status = await send(next, settings, resendUrl);
    if (!(status >= 200 && status < 300)) {
      say(
        `mail not sent (Resend ${status ? `answered ${status}` : "did not answer"}): trying again next run`,
      );
      return 1;
    }
    state = { incident: state.incident && { ...state.incident, mailedAt: now() }, outbox: rest };
    writeState(statePath, state);
    say(`mailed: ${next.subject}`);
  }
  return 0;
};

const main = async (args) => {
  const path = join(homedir(), ".caretook-watch", "settings");
  if (args.some((arg) => arg !== "--test-failure")) throw new WatchError("the only option is --test-failure");
  return watch({
    settings: readSettings(path),
    statePath: join(dirname(path), "state.json"),
    testFailure: args.length > 0,
  });
};

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    const why = error instanceof WatchError ? error.message : `unexpected ${error?.name ?? "error"}`;
    console.error(`${new Date().toISOString()} production watch: ${why}`);
    process.exitCode = 1;
  }
}
