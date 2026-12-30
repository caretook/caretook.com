#!/usr/bin/env bash
# check-body.sh MODE BASE [OWN_TEST_FILE…]: Caretook's check, in the current
# directory (the repo's root). The tool runs it through risa.json's `check` hook,
# inside its lease, load gate, log and limits (Risa's check-run.sh), and
# runs its own tooling tests after it; without the tool it runs alone. The
# tool's check plan has decided MODE and the diff's own test files; this runs them.
#   slice: typecheck, lint, format, the unit tests near the diff (below), the integration and
#          component test files the diff adds or edits (the OWN files that still
#          exist; a component file web:components:ny includes runs in both zones),
#          the companion tests (check-companions.mjs: tests that reach a change by
#          enumeration) and the integration tests
#          related to the diff (`vitest list --changed BASE`), each file once in
#          one run (every integration test when git can't list the diff),
#          then the check-areas lint, the docs budget, and the build budget when
#          the diff against BASE touches what the web client's bundle is built
#          from (bundle_path below; a failed diff counts as touching it)
#   quick: the same, but the related integration tests in their own run
#          (`vitest run --changed BASE`), then the integration companions that
#          run doesn't reach in another; no component test beyond the OWN files
#          and the component companions
#   A slice or quick check whose diff's only package changes, past Markdown, are i18n catalogs runs,
#   of those related integration tests, only the ones the catalogs reach by the module
#   graph (catalog-reach.mjs), and its opening line says so and how many it kept.
#   One whose diff changes modules under packages/ otherwise runs, of them, only the ones
#   that use what it changes, an index file followed by the names taken from it
#   (index-reach.mjs), and says so the same way.
#   A file under packages/ whose comments or whitespace alone changed (same-code.mjs) picks
#   no integration or companion test; the opening line counts those files.
#   One whose diff is only Markdown (the help site's .mdx pages included) runs Prettier
#   on those files, the guard tests that read Markdown by path, the check-areas lint and
#   the docs budget, and the tests that read the help pages when it holds one; no more.
#   One whose diff, past its Markdown, is only under scripts/ runs, of the unit
#   tests, only project:unit's and those importing a change (scripts_only below).
#   Any other one runs, of the unit tests, the ones that read files (a change reaches those
#   with no import to follow), the diff's own, and those related to it by import, the
#   nearest CARETOOK_CHECK_UNIT_BOUND (200) of them (unit-pick.mjs); it counts the
#   rest, which GitHub's unit shards run before a landing. Every unit test when the diff or
#   the tests can't be listed.
#   One whose related integration tests are half of them or more says so.
#   Past CARETOOK_CHECK_INT_BOUND (40) related integration tests, a slice or quick
#   check runs the diff's own and companion tests and those nearest the change up to
#   it (int-bound.mjs), and names the rest, which the landing's CI tier runs (B-2317).
#   (`--changed` takes every test for a package.json only at the root or in the
#   workspace: vitest.config.ts's forceRerunTriggers.)
#   full:  what `pnpm check` runs, then the build budget
# A slice or quick check writes "<test files run> <test files in all>" to
# $RISA_CHECK_COUNTS when it is set (the tool logs them).
#
# The static steps: one typegen, then tsc, ESLint and Prettier side by side (they
# only read), each one's output printed whole, in that order, once all are done. tsc
# checks every package and Prettier every file, whatever the diff. A slice or quick check
# lints only the files the diff changes and those that import what they export, through an
# index too (lint-reach.mjs; the same type-aware program, so a file gets the same findings);
# every file, saying why, when the diff can't be listed or touches what each file's lint
# depends on (the ESLint config and rules, a tsconfig, a package.json, the lockfile, a
# .d.ts), or when the reader fails or can't be sure. Left to CI's static job, which lints
# everything before a landing as a full check does: a lint error in a file the changed type
# reaches only through another module's inferred types or the generated route types.
# A test step that fails reruns only its failed files, once, one at a time. A
# pass there passes the step and names the files as flakes, with each test that
# failed the first time and its message: printed, and (but in CI) kept in the main
# checkout's .loops/.check-flakes.log (check-failed.mjs --flaky). No rerun after an
# unhandled error (no file owns it) or past CARETOOK_CHECK_RERUN_MAX failed files
# (20: that many is a real break). Nor of a component file whose tests (three or
# more) all failed the same way (not by a timeout), a real break too: the other failed files still
# rerun, and the check fails with the first run's code. The components step waits
# at most CARETOOK_BROWSER_LEASE_WAIT (300 s) for the browser lease, then fails
# naming the wait.
# $RISA_CHECK_STATE, a directory, when set, gets the current `step` and the
# `failed` and `flaky` files, one per line; `times`, each step's seconds once it
# ends (`<seconds> <step>` lines: typegen, static, unit, integration, components,
# lint, docs, build, `count` for a slice or quick check's file listing, or `tests`
# for a full check's one run); and `slowest`, each
# test step's ten slowest files from its first run's Vitest report (`<seconds>
# <file>` lines; the time gate names them). The exit code is the check's: 0 passed.
set -euo pipefail
here=$(CDPATH= cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
mode=$1 base=$2; shift 2
unit=(--project data:unit --project web:unit --project notifications:unit --project ui:unit --project server:unit --project project:unit)
state=${RISA_CHECK_STATE:-}
work=$(mktemp -d)
# The step being timed and its start; the last one's seconds are written at exit.
timed="" timed_at=0
lap() {
  [[ -z $state || -z $timed ]] || printf '%s %s\n' "$(($(date +%s) - timed_at))" "$timed" >> "$state/times"
  timed=""
}
trap 'lap; rm -rf "$work"' EXIT

# bundle_path PATH: whether a change to PATH can change the web client's bundle.
bundle_path() {
  case $1 in
    apps/web/* | packages/* | package.json | */package.json | pnpm-lock.yaml | pnpm-workspace.yaml) return 0 ;;
  esac
  return 1
}
# bundle_diff: whether the diff against BASE touches a bundle_path; a diff git
# can't list counts as touching one. --no-renames lists both sides of a move, so a
# file moved out of the app counts.
bundle_diff() {
  local changed f
  changed=$(git diff --name-only --no-renames "$base" --) || return 0
  while IFS= read -r f; do
    [[ -z $f ]] || ! bundle_path "$f" || return 0
  done <<< "$changed"
  return 1
}
budget=0
if [[ $mode != full ]] && bundle_diff; then budget=1; fi
# A slice or quick check whose diff is only Markdown (md_files, those still there)
# runs no typecheck, lint or test but the guards that read Markdown by path
# (md_guards: a plan's or area doc's name in a code comment); Prettier on those files,
# the check-areas lint and the docs budget. A diff git can't list isn't. The help
# site's .mdx pages (md_pattern) count as Markdown: apps/docs builds alone, outside the
# workspace, and its own deploy builds them. A diff that holds one, a deleted one too,
# adds the tests that read the pages (help_guards): their links, the app's words they
# quote and the addresses the app links to.
md_only=0 md_files=() md_guards=(scripts/build/planRefs.test.mjs) md_projects=(--project project:unit) md_tests=""
help_guards=(apps/docs/src/lib/links.test.mjs apps/web/app/lib/app-shell/helpPages.test.ts apps/web/app/lib/app-shell/helpWords.test.ts)
md_pattern='\.md$|^apps/docs/.+\.mdx$'
if [[ $mode != full ]] && md_diff=$(git diff --name-only --no-renames "$base" --) &&
  [[ -n $md_diff ]] && ! grep -qvE "$md_pattern" <<< "$md_diff"; then
  md_only=1
  while IFS= read -r f; do [[ ! -f $f ]] || md_files+=("$f"); done <<< "$md_diff"
  if grep -q '\.mdx$' <<< "$md_diff"; then
    md_guards+=("${help_guards[@]}") md_tests=", the tests that read the help pages"
    md_projects+=(--project server:unit --project web:unit)
  fi
