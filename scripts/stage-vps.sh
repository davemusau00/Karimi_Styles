#!/usr/bin/env bash
set -euo pipefail

sha=${1:-}
[[ $sha =~ ^[0-9a-f]{64}$ ]]
rev=${sha:0:12}
archive="$HOME/.karimi-$rev.tar"
release="/srv/karimi/staging/releases/$rev"
test ! -e "$release"
test ! -e /var/lib/karimi/staging
test -z "$(ss -ltnH sport = :4293)"
test -z "$(getent passwd 19933 || true)"
! docker container inspect karimi-staging >/dev/null 2>&1
! docker network inspect karimi-staging >/dev/null 2>&1
printf '%s  %s\n' "$sha" "$archive" | sha256sum -c
sudo -n install -d -m 0750 -o "$(id -un)" -g "$(id -gn)" "$release"
sudo -n install -d -m 0700 -o 19933 -g 19933 /var/lib/karimi/staging
tar -xf "$archive" -C "$release"
docker build --pull=false --network=none --build-arg NODE_IMAGE=node:22.18.0-alpine3.22 -t "karimi:$rev" "$release"
docker network create --label com.karimi.environment=staging karimi-staging
docker run -d --name karimi-staging --label "com.karimi.release=$rev" --network karimi-staging \
  --publish 127.0.0.1:4293:3000 --user 19933:19933 --read-only --tmpfs /tmp:rw,nosuid,noexec,size=16m \
  --cap-drop ALL --security-opt no-new-privileges --memory 256m --cpus 0.5 --pids-limit 128 \
  --mount type=bind,src=/var/lib/karimi/staging,dst=/var/lib/karimi \
  --env KARIMI_SITE_ORIGIN=https://karimi.davemusau.co.ke \
  --env KARIMI_OWNER_EMAIL=owner@fixture.test --env "KARIMI_RELEASE=$rev" "karimi:$rev"

host='Host: karimi.davemusau.co.ke'
for check in $(seq 1 20); do
  if curl -fsS --max-time 2 -H "$host" http://127.0.0.1:4293/api/health; then break; fi
  if test "$check" -eq 20; then docker logs --tail 12 karimi-staging; exit 1; fi
  sleep 1
done
printf '\nStaging release %s\n' "$rev"
curl -fsS --max-time 5 -D - -H "$host" http://127.0.0.1:4293/ | awk 'tolower($0) ~ /^x-karimi-release:/ || /<title>/'
test "$(curl -sS -o /dev/null -w '%{http_code}' -H "$host" -H 'oai-authenticated-user-id: forged' \
  -H 'oai-authenticated-user-email: owner@fixture.test' http://127.0.0.1:4293/api/studio)" = 403
