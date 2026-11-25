#!/usr/bin/env bash
set -Eeuo pipefail

mode=${1:-}
release=${2:-}
[[ $mode == rehearse || $mode == publish ]]
[[ $release =~ ^[0-9a-f]{12}$ ]]
image="karimi:$release"
host=karimi.davemusau.co.ke
old=karimi-production
olddata=/var/lib/karimi/production
rehearsal_data="/var/lib/karimi/rehearsal-$release"
rehearsal_backup="/var/backups/karimi/rehearsal-$release"
newdata="/var/lib/karimi/production-$release"
newport=4296
uid=19934
available="/etc/nginx/sites-available/$host"
preflight="/var/backups/karimi/ops-$release"
marker="$rehearsal_backup/passed"
test "$(docker inspect -f '{{ .State.Running }}' "$old")" = true
test "$(docker inspect -f '{{ index .Config.Labels "com.karimi.release" }}' "$old")" = 2129141314d4
test "$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/lib/karimi"}}{{.Source}}{{end}}{{end}}' "$old")" = "$olddata"
test "$(readlink "/etc/nginx/sites-enabled/$host")" = "$available"
test "$(grep -Fc 'proxy_pass http://127.0.0.1:4294;' "$available")" = 1
test -z "$(ss -ltnH sport = :4296)"
owner_email=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$old" | sed -n 's/^KARIMI_OWNER_EMAIL=//p')
[[ $owner_email =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]]
image_id=$(docker image inspect -f '{{.Id}}' "$image")

start_karimi() {
    local name=$1 data=$2 network=karimi-production
    if [[ $name == karimi-ops-rehearsal ]]; then network=karimi-staging; fi
    docker run -d --name "$name" --label "com.karimi.release=$release" --network "$network" \
      --publish "127.0.0.1:$newport:3000" --user "$uid:$uid" --read-only --tmpfs /tmp:rw,nosuid,noexec,size=16m \
      --cap-drop ALL --security-opt no-new-privileges --memory 256m --cpus 0.5 --pids-limit 128 \
      --mount "type=bind,src=$data,dst=/var/lib/karimi" --env "KARIMI_SITE_ORIGIN=https://$host" \
      --env "KARIMI_OWNER_EMAIL=$owner_email" --env "KARIMI_RELEASE=$release" "$image" >/dev/null
}

wait_for_release() {
    local scheme=$1 port=$2 result attempt
    local -a location
    if [[ $scheme == https ]]; then
        location=(--resolve "$host:443:127.0.0.1" "https://$host/")
    else
        location=(-H "Host: $host" "http://127.0.0.1:$port/")
    fi
    for attempt in $(seq 1 25); do
        if result=$(curl -fsS -i --max-time 3 "${location[@]}" 2>/dev/null) &&
           grep -Fi "X-Karimi-Release: $release" <<<"$result" >/dev/null &&
           grep -F '<title>Karimi Styles' <<<"$result" >/dev/null; then return; fi
        sleep 1
    done
    printf '%s\n' "Karimi release $release did not become ready." >&2
    return 1
}