fi
also=""
((budget == 0)) || also=", then the build budget"
files() { pnpm exec vitest list --filesOnly "$@" | awk '/\.test\.[a-z]+$/ {print $NF}' | sort -u; }
# A slice or quick check whose diff, past its Markdown, is only under scripts/
# (scripts_only) runs, of the unit tests, project:unit's (the tests of scripts/; the
# tool adds the tooling tests) and the app and package unit tests related to the diff
# by import (`--changed`): an app module a script imports doesn't make the app's tests
# related, only a test importing a changed file is. script_units: those files. A
# listing that fails runs every unit test and says so.
scripts_only=0 unit_what="every unit test" script_units=""
if [[ $mode != full ]] && ((md_only == 0)) && sc_diff=$(git diff --name-only --no-renames "$base" --) &&
  [[ -n $sc_diff ]] && ! grep -qv -e '\.md$' -e '^scripts/' <<< "$sc_diff"; then
  if files --project project:unit > "$work/script-units" &&
    files "${unit[@]}" --changed "$base" >> "$work/script-units"; then
    scripts_only=1 unit_what="the unit tests of scripts/ and those related to the diff (it changes only scripts/)"
    script_units=$(sort -u "$work/script-units")
  else
    echo "Every unit test: Vitest couldn't list the unit tests of a diff that changes only scripts/" >&2
  fi
