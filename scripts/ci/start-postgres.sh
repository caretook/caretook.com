#!/usr/bin/env bash
# CI's throwaway Postgres for an integration shard, on port 5435, its password
# $CI_PG_PASSWORD. A step rather than a job's `services:`, whose one registry could refuse
# it: each shard pulls the image, and AWS's public mirror stopped a run's third pull
# ("Data limit exceeded", B-4689), as Docker Hub does a runner's anonymous ones (429). So it
# asks each registry in turn, twice over. The digest makes every copy the same image.
set -euo pipefail

image=postgres:18.7-alpine
digest=sha256:8b91ad9fee480dd9c050dd82285299bd6922db2a7cf19afb00fdb936ec561ce5
registries=(mirror.gcr.io/library public.ecr.aws/docker/library docker.io/library)

pull() { # sets ref to the first copy a registry gives
  local round registry
  for round in 1 2; do
    for registry in "${registries[@]}"; do
      ref=$registry/$image@$digest
      if docker pull --quiet "$ref"; then return 0; fi
      echo "::warning::$registry gave no $image (round $round)"
    done
    sleep "${CI_PG_RETRY_SLEEP:-10}"
  done
  echo "No registry gave $image" >&2
  return 1
}

pull
docker run --detach --name ci-postgres --publish 5435:5432 \
  --env POSTGRES_USER=caretook --env POSTGRES_DB=caretook --env POSTGRES_PASSWORD="$CI_PG_PASSWORD" "$ref"
# Over TCP: the image's own first start, to set itself up, listens on the socket alone.
for _ in $(seq 1 60); do
  if docker exec ci-postgres pg_isready -h 127.0.0.1 -U caretook -d caretook; then exit 0; fi
  sleep "${CI_PG_READY_SLEEP:-1}"
done
docker logs --tail 50 ci-postgres
exit 1