verify_copied_records() {
    local from=$1 to=$2
    docker run --rm -i --network none --read-only --user "$uid:$uid" \
      --mount "type=bind,src=$from,dst=/before,readonly" --mount "type=bind,src=$to,dst=/after,readonly" \
      "$image" node --input-type=module - <<'NODE'
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
const before = new DatabaseSync('/before/atelier.sqlite',{readOnly:true});
const after = new DatabaseSync('/after/atelier.sqlite',{readOnly:true});
assert.equal(after.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
assert.equal(after.prepare('PRAGMA user_version').get().user_version,3);
for (const {name} of before.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) {
  const columns = before.prepare('PRAGMA table_info('+name+')').all()
    .map(({name}) => name).filter(column => name!=='enquiries' || column!=='client_key').join(',');
  const sql = 'SELECT '+columns+' FROM '+name+' ORDER BY rowid';
  assert.equal(JSON.stringify(after.prepare(sql).all())===JSON.stringify(before.prepare(sql).all()),true,'Preserve '+name);
}
const migrated = after.prepare("SELECT token_digest FROM enquiry_client_links WHERE enquiry_id=? AND source='legacy' AND revoked_at IS NULL");
for (const {id,client_key} of before.prepare('SELECT id,client_key FROM enquiries').all()) {
  if (!/^[a-f0-9]{48}$/.test(client_key)) continue;
  assert.equal(migrated.get(id)?.token_digest===createHash('sha256').update(client_key).digest('hex'),true,'Preserve legacy link');
}
assert.equal(after.prepare("SELECT COUNT(*) AS count FROM enquiries WHERE length(client_key)=48").get().count,0);
const authBefore = new DatabaseSync('/before/studio-auth.sqlite',{readOnly:true});
const authAfter = new DatabaseSync('/after/studio-auth.sqlite',{readOnly:true});
assert.equal(authAfter.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
const owner = 'SELECT * FROM studio_owner WHERE singleton=1';
assert.equal(JSON.stringify(authAfter.prepare(owner).get())===JSON.stringify(authBefore.prepare(owner).get()),true,'Preserve owner');
console.log('Database integrity, business records, legacy links and owner matched.');
NODE
}

verify_private_routes() {
    local url="http://127.0.0.1:$newport"
    curl -fsS --max-time 5 -i -H "Host: $host" "$url/studio/signin" | grep -Fi 'Referrer-Policy: same-origin' >/dev/null
    test "$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' -H "Host: $host" "$url/api/studio")" = 403
}

if [[ $mode == rehearse ]]; then
    sudo -n test ! -e "$rehearsal_data"
    sudo -n test ! -e "$rehearsal_backup"
    ! docker container inspect karimi-ops-rehearsal >/dev/null 2>&1
    sudo -n install -d -o "$uid" -g "$uid" -m 0700 "$rehearsal_backup" "$rehearsal_data"
    docker run --rm -i --network none --read-only --user "$uid:$uid" \
      --mount "type=bind,src=$olddata,dst=/source,readonly" --mount "type=bind,src=$rehearsal_backup,dst=/snapshot" \
      "$image" node --input-type=module - <<'NODE'
import { DatabaseSync, backup } from 'node:sqlite';
for (const file of ['atelier.sqlite','studio-auth.sqlite']) {
  const source = new DatabaseSync('/source/'+file,{readOnly:true});
  await backup(source,'/snapshot/'+file);
  source.close();
}
NODE
    sudo -n cp -a -- "$rehearsal_backup/." "$rehearsal_data/"
    start_karimi karimi-ops-rehearsal "$rehearsal_data"
    trap 'docker rm -f karimi-ops-rehearsal >/dev/null' EXIT
    wait_for_release http "$newport"
    verify_private_routes
    verify_copied_records "$rehearsal_backup" "$rehearsal_data"
    printf '%s\n' "$image_id" | sudo -n tee "$marker" >/dev/null
    printf 'Karimi %s rehearsal passed.\n' "$release"
    exit
fi

test "$(sudo -n cat "$marker")" = "$image_id"
sudo -n test ! -e "$newdata"
sudo -n test ! -e "$preflight"
! docker container inspect karimi-ops-rehearsal >/dev/null 2>&1
archive_container="karimi-production-before-$release"
! docker container inspect "$archive_container" >/dev/null 2>&1
check_neighbour() {
    curl -sS --max-time 8 --resolve "$1:443:127.0.0.1" -o /dev/null -w '%{http_code}' "https://$1/"
}
main_status=$(check_neighbour davemusau.co.ke)
country_status=$(check_neighbour country.mazaoyako.co.ke)
sudo -n install -d -m 0700 "$preflight"
sudo -n cp -a -- "$available" "$preflight/nginx.conf"
sudo -n install -d -o "$uid" -g "$uid" -m 0700 "$newdata"
gated=$(mktemp)
open=$(mktemp)
trap 'rm -f -- "$gated" "$open"' EXIT
sed 's|proxy_pass http://127.0.0.1:4294;|proxy_pass http://127.0.0.1:4296;|' "$available" > "$open"
awk '/proxy_pass http:\/\/127\.0\.0\.1:4296;/ { print "        if ($request_method !~ \"^(GET|HEAD)$\") { return 503; }" } { print }' "$open" > "$gated"

reload_config() {
    local next="$available.ops-$release-next"
    sudo -n install -m 0644 "$1" "$next"
    sudo -n mv -T -- "$next" "$available"
    sudo -n nginx -t
    sudo -n systemctl reload nginx
}

rollback() {
    local failure=$?
    trap - ERR
    set +e
    if test "$(docker inspect -f '{{ index .Config.Labels "com.karimi.release" }}' "$old" 2>/dev/null)" = "$release"; then
        docker stop --time 15 "$old" >/dev/null
        docker rename "$old" "karimi-production-failed-$release"
    fi
    if docker container inspect "$archive_container" >/dev/null 2>&1; then
        docker rename "$archive_container" "$old"
    fi
    docker start "$old" >/dev/null
    reload_config "$preflight/nginx.conf"
    printf 'Restored the previous Karimi container and virtual host.\n' >&2
    exit "$failure"
}

trap rollback ERR
docker stop --time 20 "$old" >/dev/null
sudo -n cp -a -- "$olddata/." "$newdata/"
docker rename "$old" "$archive_container"
start_karimi "$old" "$newdata"
wait_for_release http "$newport"
verify_copied_records "$olddata" "$newdata"
verify_private_routes
reload_config "$gated"
wait_for_release https 443
for attempt in $(seq 1 15); do
    response=$(curl -sS --max-time 4 --resolve "$host:443:127.0.0.1" -X POST -o /dev/null -w '%{http_code}' "https://$host/api/health")
    if [[ $response == 503 ]]; then break; fi
    sleep 1
done
test "$response" = 503
test "$(check_neighbour davemusau.co.ke)" = "$main_status"
test "$(check_neighbour country.mazaoyako.co.ke)" = "$country_status"
docker update --restart unless-stopped "$old" >/dev/null

# The database copy becomes authoritative as soon as writes are allowed.
keep_current_data() {
    local failure=$?
    trap - ERR
    reload_config "$gated"
    printf 'Karimi is in read-only mode with the new production data.\n' >&2
    exit "$failure"
}
trap keep_current_data ERR
reload_config "$open"
wait_for_release https 443
for attempt in $(seq 1 15); do
    response=$(curl -sS --max-time 4 --resolve "$host:443:127.0.0.1" -X POST -o /dev/null -w '%{http_code}' "https://$host/api/studio/projects")
    if [[ $response == 403 ]]; then break; fi
    sleep 1
done
test "$response" = 403
trap - ERR
printf 'Karimi %s is serving HTTPS on port %s. Prior data and image are preserved.\n' "$release" "$newport"