fi
# The integration tests related to the diff, narrowed where that is sure. First, a file
# under packages/ whose code is the same as before (same-code.mjs) is left out of the
# diff: code_files is the rest, and `since` what makes Vitest's `--changed` leave it out
# too (changed-files.mjs). Then, of the tests related to code_files:
#   - code_files' only package changes, past Markdown, are i18n catalogs: those the
#     catalogs reach by the module graph (catalog-reach.mjs; `--changed` reaches every
#     service through the catalog indexes);
#   - they change other modules under packages/: those that use one, by the names taken
#     from each index and each changed module (index-reach.mjs).
# Each reader says when it can't be sure; then, or when a listing or reader fails, the
# check runs every test related to code_files and says why. narrowed_int: the tests to run,
# when that isn't just what `--changed` picks (narrowed=1).
narrowed=0 narrowed_int="" narrowed_why="" code_files="" left_note=""
related_what="the integration tests related to the diff"
related_tests() { files --project integration "${since[@]}"; } # what `--changed` picks for the files not left out
leave_out() { # leave_out FILE: Vitest's `--changed` leaves out the paths FILE lists, and the triggers left out
  cat "$1" "$work/trigger-left" > "$1.out"
  export CARETOOK_LEFT_OUT=$1.out
  since=(--changed "$base" --experimental.vcsProvider="$here/changed-files.mjs")
}
# index_verdict: index-reach.mjs's, told which tests Vitest names for the files it can't
# follow (an app, a script, a package.json): those always run.
index_verdict() {
  : > "$work/rest"
  node "$here/index-reach.mjs" --rest <<< "$code_files" > "$work/rest-files" || return
  if grep -qv '\.md$' "$work/rest-files"; then
    grep -vxFf "$work/rest-files" <<< "$diff_files" > "$work/followed" || return
    if ! (leave_out "$work/followed"; related_tests) > "$work/rest"; then
      echo "whole Vitest couldn't list the integration tests related to the files outside the packages' code"
      return
    fi
  fi
  node "$here/index-reach.mjs" "$base" "$work/related" "$work/rest" <<< "$code_files"
}
since=(--changed "$base")
# Vitest's rerun triggers (a package.json, a Vite or Vitest config) make `--changed` pick
# every test. One whose change no test can tell (rerun-triggers.mjs: a package.json's
# scripts, a config's comments, the root config's project include and exclude lists) is
# left out of it; the lists add, as companions, the integration tests they now take in,
# listed with the config as it was (lists_added). Any other trigger keeps every test, and
# says why; trig_kept names those for the digest.
trig_kept="" trig_added=""
: > "$work/trigger-left"
lists_added() { # lists_added CONFIG: the integration tests CONFIG takes in now and didn't at BASE
  local copy code=0
  copy="$(dirname "$1")/.check-base.$$.vitest.${1##*.}"
  git show "$(git merge-base "$base" HEAD):$1" > "$copy" || code=1
  ((code)) || files --config "$copy" --project integration > "$work/int-was" || code=1
  rm -f "$copy"
  ((code)) || files --project integration > "$work/int-now" || code=1
  ((code == 0)) && comm -13 "$work/int-was" "$work/int-now"
}
if [[ $mode != full ]] && ((md_only == 0)) && trig_diff=$(git diff --name-only --no-renames "$base" --) &&
  [[ -n $trig_diff ]]; then
  if trig=$(node "$here/rerun-triggers.mjs" "$base" <<< "$trig_diff"); then
    while read -r trig_verdict f why; do
      [[ -n $trig_verdict ]] || continue
      if [[ $trig_verdict == left && $why == lists ]]; then
        if added=$(lists_added "$f" < /dev/null); then
          trig_added+="$added"$'\n'
          echo "Left out of the related tests: $f (it changes only its projects' include and exclude lists; the $(grep -c . <<< "$added" || true) integration tests they take in run)" >&2
        else
          trig_verdict=kept why="Vitest couldn't list the integration tests its lists took in at ${base:0:7}"
        fi
      elif [[ $trig_verdict == left ]]; then
        echo "Left out of the related tests: $f (it changes only its $why)" >&2
      fi
      if [[ $trig_verdict == left ]]; then
        printf '%s\n' "$f" >> "$work/trigger-left"
      else
        trig_kept+="$f "
        echo "Every test related: $f makes Vitest rerun every test, as $why" >&2
      fi
    done <<< "$trig"
    if [[ -s $work/trigger-left ]]; then : > "$work/none"; leave_out "$work/none"; fi
  else
    echo "Every test related: rerun-triggers.mjs failed (its error is above), so no rerun trigger is left out" >&2
  fi
