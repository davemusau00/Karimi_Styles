#!/usr/bin/env bash
set -euo pipefail

rev=${1:-}
email=${2:-}
[[ $rev =~ ^[0-9a-f]{12}$ ]]
[[ $email =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]]
test "$(docker inspect -f '{{ index .Config.Labels "com.karimi.release" }}' karimi-staging)" = "$rev"
test -z "$(ss -ltnH sport = :4294)"
test -z "$(getent passwd 19934 || true)"
test ! -e /var/lib/karimi/production
! docker container inspect karimi-production >/dev/null 2>&1
! docker network inspect karimi-production >/dev/null 2>&1
sudo -n install -d -m 0700 -o 19934 -g 19934 /var/lib/karimi/production
docker network create --label com.karimi.environment=production karimi-production
docker run -d --name karimi-production --label "com.karimi.release=$rev" --network karimi-production \
  --publish 127.0.0.1:4294:3000 --user 19934:19934 --read-only --tmpfs /tmp:rw,nosuid,noexec,size=16m \
  --cap-drop ALL --security-opt no-new-privileges --memory 256m --cpus 0.5 --pids-limit 128 \
  --restart unless-stopped --mount type=bind,src=/var/lib/karimi/production,dst=/var/lib/karimi \
  --env KARIMI_SITE_ORIGIN=https://karimi.davemusau.co.ke \
  --env "KARIMI_OWNER_EMAIL=$email" --env "KARIMI_RELEASE=$rev" "karimi:$rev"

host='Host: karimi.davemusau.co.ke'
for check in $(seq 1 20); do
  if curl -fsS --max-time 2 -H "$host" http://127.0.0.1:4294/api/health; then break; fi
  if test "$check" -eq 20; then docker logs --tail 12 karimi-production; exit 1; fi
  sleep 1
done
printf '\nKarimi release %s is ready for owner setup on loopback.\n' "$rev"
test "$(curl -sS -o /dev/null -w '%{http_code}' -H "$host" http://127.0.0.1:4294/studio/signin)" = 503
test "$(curl -sS -o /dev/null -w '%{http_code}' -H "$host" http://127.0.0.1:4294/api/studio)" = 403
