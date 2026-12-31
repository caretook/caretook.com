// stack.sh and serve.sh, Caretook's dev stack behind the config's stack hooks,
// against a throwaway repo that holds only scripts/project (no core file), with
// fake docker, pnpm, lsof, open and sleep on PATH: nothing here touches real
// containers. A count in $FAKE_STATE/<name> fails that many calls: pg-slow (the
// Postgres probe), migrate-fail (pnpm), boot (docker info).
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const HERE = new URL(".", import.meta.url).pathname;
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8", stdio: "pipe" }).trim();

// countdown NAME → fails (exit 0) while $FAKE_STATE/NAME holds a count above 0, taking one off.
const COUNTDOWN = `countdown() { local n; n=$(cat "$FAKE_STATE/$1" 2>/dev/null || echo 0); ((n > 0)) || return 1; echo $((n - 1)) > "$FAKE_STATE/$1"; }`;
const FAKE_DOCKER = `#!/usr/bin/env bash
echo "docker $*" >> "$FAKE_LOG"
${COUNTDOWN}
case $1 in
  exec) countdown pg-slow && exit 1 ;;
  ps) if [[ "$*" == *status=running* ]]; then [[ -z \${FAKE_RUNNING_IDS:-} ]] || echo "$FAKE_RUNNING_IDS"
      elif [[ "$*" == *-aq* && "$*" != *-test ]]; then [[ -z \${FAKE_STACK_IDS:-} ]] || echo "$FAKE_STACK_IDS"; fi ;;
  inspect) [[ -z \${FAKE_INSPECT:-} ]] || echo "$FAKE_INSPECT" ;;
  info) countdown boot && exit 1; exit "\${FAKE_INFO:-0}" ;;
  system) [[ -z \${FAKE_DF:-} ]] || echo "$FAKE_DF" ;;
  volume) [[ $2 != ls || -z \${FAKE_VOLUMES:-} ]] || echo "$FAKE_VOLUMES" ;;
  images) [[ -z \${FAKE_IMAGES:-} ]] || echo "$FAKE_IMAGES" ;;
esac
exit 0
`;

let root, main, loops, log, env, state;
const put = (file, text) => writeFileSync(join(state, file), text);
const run = (script, args = [], opts = {}) =>
  spawnSync("bash", [join(main, "scripts/project", script), ...args], {
    cwd: opts.cwd ?? main,
    encoding: "utf8",
    env: { ...env, ...opts.env },
    input: "",
  });
const ok = (args, opts) => {
  const r = run("stack.sh", args, opts);
  if (r.status !== 0) throw new Error(`stack.sh ${args.join(" ")} failed:\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
};
const facts = (out) =>
  Object.fromEntries(
    out
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => l.split(/=(.*)/s).slice(0, 2)),
  );
const calls = () => (existsSync(log) ? readFileSync(log, "utf8") : "");
const read = (...p) => readFileSync(join(...p), "utf8");

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "project-stack-test-")));
  main = join(root, "repo");
  loops = join(main, ".loops");
  log = join(root, "calls.log");
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "docker"), FAKE_DOCKER);
  writeFileSync(
    join(bin, "pnpm"),
    `#!/usr/bin/env bash\necho "pnpm $*" >> "$FAKE_LOG"\n${COUNTDOWN}\ncountdown migrate-fail && exit 1\nexit 0\n`,
  );
  writeFileSync(join(bin, "lsof"), '#!/usr/bin/env bash\n[[ "$*" == *":${FAKE_LISTEN:-none}"* ]]\n');
  for (const f of ["open", "sleep"])
    writeFileSync(join(bin, f), `#!/usr/bin/env bash\necho "${f} $*" >> "$FAKE_LOG"\n`);
  for (const f of ["docker", "pnpm", "lsof", "open", "sleep"]) chmodSync(join(bin, f), 0o755);
  state = join(root, "state");
  mkdirSync(state);
  env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    FAKE_LOG: log,
    FAKE_STATE: state,
    CARETOOK_SHARED_TEST_PORT: "",
    CARETOOK_RECOVER_PG_SECS: "",
    CARETOOK_DOCKER_WAIT_SECS: "",
  };
  execFileSync("git", ["init", "-q", "-b", "dev", main]);
  for (const [k, v] of [
    ["user.email", "test@example.com"],
    ["user.name", "Test"],
    ["commit.gpgsign", "false"],
  ])
    git(main, "config", k, v);
  // Only Caretook's scripts: the stack runs with no core file present.
  cpSync(HERE, join(main, "scripts/project"), { recursive: true });
  writeFileSync(join(main, ".gitignore"), ".loops/\n.env\n.env.*\n");
  git(main, "add", ".");
  git(main, "commit", "-q", "-m", "chore: init");
  mkdirSync(join(loops, "t-1"), { recursive: true });
});
afterAll(() => rmSync(root, { recursive: true, force: true }));
beforeEach(() => rmSync(log, { force: true }));