fi
if [[ $mode != full ]] && ((md_only == 0)) && code_files=$(git diff --name-only --no-renames "$base" --) &&
  grep -q '^packages/' <<< "$code_files"; then
  diff_files=$code_files
  if ! node "$here/same-code.mjs" "$base" <<< "$diff_files" > "$work/same"; then
    echo "Not left out: files that changed only in comments (same-code.mjs failed, its error is above)" >&2
  elif [[ -s $work/same ]]; then
    leave_out "$work/same"
    code_files=$(grep -vxFf "$work/same" <<< "$diff_files" || true)
    left_note=" ($(grep -c . "$work/same") file(s) under packages/ changed only in comments or whitespace, which no test can tell)"
  fi
  reader=""
  if node "$here/catalog-reach.mjs" --probe <<< "$code_files"; then reader=catalog-reach.mjs
  elif node "$here/index-reach.mjs" --probe <<< "$code_files"; then reader=index-reach.mjs; fi
  if [[ -n $reader || -n $left_note ]]; then
    verdict="" related_listed=1
    if ! related_tests > "$work/related"; then
      related_listed=0 verdict="whole Vitest couldn't list the integration tests related to the diff"
    elif [[ $reader == catalog-reach.mjs ]]; then
      verdict=$(node "$here/$reader" "$base" "$work/related" <<< "$code_files") || verdict="whole $reader failed (its error is above)"
    elif [[ $reader == index-reach.mjs ]]; then
      verdict=$(index_verdict) || verdict="whole $reader failed (its error is above)"
    fi
    if [[ $verdict == narrowed* ]]; then
      narrowed=1
      narrowed_int=$(tail -n +2 <<< "$verdict")
      read -r _ kept of <<< "$(head -n 1 <<< "$verdict")"
      if [[ $reader == catalog-reach.mjs ]]; then
        narrowed_why="the integration tests its i18n catalogs reach"
        related_what="of the $of integration tests related to the diff the $kept its i18n catalogs reach by the module graph (narrowed: its only package changes are catalogs and any Markdown)$left_note"
      else
        narrowed_why="the integration tests that use the modules it changes"
        related_what="of the $of integration tests related to the diff the $kept that use the modules it changes (narrowed: an index file, or a module whose change can be told apart, reaches only what is taken from it)$left_note"
      fi
    elif [[ $reader == catalog-reach.mjs ]]; then
      echo "Not narrowed to what the diff's i18n catalogs reach: ${verdict#whole }" >&2
    elif [[ -n $verdict ]]; then
      echo "Not narrowed to the tests that use what the diff changes: ${verdict#whole }" >&2
    fi
    if ((narrowed == 0 && related_listed)) && [[ -n $left_note ]]; then
      narrowed=1 narrowed_int=$(< "$work/related") narrowed_why="the integration tests related to it"
      related_what="the $(grep -c . "$work/related" || true) integration tests related to the diff$left_note"
    fi
  fi
fi
# The unit tests near the diff (unit-pick.mjs), for any diff but one of scripts/ alone.
# unit_list: every unit test; unit_picks: those to run; unit_near=1 when they are picked.
unit_near=0 unit_picks=$script_units unit_list=""
unit_bound=${CARETOOK_CHECK_UNIT_BOUND:-200}
[[ $unit_bound =~ ^[0-9]+$ ]] || unit_bound=200
pick_units() {
  local out dropped
  git diff --name-only --no-renames "$base" -- > "$work/unit-diff" || return
  files "${unit[@]}" "${since[@]}" > "$work/unit-related" || return
  out=$(node "$here/unit-pick.mjs" "$unit_bound" "$work/units" "$work/unit-related" < "$work/unit-diff") || return
  unit_picks=$(awk '$1 == "keep" { print $2 }' <<< "$out")
  [[ -n $unit_picks ]] || return
  dropped=$(grep -c '^drop ' <<< "$out" || true)
  unit_what="the $(grep -c . <<< "$unit_picks") unit tests near the diff or that read files"
  ((dropped == 0)) || unit_what+=" ($dropped more it relates, past the bound of $unit_bound, are left to the landing's CI tier)"
}
if [[ $mode != full ]] && ((md_only == 0)); then
  if files "${unit[@]}" > "$work/units"; then unit_list=$(< "$work/units"); fi
  if ((scripts_only == 0)); then
    if [[ -n $unit_list ]] && pick_units; then unit_near=1
    else
      unit_picks=""
      echo "Every unit test: the ones near the diff couldn't be picked" >&2
    fi
  fi
