# shellcheck shell=bash
# Sourced by check-body.sh and land-prepare.sh: when they run the bundle budget.
# bundle_path PATH: whether a change to PATH can change the web client's bundle, or what the budget allows it:
# the app and its packages, what apps/web/vite.config.ts takes from scripts/build, and the budget's own files.
bundle_path() {
  case $1 in
    apps/web/* | packages/* | package.json | */package.json | pnpm-lock.yaml | pnpm-workspace.yaml) return 0 ;;
    scripts/build/awakeWorker.mjs | scripts/build/chunks.mjs | scripts/build/manifest.mjs) return 0 ;;
    scripts/build/budget.json | scripts/build/budget.mjs | scripts/build/check.mjs) return 0 ;;
  esac
  return 1
}