describe("slot facts", () => {
  it("gives each slot its ports, project and container", () => {
    expect(facts(ok(["status", "--slot", "2"]))).toEqual({
      slot: "2",
      project: "caretook-loop2",
      web_port: "6273",
      pg_port: "6234",
      pg_test_port: "6235",
      powersync_port: "6280",
      cdp_offset: "2000",
      url: "http://localhost:6273",
      pg_container: "caretook-loop2-postgres-1",
      summary: "Postgres     :6234   PowerSync :6280",
    });
    expect(facts(ok(["status", "--slot", "12"]))).toMatchObject({ web_port: "7273", pg_port: "7234" });
    expect(run("stack.sh", ["status", "--slot", "20"]).status).not.toBe(0);
  });

  it("probes whether a slot is in use: a worktree's .env names it, or a port listens", () => {
    expect(facts(ok(["status", "--slot", "3", "--probe"])).in_use).toBe("no");
    expect(facts(ok(["status", "--slot", "3", "--probe"], { env: { FAKE_LISTEN: "6380" } })).in_use).toBe(
      "yes",
    );
    mkdirSync(join(loops, "x"), { recursive: true });
    writeFileSync(join(loops, "x", ".env"), "CARETOOK_STACK=caretook-loop3\n");
    expect(facts(ok(["status", "--slot", "3", "--probe"])).in_use).toBe("yes");
    rmSync(join(loops, "x"), { recursive: true });
  });
});

describe("a worktree's stack facts", () => {
  const w = () => join(loops, "facts-1");
  beforeEach(() => mkdirSync(w(), { recursive: true }));

  it("take the project from .env's CARETOOK_STACK, as teardown does, and the ports from SLOT", () => {
    writeFileSync(join(w(), ".env"), "CARETOOK_STACK=caretook-loop7\n");
    writeFileSync(join(w(), ".env.loop"), "SLOT=2\nBASE_BRANCH=dev\n");
    expect(facts(ok(["status", w()]))).toMatchObject({
      slot: "2",
      project: "caretook-loop7",
      pg_container: "caretook-loop7-postgres-1",
      pg_port: "6234",
    });
  });

  it("refuse a stack whose SLOT is outside 1-19, or missing", () => {
    writeFileSync(join(w(), ".env"), "CARETOOK_STACK=caretook-loop7\n");
    for (const slot of ["20", "0", "x", ""]) {
      writeFileSync(join(w(), ".env.loop"), `SLOT=${slot}\nBASE_BRANCH=dev\n`);
      const r = run("stack.sh", ["status", w()]);
      expect(r.status, slot).not.toBe(0);
      expect(r.stderr).toMatch(/needs a SLOT of 1-19 in \.env\.loop/);
    }
    rmSync(w(), { recursive: true });
  });
});

