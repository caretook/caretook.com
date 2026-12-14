// Whether a worktree's running stack trails its checkout (stack.sh behind).
//
//   node stack-behind.mjs DIR PROJECT
//
// Prints one line naming what trails, or nothing: the stack is current, or this
// can't tell. It only reads, and it trails when either holds:
//
// - its database lacks a migration of DIR's journal, by `when`, as migrate.ts's
//   checkMigrated compares them (one only the database has is fine);
// - the sync config its PowerSync runs, or is loading, isn't the text of DIR's
//   powersync/sync-config.yaml. File times say nothing here: a checkout can
//   rewrite the same text.
//
// Each Docker or HTTP call gets CARETOOK_BEHIND_SECS (5) and one that fails says
// nothing, so a slow or stopped Docker never refuses a server.
import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

const [dir, project] = process.argv.slice(2);
const LIMIT_MS = Number(process.env.CARETOOK_BEHIND_SECS || 5) * 1000;
/** A PowerSync this young may not have read its config yet: its diagnostics still give the stored one. */
const LOADING_MS = 30_000;
/** The admin token and port in powersync/service.yaml (local diagnostics only). */
const ADMIN_TOKEN = "local-dev-admin-token";
const CONTAINER_PORT = "8080/tcp";

const docker = (...args) =>
  spawnSync("docker", args, {
    encoding: "utf8",
    timeout: LIMIT_MS,
    killSignal: "SIGKILL",
    stdio: ["ignore", "pipe", "ignore"],
  });

/** VALUE's result, or null when it can't be read. */
const attempt = (value) => {
  try {
    return value();
  } catch {
    return null;
  }
};

/** The stack's running containers by name, only those started from DIR. */
const runningContainers = () => {
  // With one container missing, docker still prints the other and exits 1.
  const { stdout } = docker("inspect", `${project}-postgres-1`, `${project}-powersync-1`);
  const here = realpathSync(dir);
  const own = (attempt(() => JSON.parse(stdout)) ?? []).filter((c) => {
    const from = c.Config?.Labels?.["com.docker.compose.project.working_dir"];
    return c.State?.Running && from && attempt(() => realpathSync(from)) === here;
  });
  return new Map(own.map((c) => [c.Name.replace(/^\//, ""), c]));
};

const missingMigrations = (container) => {
  const journal = attempt(() =>
    JSON.parse(readFileSync(join(dir, "packages/data/src/db/migrations/meta/_journal.json"), "utf8")),
  );
  if (!journal) return null;
  const sql = "SELECT created_at FROM drizzle.__drizzle_migrations";
  const { status, stdout } = docker(
    ...["exec", container, "psql", "-U", "caretook", "-d", "caretook", "-Atqc", sql],
  );
  if (status !== 0) return null;
  const applied = new Set(stdout.split("\n").filter(Boolean).map(Number));
  const missing = journal.entries.filter((e) => !applied.has(e.when)).map((e) => e.tag);
  if (!missing.length) return null;
  const more = missing.length > 3 ? ` and ${missing.length - 3} more` : "";
  return `its database lacks ${missing.slice(0, 3).join(", ")}${more}`;
};

const olderSyncConfig = async (container) => {
  const wanted = readFileSync(join(dir, "powersync/sync-config.yaml"), "utf8");
  const port = container.NetworkSettings.Ports[CONTAINER_PORT][0].HostPort;
  const res = await fetch(`http://127.0.0.1:${port}/api/admin/v1/diagnostics`, {
    method: "POST",
    headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ sync_rules_content: true }),
    signal: AbortSignal.timeout(LIMIT_MS),
  });
  const { data } = await res.json();
  // While it loads a new config it still serves the old one: the new one counts.
  const content = (data.deploying_sync_rules ?? data.active_sync_rules)?.content;
  if (typeof content !== "string" || content === wanted) return null;
  if (Date.now() - Date.parse(container.State.StartedAt) < LOADING_MS) return null;
  return "its PowerSync runs another powersync/sync-config.yaml than the worktree's";
};

const running = runningContainers();
const postgres = `${project}-postgres-1`;
const powersync = running.get(`${project}-powersync-1`);
const trails = [
  running.has(postgres) ? missingMigrations(postgres) : null,
  powersync ? await olderSyncConfig(powersync).catch(() => null) : null,
].filter(Boolean);
if (trails.length) console.log(`${project}: ${trails.join("; ")}`);
