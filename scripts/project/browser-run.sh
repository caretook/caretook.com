#!/usr/bin/env bash
# Caretook's plain browser-check runner: runs the named checks (Playwright Test
# specs, scripts/browser-checks/<check>.spec.mjs) one after another and says how
# each went. It holds no lease and has no load wait, cap, retry or hang watchdog:
# `risa browser` (the tool's gate) wraps those around it through risa.json's
# hooks.browser, and CI's browser job (scripts/ci/browser-job.mjs) calls it bare.
#
#   browser-run.sh list
#       the checks this tree has, one "<check><TAB><spec, from the top>" a line
#   browser-run.sh run [--output DIR] [--results FILE] [--timeout S] <check>… [-- ARG…]
#       each check through Playwright Test's CLI with playwright.config.mjs (one
#       worker, the checks' reporter: PASS, FAIL and SKIP lines and "N/M passed"),
#       its output on stdout, ARGs after it (file filters). A check is its name,
#       its spec's name or a path to its spec.
#       --output   its test artifacts (traces) go to DIR/pw-<check>
#       --results  appends "<check><TAB><result><TAB>0" for each: pass, FAIL,
#                  TIMEOUT (--timeout reached) or MISSING (no such spec)
#       --timeout  ends each check after S seconds (Playwright's global timeout)
#       Exit 0 when every check passed, else 1.
#
# The checks read the caller's env: BASE, SEED_USER_PASSWORD, PG_CONTAINER and
# SMOKE (1: only @smoke tests), as fixtures.mjs says. Only the main checkout has a
# PG_CONTAINER of its own when none is given: it has no .env.loop to name one.
#
# Before the first check, a worktree whose PowerSync may be older than its
# service.yaml gets one warning on stderr (warn_stale_powersync). It only reports.
set -euo pipefail
# Caretook's own: it sources no core file.

top=$(cd "$(dirname "$0")/../.." && pwd)
rel=scripts/browser-checks
checks_dir=$top/$rel
# A worktree's .git is a file: it gets no default, and its checks refuse to touch a database.
[[ -d $top/.git ]] && export PG_CONTAINER=${PG_CONTAINER:-caretook-postgres-1}

die() { echo "browser-run.sh: $*" >&2; exit 1; }

# name_of X → the check's name: sign-in for sign-in, sign-in.spec.mjs or a path to it.
name_of() {
  local b=${1##*/}
  b=${b%.mjs}
  echo "${b%.spec}"
}

if [[ ${1:-} == list ]]; then
  for f in "$checks_dir"/*.spec.mjs; do
    [[ -f $f ]] && printf '%s\t%s\n' "$(name_of "$f")" "$rel/${f##*/}"
  done
  exit 0
fi
[[ ${1:-} == run ]] || die "list, or run [--output DIR] [--results FILE] [--timeout S] <check>… [-- ARG…]"
shift

output="" results="" timeout="" checks=() args=()
while (($#)); do
  case $1 in
    --output) output=${2:?--output needs a folder}; shift 2 ;;
    --results) results=${2:?--results needs a file}; shift 2 ;;
    --timeout) timeout=${2:?--timeout needs seconds}; shift 2 ;;
    --) shift; args=("$@"); break ;;
    -*) die "unknown option $1" ;;
    *) checks+=("$1"); shift ;;
  esac
done
[[ -z $timeout || $timeout =~ ^[0-9]+$ ]] || die "--timeout takes whole seconds"
((${#checks[@]})) || die "run needs a check"

cli=$top/node_modules/@playwright/test/cli.js

# run_one NAME → runs the check; sets result.
run_one() {
  local name=$1 rc=0 start envs=(FORCE_COLOR=0)
  if [[ ! -f $checks_dir/$name.spec.mjs ]]; then
    echo "browser-run.sh: no check $name ($rel/$name.spec.mjs)" >&2
    result=MISSING
    return
  fi
  if [[ ! -f $cli ]]; then
    echo "FAIL no @playwright/test in this tree (pnpm install)"
    result=FAIL
    return
  fi
  [[ -n $output ]] && envs+=("CARETOOK_PW_OUTPUT=$output/pw-$name")
  start=$(date +%s)
  (cd "$checks_dir" && exec env "${envs[@]}" node "$cli" test --config playwright.config.mjs --workers=1 \
    ${timeout:+"--global-timeout=$((timeout * 1000))"} "$name.spec.mjs" ${args[@]+"${args[@]}"}) || rc=$?
  if ((rc == 0)); then result=pass
  elif [[ -n $timeout ]] && (($(date +%s) - start >= timeout)); then result=TIMEOUT
  else result=FAIL
  fi
}

# older_than_config STARTED MTIME → whether a PowerSync started then (epoch
# seconds) may not have read a file changed at MTIME. The same second isn't older;
# a time that isn't a number never is.
older_than_config() {
  [[ $1 =~ ^[0-9]+$ && $2 =~ ^[0-9]+$ ]] && (($1 < $2))
}

# utc EPOCH → it as 2026-01-31T10:00:00Z (BSD date, else GNU).
utc() { date -u -r "$1" +%FT%TZ 2>/dev/null || date -u -d "@$1" +%FT%TZ; }

# warn_stale_powersync → one warning on stderr when this worktree's PowerSync may
# be older than its service.yaml, which it reads only as it starts. (An older
# sync-config.yaml refuses the server before any check: stack.sh behind.) It
# compares the container's start with the file's modification time, not its commit
# time: a merge brings an old commit in later. A checkout that rewrites the same
# text also moves it, so it says "may".
# The container is the stack's own, by the Compose project in the worktree's .env,
# and must be running from this folder. It reads Docker (docker inspect, at most
# 3 s) and changes nothing; with no stack, no Docker, no config, a time it can't
# read, or in CI, it says nothing. A subshell: nothing it does reaches the run.
warn_stale_powersync() (
  set +e
  [[ -z ${CI:-} ]] || exit 0
  facts=$top/scripts/project/stack-facts.sh
  [[ -f $facts ]] || exit 0
  # shellcheck source=stack-facts.sh
  source "$facts" || exit 0
  proj=$(stack_project "$top")
  [[ -n $proj ]] || exit 0
  file=powersync/service.yaml
  changed=$(mtime "$top/$file") || exit 0
  # node bounds the call (macOS has no timeout command).
  IFS='|' read -r running started dir < <(node -e '
    const r = require("node:child_process").spawnSync(process.argv[1], process.argv.slice(2),
      { timeout: 3000, killSignal: "SIGKILL", encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    if (r.status === 0) process.stdout.write(r.stdout);
  ' -- docker inspect -f '{{.State.Running}}|{{.State.StartedAt}}|{{index .Config.Labels "com.docker.compose.project.working_dir"}}' \
    "$proj-powersync-1" 2>/dev/null)
  [[ $running == true && -n $dir ]] || exit 0
  [[ $(cd "$dir" 2>/dev/null && pwd -P) == "$(cd "$top" && pwd -P)" ]] || exit 0
  started=$(iso_epoch "$started")
  older_than_config "$started" "$changed" || exit 0
  echo "warning: this worktree's PowerSync may be older than its config: $proj-powersync-1 started $(utc "$started"), $file changed $(utc "$changed"). A sync step may fail for that alone. It reads the new one after: docker compose restart powersync (in $top)" >&2
)

warn_stale_powersync </dev/null || true

failed=0
for c in "${checks[@]}"; do
  name=$(name_of "$c")
  run_one "$name"
  [[ -z $results ]] || printf '%s\t%s\t0\n' "$name" "$result" >> "$results"
  [[ $result == pass ]] || failed=1
done
exit "$failed"