describe("up and down", () => {
  const dir = () => join(loops, "t-1");

  it("refuses a stack while the main checkout lacks its env files", () => {
    const r = run("stack.sh", ["up", dir(), "--slot", "4", "--base", "prd/t"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/missing .*packages\/data\/\.env/);
    expect(existsSync(join(dir(), ".env"))).toBe(false);
  });

  it("writes the env files for a slot, then starts, reads and takes down the stack", () => {
    mkdirSync(join(main, "packages/data"), { recursive: true });
    mkdirSync(join(main, "apps/web"), { recursive: true });
    writeFileSync(join(main, "packages/data/.env"), 'DATABASE_URL="x"\nSEED_USER_PASSWORD="pw-fictional"\n');
    writeFileSync(join(main, "apps/web/.env"), 'BETTER_AUTH_URL="x"\nCRON_SECRET="s"\n');

    expect(run("stack.sh", ["up", dir()]).stderr).toMatch(/needs --slot/);
    expect(ok(["up", dir(), "--slot", "4", "--base", "prd/t"])).toMatch(/^slot=4$/m);
    expect(read(dir(), ".env")).toMatch(/^CARETOOK_STACK=caretook-loop4$/m);
    expect(read(dir(), "apps/web/.env")).toMatch(/^WEB_PORT=6473$/m);
    expect(read(dir(), ".env.loop")).toMatch(/^BASE_BRANCH=prd\/t\nBASE=http:\/\/localhost:6473\n/m);
    expect(read(dir(), ".env.loop")).toMatch(/^SEED_USER_PASSWORD="pw-fictional"$/m);
    expect(calls()).toMatch(/pnpm datastore:start/);
    rmSync(log, { force: true });

    // A stack it has: started again, its facts unchanged, the test env written.
    const up = run("stack.sh", ["up", dir()]);
    expect(up.status).toBe(0);
    expect(facts(up.stdout)).toMatchObject({
      slot: "4",
      project: "caretook-loop4",
      url: "http://localhost:6473",
    });
    expect(calls()).toMatch(/pnpm datastore:start/);
    expect(read(dir(), "packages/data/.env.test.local")).toMatch(/:5436\/caretook_test_t_1"/);
    expect(facts(ok(["status", dir()]))).toEqual(facts(up.stdout));

    const ready = (e) => run("stack.sh", ["ready", dir()], { env: e });
    expect(ready({}).stdout).toMatch(/^containers=0\/0\nready=no$/m);
    expect(ready({ FAKE_STACK_IDS: "a", FAKE_RUNNING_IDS: "a" }).status).toBe(0);

    const down = ok(["down", dir(), "--base", "dev"]);
    expect(calls()).toMatch(/docker compose -p caretook-loop4 down --remove-orphans/);
    expect(facts(down).project).toBe("caretook-loop4");
    for (const f of [".env", "packages/data/.env", "apps/web/.env"])
      expect(existsSync(join(dir(), f)), f).toBe(false);
    // .env.loop gets the base given (the core's parent of the branch).
    expect(read(dir(), ".env.loop")).toBe("SLOT=\nBASE_BRANCH=dev\n");
    expect(read(dir(), "packages/data/.env.test.local")).toMatch(/caretook_test_t_1/);
    rmSync(log, { force: true });
    // With none given, it keeps its own.
    expect(ok(["down", dir()])).toBe("");
    expect(read(dir(), ".env.loop")).toBe("SLOT=\nBASE_BRANCH=dev\n");
    expect(ok(["status", dir()])).toBe("");
    expect(calls()).toBe("");
  });

  it("undoes a half-made stack when starting it fails", () => {
    const failing = join(root, "failbin");
    mkdirSync(failing, { recursive: true });
    writeFileSync(join(failing, "pnpm"), "#!/usr/bin/env bash\nexit 3\n");
    chmodSync(join(failing, "pnpm"), 0o755);
    const r = run("stack.sh", ["up", dir(), "--slot", "5", "--base", "prd/t"], {
      env: { PATH: `${failing}:${env.PATH}` },
    });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/stack up failed: taking it down again/);
    expect(existsSync(join(dir(), ".env"))).toBe(false);
    expect(read(dir(), ".env.loop")).toBe("SLOT=\nBASE_BRANCH=prd/t\n");
  });
});

// `up` runs `pnpm datastore:start`, so its order is package.json's. PowerSync looks
// for the migrations' publication when it starts and then only every 30 s.
describe("datastore:start", () => {
  const start = JSON.parse(readFileSync(join(HERE, "../../package.json"), "utf8")).scripts["datastore:start"];
  const go = () => spawnSync("bash", ["-c", start], { cwd: root, encoding: "utf8", env });

  it("starts PowerSync only after the migrations, then waits for it to be ready", () => {
    expect(go().status).toBe(0);
    expect(calls().trim().split("\n")).toEqual([
      "docker compose up -d --wait postgres powersync-storage",
      "pnpm datastore:migrate",
      "pnpm datastore:seed",
      "pnpm datastore:up",
      "pnpm datastore:powersync --wait",
    ]);
  });

  it("doesn't start PowerSync when the migrations fail", () => {
    put("migrate-fail", "1");
    expect(go().status).not.toBe(0);
    expect(calls()).not.toMatch(/datastore:(up|powersync)/);
  });
});

// The real powersync.ts --wait against a fake docker and a fake diagnostics endpoint.
describe("powersync.ts --wait", () => {
  const REPO = join(HERE, "../..");
  const READY = {
    active_sync_rules: { connections: [{ initial_replication_done: true, last_checkpoint_ts: "t" }] },
  };
  const NOT_DONE = { active_sync_rules: { connections: [{ initial_replication_done: false }] } };
  // answers: the diagnostics' data per request, the last one repeated; null never responds.
  const wait = async (
    answers,
    { secs = "10", running = REPO.replace(/\/$/, ""), exists = "", port = true } = {},
  ) => {
    const bin = join(root, "psbin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(
      join(bin, "docker"),
      `#!/usr/bin/env bash
echo "docker $*" >> "$FAKE_LOG"
case "$*" in
  "compose ps --status running"*) [[ -z $FAKE_PS ]] || printf 'caretook-loop9-powersync-1\\t%s\\n' "$FAKE_PS" ;;
  "compose ps -a"*) echo "$FAKE_EXISTS" ;;
  "compose port"*) [[ -n $FAKE_PORT ]] || exit 1; echo "0.0.0.0:$FAKE_PORT" ;;
esac
`,
    );
    chmodSync(join(bin, "docker"), 0o755);
    let asked = 0;
    const server = createServer((req, res) => {
      const data = answers[Math.min(asked++, answers.length - 1)];
      if (data) res.end(JSON.stringify({ data }));
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const child = spawn(
      join(REPO, "packages/data/node_modules/.bin/tsx"),
      ["scripts/powersync.ts", "--wait"],
      {
        cwd: join(REPO, "packages/data"),
        env: {
          ...env,
          PATH: `${bin}:${env.PATH}`,
          FAKE_PS: running,
          FAKE_EXISTS: exists,
          FAKE_PORT: port ? String(server.address().port) : "",
          CARETOOK_POWERSYNC_READY_SECS: secs,
        },
      },
    );
    let out = "";
    for (const s of [child.stdout, child.stderr]) s.on("data", (d) => (out += d));
    const status = await new Promise((r) => child.on("close", r));
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    return { status, out, asked };
  };
  // Only looks: no stop, start, restart or exec.
  const onlyLooked = () => expect(calls()).not.toMatch(/compose (?!ps|port)/);

  it("returns once the sync config is active and the first replication is done", async () => {
    const r = await wait([{}, NOT_DONE, READY]);
    expect(r).toMatchObject({ status: 0, asked: 3 });
    expect(r.out).toMatch(/PowerSync ready/);
    onlyLooked();
  });

  it("finds a ready one at the first look, leaving it alone", async () => {
    expect(await wait([READY])).toMatchObject({ status: 0, asked: 1 });
    onlyLooked();
  });

  it("warns, naming the step and where to look, about one that never gets ready", async () => {
    // Side by side: each waits its whole second out.
    const waits = [
      [{}, /sync config isn't active/],
      [NOT_DONE, /first replication isn't done/],
      [null, /doesn't answer on :/],
    ].map(async ([answer, step]) => [await wait([answer], { secs: "1" }), step]);
    for (const [r, step] of await Promise.all(waits)) {
      expect(r.status).toBe(0);
      expect(r.out).toMatch(step);
      expect(r.out).toMatch(/docker compose logs powersync/);
    }
    onlyLooked();
  });

  it("skips a PowerSync that isn't this stack's, and warns about one that stopped", async () => {
    const [none, elsewhere, stopped, gone] = await Promise.all(
      [{ running: "" }, { running: "/elsewhere" }, { running: "", exists: "abc" }, { port: false }].map(
        (at) => wait([READY], at),
      ),
    );
    expect(none.out).toMatch(/isn't running .*skipped its readiness wait/);
    expect(elsewhere.out).toMatch(/belongs to \/elsewhere/);
    expect(stopped).toMatchObject({ status: 0, asked: 0 });
    expect(gone).toMatchObject({ status: 0, asked: 0 });
    expect(gone.out).toMatch(/port can't be read/);
    expect(stopped.out).toMatch(/has stopped.*docker compose logs powersync/);
  });
});

// The migrationsBehind hook as risa.json has it, run from the main checkout as the
// core runs it, against a fake docker and a fake diagnostics endpoint.
describe("behind", () => {
  const HOOK = JSON.parse(readFileSync(join(HERE, "../../risa.json"), "utf8")).hooks.migrationsBehind;
  const dir = () => join(loops, "behind-1");
  const CONFIG = "streams:\n  a: 1\n";
  const OLD = "streams:\n  a: 0\n";
  const ENTRIES = [
    { idx: 0, when: 100, tag: "0000_one" },
    { idx: 1, when: 200, tag: "0001_two" },
  ];
  const container = (name, port) => ({
    Name: `/caretook-loop8-${name}-1`,
    State: { Running: true, StartedAt: "2026-01-31T10:00:00.123456789Z" },
    Config: { Labels: { "com.docker.compose.project.working_dir": dir() } },
    NetworkSettings: { Ports: { "8080/tcp": [{ HostIp: "127.0.0.1", HostPort: String(port) }] } },
  });

  beforeEach(() => {
    const bin = join(root, "behindbin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(
      join(bin, "docker"),
      `#!/usr/bin/env bash
echo "docker $*" >> "$FAKE_LOG"
[[ -z \${FAKE_HANG:-} ]] || exec /bin/sleep 60
case $1 in
  inspect) cat "$FAKE_STATE/inspect"; exit 1 ;;
  exec) cat "$FAKE_STATE/applied" ;;
esac
`,
    );
    chmodSync(join(bin, "docker"), 0o755);
    mkdirSync(join(dir(), "packages/data/src/db/migrations/meta"), { recursive: true });
    mkdirSync(join(dir(), "powersync"), { recursive: true });
    writeFileSync(join(dir(), ".env"), "CARETOOK_STACK=caretook-loop8\n");
    writeFileSync(
      join(dir(), "packages/data/src/db/migrations/meta/_journal.json"),
      JSON.stringify({ entries: ENTRIES }),
    );
    writeFileSync(join(dir(), "powersync/sync-config.yaml"), CONFIG);
  });
  afterAll(() => rmSync(dir(), { recursive: true, force: true }));

  // applied: the database's created_at rows, null for a query that fails. data: the
  // diagnostics' data, null for none. containers: changes what docker inspect prints.
  const behind = async ({
    applied = [100, 200],
    data = { active_sync_rules: { content: CONFIG } },
    containers = (all) => all,
    extra = {},
  } = {}) => {
    const server = createServer((req, res) => {
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", () => {
        // The service leaves the text out unless it's asked for.
        if (!data || !JSON.parse(body).sync_rules_content) res.statusCode = 500;
        res.end(JSON.stringify({ data }));
      });
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const all = [container("postgres", 1), container("powersync", server.address().port)];
    put("inspect", JSON.stringify(containers(all)));
    rmSync(join(state, "applied"), { force: true });
    if (applied) put("applied", applied.map((n) => `${n}\n`).join(""));
    const child = spawn("bash", ["-c", `${HOOK} "$@"`, "hook", dir()], {
      cwd: main,
      env: { ...env, PATH: `${join(root, "behindbin")}:${env.PATH}`, ...extra },
    });
    let out = "";
    for (const s of [child.stdout, child.stderr]) s.on("data", (d) => (out += d));
    const status = await new Promise((r) => child.on("close", r));
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    return { status, out };
  };
  const PASSES = { status: 0, out: "" };

  it("passes a current stack, only reading its own containers", async () => {
    expect(await behind()).toEqual(PASSES);
    const seen = calls().trim().split("\n");
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe("docker inspect caretook-loop8-postgres-1 caretook-loop8-powersync-1");
    expect(seen[1]).toMatch(/^docker exec caretook-loop8-postgres-1 psql .* SELECT /);
  });

  it("refuses a database that lacks a migration, even one older than its newest", async () => {
    for (const [applied, tags] of [
      [[100], "0001_two"],
      [[200], "0000_one"],
      [[], "0000_one, 0001_two"],
    ]) {
      const r = await behind({ applied });
      expect(r.status).toBe(1);
      expect(r.out).toBe(`caretook-loop8: its database lacks ${tags}\n`);
    }
  });

  it("passes a database ahead of the worktree", async () => {
    expect(await behind({ applied: [100, 200, 300] })).toEqual(PASSES);
  });

  it("refuses a PowerSync on another sync config, by its text", async () => {
    const r = await behind({ data: { active_sync_rules: { content: OLD } } });
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/^caretook-loop8: .*powersync\/sync-config\.yaml.*\n$/);
    // Loading one that isn't the worktree's either, with the worktree's still active.
    const loading = { active_sync_rules: { content: CONFIG }, deploying_sync_rules: { content: OLD } };
    expect((await behind({ data: loading })).status).toBe(1);
  });

  it("names both on one line", async () => {
    const r = await behind({ applied: [100], data: { active_sync_rules: { content: OLD } } });
    expect(r.out).toMatch(/^.*0001_two; .*sync-config\.yaml.*\n$/);
  });

  const old = { active_sync_rules: { content: OLD } };
  const trailing = { applied: [100], data: old };
  it.each([
    ["the worktree has no stack", { ...trailing, stack: "" }],
    ["the project isn't a worktree's", { ...trailing, stack: "CARETOOK_STACK=caretook\n" }],
    [
      "the containers are stopped",
      { ...trailing, containers: (all) => all.map((c) => ({ ...c, State: {} })) },
    ],
    ["there are no containers", { ...trailing, containers: () => [] }],
    [
      "the containers are another checkout's",
      {
        ...trailing,
        containers: (all) =>
          all.map((c) => ({ ...c, Config: { Labels: { "com.docker.compose.project.working_dir": root } } })),
      },
    ],
    ["Docker doesn't answer", { ...trailing, extra: { FAKE_HANG: "1", CARETOOK_BEHIND_SECS: "1" } }],
    ["the query fails", { applied: null }],
    ["the diagnostics fail", { data: null }],
    ["no config is active yet", { data: {} }],
    ["the diagnostics give no text", { data: { active_sync_rules: {} } }],
    ["the worktree's config is loading", { data: { ...old, deploying_sync_rules: { content: CONFIG } } }],
    // A start in the future is always under the limit, whenever the test runs.
    [
      "PowerSync has only just started",
      {
        data: old,
        containers: (all) =>
          all.map((c) => ({ ...c, State: { Running: true, StartedAt: "2126-01-31T10:00:00Z" } })),
      },
    ],
  ])("passes when %s", async (_, { stack, ...o }) => {
    if (stack !== undefined) writeFileSync(join(dir(), ".env"), stack);
    expect(await behind(o)).toEqual(PASSES);
  });

  it("passes while the main checkout's stack.sh is older and has no such command", async () => {
    const script = join(main, "scripts/project/stack.sh");
    const now = readFileSync(script, "utf8");
    writeFileSync(script, now.replace(/^ {2}behind\)$/m, "  other)"));
    try {
      expect(await behind(trailing)).toEqual(PASSES);
    } finally {
      writeFileSync(script, now);
    }
  });
});

describe("serve.sh", () => {
  it("runs with no core file present, and serves only a worktree with a stack", () => {
    const r = run("serve.sh", ["t-1"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/t-1 has no stack, so no dev server/);
  });
});

// The hook contract's additions for the core's callers (B-846 point 3): stop
// keeping the data, the stopped-since fact, start with a migrate and no seed,
// the engine, and the dangling data no stack uses.
describe("stop, start, stopped_secs, engine and leftovers", () => {
  const dir = () => join(loops, "t-1");
  beforeAll(() => ok(["up", dir(), "--slot", "6", "--base", "prd/t"]));
  afterAll(() => ok(["down", dir()]));

  it("stops a stack keeping its data, and does nothing without one", () => {
    expect(facts(ok(["stop", dir()])).project).toBe("caretook-loop6");
    expect(calls()).toMatch(/^docker compose stop$/m);
    expect(calls()).not.toMatch(/down|rm/);
    mkdirSync(join(loops, "bare"), { recursive: true });
    rmSync(log, { force: true });
    expect(ok(["stop", join(loops, "bare")])).toBe("");
    expect(calls()).toBe("");
  });

  it("starts a stopped stack and migrates it, never seeding", () => {
    expect(facts(ok(["start", dir()])).project).toBe("caretook-loop6");
    expect(calls()).toMatch(/^docker compose up -d --wait$/m);
    expect(calls()).toMatch(/^docker exec caretook-loop6-postgres-1 pg_isready/m);
    expect(calls()).toMatch(/^pnpm -s datastore:migrate$/m);
    expect(calls()).not.toMatch(/seed|datastore:start/);
    expect(run("stack.sh", ["start", join(loops, "bare")]).status).not.toBe(0);
  });

  it("waits for the stack's Postgres before migrating, and retries a failed migrate once", () => {
    put("pg-slow", "2");
    put("migrate-fail", "1");
    const r = run("stack.sh", ["start", dir()]);
    expect(r.status).toBe(0);
    expect(r.stderr).toMatch(/migrate failed; retrying once/);
    expect(calls().match(/^docker exec caretook-loop6-postgres-1 pg_isready/gm)).toHaveLength(3);
    expect(calls().match(/^pnpm -s datastore:migrate$/gm)).toHaveLength(2);
    expect(calls().indexOf("pnpm -s datastore:migrate")).toBeGreaterThan(calls().lastIndexOf("pg_isready"));
  });

  it("fails a start whose migrate fails twice, or whose Postgres doesn't answer in time", () => {
    put("migrate-fail", "2");
    let r = run("stack.sh", ["start", dir()]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/migrate failed again/);
    rmSync(log, { force: true });
    put("pg-slow", "1");
    r = run("stack.sh", ["start", dir()], { env: { CARETOOK_RECOVER_PG_SECS: "0" } });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/caretook-loop6-postgres-1 didn't accept connections within 0s/);
    expect(calls()).not.toMatch(/datastore:migrate/);
    rmSync(join(dir(), ".recover-migrate.log"), { force: true });
  });

  it("says how long ago a stopped stack stopped, and nothing while one runs", () => {
    const ready = (e) => facts(run("stack.sh", ["ready", dir()], { env: e }).stdout);
    const stopped = ready({ FAKE_STACK_IDS: "a", FAKE_INSPECT: "false 2020-01-02T03:04:05.123456789Z" });
    expect(Number(stopped.stopped_secs)).toBeGreaterThan(86400 * 365);
    expect(ready({ FAKE_STACK_IDS: "a", FAKE_RUNNING_IDS: "a" }).stopped_secs).toBeUndefined();
    // No containers at all: the root .env's age stands in.
    expect(Number(ready({}).stopped_secs)).toBeLessThan(600);
    // GNU's stat (Linux): `-f` prints a File: block to stdout, then fails.
    const gnu = join(root, "gnubin");
    mkdirSync(gnu, { recursive: true });
    writeFileSync(
      join(gnu, "stat"),
      '#!/usr/bin/env bash\nif [[ $1 == -f ]]; then echo "  File: \\"$3\\""; exit 1; fi\n[[ $1 == -c ]] && date +%s\n',
    );
    chmodSync(join(gnu, "stat"), 0o755);
    const linux = run("stack.sh", ["ready", dir()], { env: { PATH: `${gnu}:${env.PATH}` } });
    expect(linux.stdout).toMatch(/^containers=0\/0\nready=no$/m);
    expect(Number(facts(linux.stdout).stopped_secs)).toBeLessThan(600);
  });

  it("reads and starts the engine", () => {
    expect(facts(ok(["engine"]))).toEqual({ running: "yes", name: "Docker" });
    expect(facts(run("stack.sh", ["engine"], { env: { FAKE_INFO: "1" } }).stdout).running).toBe("no");
    put("boot", "3"); // docker info fails three times: before open, then twice
    expect(facts(ok(["engine", "start"])).running).toBe("yes");
    const after = calls().split("\n").slice(calls().split("\n").indexOf("open -a Docker"));
    expect(after.filter((l) => l === "sleep 2")).toHaveLength(2);
    expect(after.at(-2)).toBe("docker info");
  });

  it("gives up starting an engine that doesn't answer in time", () => {
    put("boot", "5");
    const r = run("stack.sh", ["engine", "start"], { env: { CARETOOK_DOCKER_WAIT_SECS: "0" } });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/Docker didn't answer within 0s/);
    expect(calls()).toMatch(/^open -a Docker$/m);
    put("boot", "0");
  });

  it("lists the dangling data no stack uses, keeping the projects in use", () => {
    const df = [
      "caretook-loop9_data 12.5MB 0 com.docker.compose.project=caretook-loop9",
      "caretook-loop6_data 3MB 0 com.docker.compose.project=caretook-loop6",
      "caretook_data 5MB 0 com.docker.compose.project=caretook",
      "caretook-shared-test_data 1MB 0 com.docker.compose.project=caretook-shared-test",
      "other_db 1GB 0 com.docker.compose.project=other",
      "abc123 21.03kB 0 com.docker.volume.anonymous=",
      "linked 1MB 1 com.docker.compose.project=caretook-loop9",
    ].join("\n");
    // The plain read (tidy's): Docker's dangling listing, no sizes.
    const dangling = df
      .split("\n")
      .filter((l) => l.split(" ")[2] === "0")
      .map((l) => l.replace(/ \S+ 0 /, " ? 0 "))
      .join("\n");
    const e = { env: { FAKE_DF: df, FAKE_VOLUMES: dangling, FAKE_IMAGES: "sha256img 2GB" } };
    expect(ok(["leftovers", "caretook-loop6"], e).trim().split("\n")).toEqual([
      "volume=caretook-loop9_data ? dangling; no worktree uses caretook-loop9",
    ]);
    expect(calls()).toMatch(/^docker volume ls --filter dangling=true /m);
    expect(calls()).not.toMatch(/docker system df/);
    const all = ok(["leftovers", "--all", "caretook-loop6"], e);
    expect(all).toMatch(/^volume=caretook-loop9_data 12500 dangling; no worktree uses caretook-loop9$/m);
    expect(all).toMatch(/^volume=abc123 21 dangling, anonymous$/m);
    expect(all).toMatch(/^image=sha256img 2000000 dangling \(untagged\)$/m);
    expect(all).toMatch(/^kept=volume caretook-loop6_data: caretook-loop6 is still in use/m);
    expect(all).toMatch(/^kept=1 dangling volume\(s\) of other Compose projects/m);
    expect(ok(["leftovers"], { env: { FAKE_INFO: "1" } })).toMatch(/^kept=Docker isn't running/);
    rmSync(log, { force: true });
    ok(["leftovers", "remove", "volume", "caretook-loop9_data"]);
    ok(["leftovers", "remove", "image", "sha256img"]);
    expect(calls()).toMatch(/^docker volume rm caretook-loop9_data\ndocker image rm sha256img$/m);
    expect(run("stack.sh", ["leftovers", "remove", "network", "x"]).status).not.toBe(0);
  });
});