fi
if ((md_only)); then
  label=Slice; [[ $mode == slice ]] || label=Quick
  echo "$label check against ${base:0:7}: the diff changes only Markdown, so Prettier on its ${#md_files[@]} file(s), the guard tests that read Markdown by path$md_tests, the check-areas lint and the docs budget; no typecheck, lint or other test"
else case $mode in
  slice) echo "Slice check against ${base:0:7}: typecheck, lint, format, $unit_what, $related_what, its companion tests, and the integration and component tests it adds or edits$also" ;;
  quick) echo "Quick check against ${base:0:7}: typecheck, lint, format, $unit_what, $related_what, its companion tests, and the component tests it adds or edits$also" ;;
esac; fi

step() { [[ -z $state ]] || printf '%s\n' "$1" > "$state/step"; }
# clock NAME: time what runs next as NAME. begin STEP [NAME]: STEP starts (and
# names a failure), timed as NAME (default STEP). A failure's renaming of the step
# is a plain `step`.
clock() { lap; timed=$1; timed_at=$(date +%s); }
begin() { step "$1"; clock "${2:-$1}"; }
record() { # record failed|flaky FILE…
  local kind=$1; shift
  [[ -z $state ]] || (($# == 0)) || printf '%s\n' "$@" >> "$state/$kind"
}
flakes() { # flakes STEP REPORT MESSAGES FILE…: files whose rerun passed
  (($# > 3)) || return 0
  local name=$1 json=$2 messages=$3; shift 3
  echo "$name: passed alone, logged as flaky: $*"
  record flaky "$@"
  node "$here/check-failed.mjs" --flaky "$name" "$json" "$messages" "$@" || true
}

# lint_files: ESLint on the whole repo, or in a slice or quick check on the files
# lint-reach.mjs names for the diff; on all of them, saying why, when it can't tell.
lint_files() {
  local targets=(.) why="" diff reach n of f
  if [[ $mode != full ]]; then
    if ! diff=$(git diff --name-only --no-renames "$base" --); then
      why="git couldn't list the diff"
    elif ! reach=$(node "$here/lint-reach.mjs" <<< "$diff"); then
      why="lint-reach.mjs failed (its error is above)"
    elif [[ $reach == "files "* ]]; then
      read -r _ n of <<< "$(head -n 1 <<< "$reach")"
      echo "Linting the $n file(s) the diff changes and the $of that import what they export (CI lints the rest)"
      targets=()
      while IFS= read -r f; do [[ -z $f ]] || targets+=("$f"); done <<< "$(tail -n +2 <<< "$reach")"
      ((${#targets[@]})) || return 0
      # A changed file the config ignores is passed over, as `eslint .` does.
      targets=(--no-warn-ignored "${targets[@]}")
    else
      why=${reach#whole }
    fi
    [[ -z $why ]] || echo "Linting every file: $why"
  fi
  # Type-aware ESLint outgrew 6 GB on every file (about 6.7 GB at its peak), as in ci.yml.
  NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--max-old-space-size=8192" pnpm exec eslint "${targets[@]}"
}

static() {
  begin typecheck typegen
  pnpm typegen
  begin static
  local names=(typecheck lint format) pids=() i code=0 failed=""
  # Every failing package's errors in one run: --no-bail alone still skips the packages
  # that depend on a failed one; --no-sort drops that order (tsc reads sources, not builds).
  # --no-reporter-hide-prefix names each line's package (exec hides it by default).
  pnpm --filter './apps/*' --filter './packages/*' --no-bail --no-sort --no-reporter-hide-prefix \
    exec tsc > "$work/typecheck.log" 2>&1 & pids+=($!)
  lint_files > "$work/lint.log" 2>&1 & pids+=($!)
  # --cache: Prettier's cache in this worktree's node_modules/.cache (about 26 s cold, 2.5 s warm).
  # --write: it fixes the format rather than failing on it (a check is run before a commit),
  # naming what it fixed (--list-different); it still fails on a file it can't parse.
  pnpm exec prettier --write --list-different --cache . > "$work/format.log" 2>&1 & pids+=($!)
  for i in 0 1 2; do
    code=0; wait "${pids[$i]}" || code=$?
    if ((code)) && [[ -z $failed ]]; then failed=${names[$i]}; first=$code; fi
  done
  for i in 0 1 2; do echo "--- ${names[$i]}"; cat "$work/${names[$i]}.log"; done
  if [[ -n $failed ]]; then step "$failed"; echo "$failed failed"; exit "$first"; fi
}

# tests STEP: vitest with $selection (what picks the files), $projects and
# $targets; on a failure, the rerun of the failed files alone. STEP "tests" is a
# mixed run: its failed files name the step.
tests() {
  local name=$1 messages="$work/messages-$1.json" json="$work/first.json" again="$work/again.json" out="$work/out.log" code=0 f
  begin "$name"
  CARETOOK_CHECK_MESSAGES="$messages" \
  pnpm exec vitest run ${selection[@]+"${selection[@]}"} "${projects[@]}" ${targets[@]+"${targets[@]}"} \
    --reporter="$here/check-failed.mjs" --reporter=default --reporter=json --outputFile.json="$json" 2>&1 | tee "$out" || code=$?
  [[ -z $state ]] || node "$here/check-failed.mjs" --slowest "$json" >> "$state/slowest" || true
  ((code)) || return 0
  local failed=() still=() flaky=()
  while IFS= read -r f; do [[ -z $f ]] || failed+=("$f"); done < <(node "$here/check-failed.mjs" "$json")
  if [[ $name == tests ]]; then name=$(node "$here/check-failed.mjs" --step ${failed[@]+"${failed[@]}"}); step "$name"; fi
  if ((${#failed[@]} == 0)); then echo "$name failed with no test file to rerun"; exit "$code"; fi
  if node "$here/check-failed.mjs" --unhandled "$out"; then
    echo "$name: an unhandled error, so no rerun"; record failed "${failed[@]}"; exit "$code"
  fi
  if ((${#failed[@]} > ${CARETOOK_CHECK_RERUN_MAX:-20})); then
    echo "$name: ${#failed[@]} files failed, so no rerun"; record failed "${failed[@]}"; exit "$code"
  fi
  local whole=() rest=()
  while IFS= read -r f; do [[ -z $f ]] || whole+=("$f"); done < <(node "$here/check-failed.mjs" --whole "$messages")
  if ((${#whole[@]})); then
    for f in "${failed[@]}"; do
      [[ " ${whole[*]} " == *" $f "* ]] || rest+=("$f")
    done
    echo "$name: all its tests failed the same way, so no rerun: ${whole[*]}"
    record failed "${whole[@]}"
    ((${#rest[@]})) || exit "$code"
    failed=("${rest[@]}")
  fi
  echo "$name: rerunning the ${#failed[@]} failed file(s) alone: ${failed[*]}"
  local recode=0
  pnpm exec vitest run --no-file-parallelism "${projects[@]}" "${failed[@]}" \
    --reporter=default --reporter=json --outputFile.json="$again" 2>&1 | tee "$out" || recode=$?
  if ((recode == 0)); then
    flakes "$name" "$json" "$messages" "${failed[@]}"
    ((${#whole[@]} == 0)) || exit "$code"
    return 0
  fi
  while IFS= read -r f; do [[ -z $f ]] || still+=("$f"); done < <(node "$here/check-failed.mjs" "$again")
  # A rerun that failed and names no file proves nothing: every file still counts.
  ((${#still[@]})) || still=("${failed[@]}")
  for f in "${failed[@]}"; do
    [[ " ${still[*]} " == *" $f "* ]] || flaky+=("$f")
  done
  record failed "${still[@]}"
  flakes "$name" "$json" "$messages" ${flaky[@]+"${flaky[@]}"}
  echo "$name: failed again: ${still[*]}"
  ((${#whole[@]} == 0)) || exit "$code"
  exit "$recode"
}

selection=() targets=()
if ((md_only)); then
  begin format
  ((${#md_files[@]} == 0)) || pnpm exec prettier --write --list-different "${md_files[@]}"
  projects=("${md_projects[@]}") targets=("${md_guards[@]}")
  tests unit
  begin lint; node scripts/project/check-areas.mjs lint
  begin docs; pnpm docs:budget
  exit 0
fi
static
if [[ $mode == full ]]; then
  projects=(--project '!tooling:browser' --project '!project:tooling' --project '!scan:sweep')
  tests tests
  begin docs; pnpm docs:budget
  begin build; pnpm build:budget
else
  own_int=() own_browser=()
  for f in "$@"; do
    [[ -f $f ]] || continue  # deleted in the diff
    if [[ $f == *.browser.test.tsx ]]; then own_browser+=("$f"); else own_int+=("$f"); fi
  done
  # A slice or quick check adds the tests check-companions.mjs names for the diff
  # against BASE: tests that reach a change by enumeration, which neither its own files
  # nor `--changed` pick. A diff git can't list runs every rule's tests, and says so; a
  # failing reader fails the check. comp_int: the integration companions, for a quick
  # check's second run.
  listed=1 all_int=0 comp_int=() reach=0 reach_list=""
  if changed=$(git diff --name-only --no-renames "$base" --); then
    changed=$code_files
    companions=$(printf '%s\n' "$changed" | node "$here/check-companions.mjs")
  else
    listed=0
    echo "Can't list the diff against $base: running every companion test (check-companions.mjs)" >&2
    companions=$(node "$here/check-companions.mjs" --all)
  fi
  own=" ${own_int[*]-} ${own_browser[*]-} "
  while IFS= read -r f; do
    [[ -n $f && -f $f && $own != *" $f "* ]] || continue
    own+="$f "
    if [[ $f == *.browser.test.tsx ]]; then own_browser+=("$f"); else own_int+=("$f") comp_int+=("$f"); fi
  done <<< "$companions"$'\n'"$trig_added"
  clock count
  # The bound (B-2317): past int_bound related integration tests, bound_related keeps
  # the diff's changed tests, its own and companion files (never dropped), then those
  # nearest the change up to the bound (int-bound.mjs), and names the rest, left to the
  # landing's CI tier. 40 fits the quick aim (300 s): static and unit take about 200 s
  # and an integration file about 1.4 s (.check-times.log, 2026-12). A related list
  # that int-bound.mjs can't read runs whole, and says so.
  int_bound=${CARETOOK_CHECK_INT_BOUND:-40}
  [[ $int_bound =~ ^[0-9]+$ ]] || int_bound=40
  bounded=0
  bound_related() {
    local n out dropped
    n=$(grep -c . <<< "$related" || true)
    ((n > int_bound)) || return 0
    printf '%s\n' "${changed:-}" ${own_int[@]+"${own_int[@]}"} > "$work/keep"
    if ! out=$(node "$here/int-bound.mjs" "$int_bound" "$work/keep" <<< "$related"); then
      echo "Not bounded: int-bound.mjs failed (its error is above), so the check runs all $n related integration tests" >&2
      return 0
    fi
    dropped=$(awk '$1 == "drop" { print $2 }' <<< "$out")
    bounded=$(grep -c . <<< "$dropped" || true)
    ((bounded)) || return 0
    related=$(awk '$1 == "keep" { print $2 }' <<< "$out")
    echo "The diff relates $n integration tests, past the bound of $int_bound (CARETOOK_CHECK_INT_BOUND, sized to the quick aim): the check runs $((n - bounded)) of them, its changed, own and companion tests and those nearest the change, and leaves these $bounded to the landing's CI tier:"
    sed 's/^/  /' <<< "$dropped"
  }
  no_related_list() { echo "Can't list the integration tests related to the diff against $base: running every integration test" >&2; }
  # A slice check runs the integration tests related to the diff (what a quick check's
  # `--changed` picks, through imports) with its own and companion files, in one run,
  # each once. A diff git or Vitest can't list runs every integration test, and says so.
  # A narrowed check's related tests are the ones it kept.
  if [[ $mode == slice ]]; then
    if ((narrowed)) || { ((listed)) && related=$(related_tests); }; then
      ((narrowed == 0)) || related=$narrowed_int
      reach=$(grep -c . <<< "$related" || true) reach_list=$related
      bound_related
      own=" ${own_int[*]-} "
      while IFS= read -r f; do
        [[ -n $f && $own != *" $f "* ]] || continue
        own+="$f "; own_int+=("$f")
      done <<< "$related"
    else
      all_int=1
      no_related_list
    fi
  fi
  # The own component files web:components:ny's include list covers (B-757): those
  # run in the second zone too, the rest in the test zone only. Vitest's file
  # filters match substrings, so only the own files themselves count.
  ny=0
  if ((${#own_browser[@]})); then
    while IFS= read -r f; do
      if [[ " ${own_browser[*]} " == *" $f "* ]]; then ny=1; fi
    done < <(files --project web:components:ny "${own_browser[@]}")
  fi
  # A quick check's integration companions its `--changed` run doesn't name run after it
  # (all of them when that listing fails).
  related="" extra_int=()
  if [[ $mode == quick ]]; then
    if ((narrowed)) || related=$(related_tests); then
      ((narrowed == 0)) || related=$narrowed_int
      reach=$(grep -c . <<< "$related" || true) reach_list=$related
      bound_related
      for f in ${comp_int[@]+"${comp_int[@]}"}; do
        [[ $'\n'"$related"$'\n' == *$'\n'"$f"$'\n'* ]] || extra_int+=("$f")
      done
    else
      related="" all_int=1
      no_related_list
    fi
  fi
  all_list=$(files --project '!tooling:browser' --project '!project:tooling' --project '!scan:sweep')
  all=$(grep -c . <<< "$all_list" || true)
  # A diff that reaches half the integration tests or more through what it imports (a
  # shared module or index, as the data models' or the errors') runs them all, past a
  # quick check's usual time: say so, and name the changed modules those tests reach by
  # the module graph (up to five; none when it can't be sure). A rerun trigger kept is
  # the cause instead, and is named.
  int_all=$(grep -c '\.int\.test\.ts$' <<< "$all_list" || true)
  if ((all_int == 0 && bounded == 0 && int_all > 0 && reach * 2 >= int_all)); then
    if [[ -n $trig_kept ]]; then
      echo "The diff reaches $reach of the $int_all integration tests: ${trig_kept% } makes Vitest rerun every test (vitest.config.ts's forceRerunTriggers), so the integration step runs long"
    else
      printf '%s\n' "$reach_list" > "$work/reach-list"
      shared=$(grep -E '^(apps|packages)/.*\.[cm]?[jt]sx?$' <<< "${changed:-}" | grep -vE '\.test\.[a-z]+$' |
        node "$here/rerun-triggers.mjs" --reached "$work/reach-list" | head -n 5 | paste -sd ' ' - || true)
      echo "The diff reaches $reach of the $int_all integration tests through what it changes${shared:+ ($shared)}: a shared module reaches most of them, so the integration step runs long"
    fi
  fi
  run=$( { if ((scripts_only || unit_near)); then printf '%s\n' "$unit_picks"; else printf '%s\n' "$unit_list"; fi
           if [[ $mode == quick ]]; then printf '%s\n' "$related"; fi
           if ((all_int)); then files --project integration; fi
           printf '%s\n' ${own_int[@]+"${own_int[@]}"} ${own_browser[@]+"${own_browser[@]}"}; } | sort -u | grep -c . || true)
  [[ -z ${RISA_CHECK_COUNTS:-} ]] || echo "$run $all" > "$RISA_CHECK_COUNTS"
  what="$unit_what, and the integration and component tests the diff adds or edits"
  if ((all_int)); then
    what+=", plus every integration test (the diff couldn't be listed)"
  elif ((narrowed)); then
    what+=", plus its companion tests and $narrowed_why"
  else
    what+=", plus its companion tests and the integration tests related to it"
  fi
  echo "$mode check: $run of $all test files ($what)"
  projects=("${unit[@]}")
  if ((scripts_only || unit_near)); then
    while IFS= read -r f; do [[ -z $f ]] || targets+=("$f"); done <<< "$unit_picks"
  fi
  tests unit
  targets=()
  projects=(--project integration)
  if [[ $mode == quick ]] && ((all_int)); then
    tests integration
  elif [[ $mode == quick ]]; then
    # A narrowed or bounded check runs its kept related tests by name, with the companions.
    if ((narrowed || bounded)); then
      while IFS= read -r f; do [[ -z $f ]] || extra_int+=("$f"); done <<< "$related"
    else
      selection=("${since[@]}" --passWithNoTests)
      tests integration
      selection=()
    fi
    if ((${#extra_int[@]})); then
      targets=("${extra_int[@]}")
      tests integration
      targets=()
    fi
  elif ((all_int)); then
    tests integration
  elif ((${#own_int[@]})); then
    targets=("${own_int[@]}")
    tests integration
    targets=()
  fi
  if ((${#own_browser[@]})); then
    projects=(--project web:components --project ui:components) targets=("${own_browser[@]}")
    ((ny == 0)) || projects+=(--project web:components:ny)
    # The browser lease's wait is bounded well inside the check's own limit: a
    # full run elsewhere holds a slot for its whole length, and waiting it out
    # silently ran a slice check into that limit (apps/web/test/browserLease.ts).
    export CARETOOK_BROWSER_LEASE_WAIT=${CARETOOK_BROWSER_LEASE_WAIT:-300}
    tests components
    targets=()
  fi
  begin lint; node scripts/project/check-areas.mjs lint
  begin docs; pnpm docs:budget
  if ((budget)); then
    begin build; pnpm build:budget
  else
    echo "No build budget: the diff touches nothing the web client's bundle is built from"
  fi
fi
exit 0
