#!/usr/bin/env bash
# The web-built service (risa.json services.web-built): the web target built for
# production and served by react-router-serve, for judging the app's speed by hand
# (web-phone's Vite dev server is several times slower).
#
#   web-built.sh build   build the checkout's code into the slot not being served:
#                        the service's preflight, so after a landing the running
#                        server keeps its files while the next build is made
#   web-built.sh serve   serve the slot built from the checkout's code, building it
#                        first when neither slot is: the service's command (a
#                        `risa service restart`, a crash, a login)
#
# Two slots, apps/web/build/web-built-a and -b (WEB_BUILD_DIR), each stamped in
# .code with the code it was built from (HEAD and a hash of uncommitted changes);
# apps/web/build/web-built.served names the slot served.
#
# The service's env gives APP_URL and BETTER_AUTH_URL (its origin) and
# VITE_CACHE_DIR. The origin may carry its own port, so the browser reaches
# PowerSync on POWERSYNC_PUBLIC_PORT (8443) of the origin's host. With no origin
# it is local: http://127.0.0.1:$PORT, and the .env's PowerSync URL.
set -euo pipefail

mode=${1:-}
[[ $mode == build || $mode == serve ]] || {
  echo "usage: web-built.sh build|serve" >&2
  exit 2
}
cd "$(git rev-parse --show-toplevel)"
key="$(git rev-parse HEAD) $(git diff HEAD | git hash-object --stdin)"
builds=apps/web/build
mkdir -p "$builds"
served=$(cat "$builds/web-built.served" 2> /dev/null || echo b)
other() { if [[ $1 == a ]]; then echo b; else echo a; fi; }
stamp() { cat "$builds/web-built-$1/.code" 2> /dev/null || true; }

if [[ -n ${APP_URL:-} ]]; then
  VITE_POWERSYNC_URL="$(sed -E 's#^([a-z]+://[^/:]+).*#\1#' <<< "$APP_URL"):${POWERSYNC_PUBLIC_PORT:-8443}"
  export VITE_POWERSYNC_URL
fi

build() {
  local out=$builds/web-built-$1 t0=$SECONDS
  rm -f "$out/.code"
  echo "web-built: building ${key%% *} into $out"
  (cd apps/web && WEB_BUILD_DIR=build/web-built-$1 pnpm -s build)
  printf '%s\n' "$key" > "$out/.code"
  echo "web-built: built in $((SECONDS - t0)) s"
}

slot=
for s in "$served" "$(other "$served")"; do
  if [[ $(stamp "$s") == "$key" ]]; then
    slot=$s
    break
  fi
done

if [[ $mode == build ]]; then
  if [[ -n $slot ]]; then echo "web-built: slot $slot is already built from ${key%% *}"; else build "$(other "$served")"; fi
  exit 0
fi

if [[ -z $slot ]]; then
  slot=$(other "$served")
  build "$slot"
fi
echo "$slot" > "$builds/web-built.served"
export APP_URL=${APP_URL:-http://127.0.0.1:$PORT}
export BETTER_AUTH_URL=${BETTER_AUTH_URL:-$APP_URL}
cd apps/web
echo "web-built: serving slot $slot on port $PORT"
# As serve.sh --built: react-router-serve loads no .env files, so node does, and
# host-headers.mjs adds the host's headers to the files it serves itself.
HOST=127.0.0.1 NODE_ENV=production exec node \
  --env-file-if-exists=.env --env-file-if-exists=../../packages/data/.env \
  --import ../../scripts/project/host-headers.mjs \
  node_modules/@react-router/serve/bin.cjs "build/web-built-$slot/server/index.js"
