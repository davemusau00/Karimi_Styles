#!/usr/bin/env bash
set -Eeuo pipefail

mode=${1:-}
release=${2:-}
[[ $mode == rehearse || $mode == publish ]]
[[ $release =~ ^[0-9a-f]{12}$ ]]
image="karimi:$release"
host=karimi.davemusau.co.ke
old=karimi-production
previous=d9c02ff94c81
olddata="/var/lib/karimi/production-$previous"
oldport=4296
rehearsal_data="/var/lib/karimi/rehearsal-$release"
rehearsal_backup="/var/backups/karimi/rehearsal-$release"
newdata="/var/lib/karimi/production-$release"
newport=4297
uid=19934
available="/etc/nginx/sites-available/$host"
preflight="/var/backups/karimi/ops-$release"
marker="$rehearsal_backup/passed"
test "$(docker inspect -f '{{ .State.Running }}' "$old")" = true
test "$(docker inspect -f '{{ index .Config.Labels "com.karimi.release" }}' "$old")" = "$previous"
test "$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/lib/karimi"}}{{.Source}}{{end}}{{end}}' "$old")" = "$olddata"
test "$(readlink "/etc/nginx/sites-enabled/$host")" = "$available"
test "$(grep -Fc "proxy_pass http://127.0.0.1:$oldport;" "$available")" = 1
test -z "$(ss -ltnH sport = :$newport)"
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
    local scheme=$1 port=$2 expected=${3:-$release} result attempt
    local -a location
    if [[ $scheme == https ]]; then
        location=(--resolve "$host:443:127.0.0.1" "https://$host/")
    else
        location=(-H "Host: $host" "http://127.0.0.1:$port/")
    fi
    for attempt in $(seq 1 25); do
        if result=$(curl -fsS -i --max-time 3 "${location[@]}" 2>/dev/null) &&
           grep -Fi "X-Karimi-Release: $expected" <<<"$result" >/dev/null &&
           grep -F '<title>Karimi Styles' <<<"$result" >/dev/null; then return; fi
        sleep 1
    done
    printf '%s\n' "Karimi release $expected did not become ready." >&2
    return 1
}

verify_copied_records() {
    local from=$1 to=$2 started_at=$3
    docker run --rm -i --network none --read-only --user "$uid:$uid" \
      --env "MIGRATION_STARTED_AT=$started_at" \
      --mount "type=bind,src=$from,dst=/before,readonly" --mount "type=bind,src=$to,dst=/after,readonly" \
      "$image" node --input-type=module - <<'NODE'
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
const before = new DatabaseSync('/before/atelier.sqlite',{readOnly:true});
const after = new DatabaseSync('/after/atelier.sqlite',{readOnly:true});
assert.equal(before.prepare('PRAGMA user_version').get().user_version,3);
assert.equal(after.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
assert.equal(after.prepare('PRAGMA foreign_key_check').all().length,0);
assert.equal(after.prepare('PRAGMA user_version').get().user_version,4);
assert.equal(after.prepare('SELECT COUNT(*) AS count FROM commission_cancellation_resolutions').get().count,0);
for (const {name} of before.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) {
  if (name==='bookings') continue;
  const sql = 'SELECT * FROM '+name+' ORDER BY rowid';
  assert.equal(JSON.stringify(after.prepare(sql).all())===JSON.stringify(before.prepare(sql).all()),true,'Preserve '+name);
}
const startedAt = Date.parse(process.env.MIGRATION_STARTED_AT);
assert.ok(Number.isFinite(startedAt));
const now = Date.now();
const minute = (time) => Math.floor(time/60000)*60000;
const delivered = new Set(before.prepare("SELECT enquiry_id FROM commission_summary WHERE status='delivered'").all()
  .map(({enquiry_id}) => enquiry_id));
const oldBookings = before.prepare('SELECT * FROM bookings ORDER BY id').all();
const newBookings = after.prepare('SELECT * FROM bookings ORDER BY id').all();
assert.equal(oldBookings.length,newBookings.length,'Preserve bookings');
let released = 0;
for (const [index,old] of oldBookings.entries()) {
  const next = newBookings[index];
  const slot = Date.parse(old.day+'T00:00:00+03:00')+old.start*60000;
  const wasDeliveredBooking = old.status==='booked' && delivered.has(old.enquiry_id);
  if (JSON.stringify(old)===JSON.stringify(next)) {
    assert.ok(!wasDeliveredBooking || slot<minute(now),'Release existing future fitting');
    continue;
  }
  const {updated,status,...fields} = next;
  const applied = Date.parse(updated);
  assert.ok(wasDeliveredBooking && status==='cancelled' && applied>=startedAt && applied<=now &&
    slot>=minute(applied),'Only eligible fittings may be released');
  for (const [field,value] of Object.entries(fields)) assert.equal(value===old[field],true,'Preserve booking '+field);
  released++;
}
const authBefore = new DatabaseSync('/before/studio-auth.sqlite',{readOnly:true});
const authAfter = new DatabaseSync('/after/studio-auth.sqlite',{readOnly:true});
assert.equal(authAfter.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
for (const {name} of authBefore.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all()) {
  const sql = 'SELECT * FROM '+name+' ORDER BY rowid';
  assert.equal(JSON.stringify(authAfter.prepare(sql).all())===JSON.stringify(authBefore.prepare(sql).all()),true,'Preserve '+name);
}
const digest = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
assert.equal(digest('/before/client-link.key')===digest('/after/client-link.key'),true,'Preserve client link key');
const mediaFiles = (dir) => readdirSync(dir).filter((name) => /^upload-[a-f0-9]{32}$/.test(name)).sort();
const media = mediaFiles('/before/media');
assert.equal(JSON.stringify(media)===JSON.stringify(mediaFiles('/after/media')),true,'Preserve uploaded media set');
for (const name of media) {
  assert.equal(digest('/before/media/'+name)===digest('/after/media/'+name),true,'Preserve uploaded media bytes');
}
console.log('Database integrity, business records, Studio sessions, client links and media verified.');
console.log('Future fittings released by migration: '+released);
NODE
}

verify_routes() {
    local scheme=$1 path response sitemap look base
    local -a opts
    if [[ $scheme == https ]]; then
        opts=(--resolve "$host:443:127.0.0.1")
        base="https://$host"
    else
        opts=(-H "Host: $host")
        base="http://127.0.0.1:$newport"
    fi
    for path in /studio /client /studio/signin; do
        response=$(curl -fsS --max-time 6 -i "${opts[@]}" "$base$path")
        grep -Fi 'X-Robots-Tag: noindex' <<<"$response" >/dev/null
        if [[ $path == /studio/signin ]]; then
            grep -Fi 'Referrer-Policy: same-origin' <<<"$response" >/dev/null
            grep -F 'current-password' <<<"$response" >/dev/null
        fi
    done
    test "$(curl -sS --max-time 6 -o /dev/null -w '%{http_code}' "${opts[@]}" "$base/api/studio")" = 403
    test "$(curl -sS --max-time 6 -o /dev/null -w '%{http_code}' "${opts[@]}" "$base/api/client")" = 404
    response=$(curl -fsS --max-time 6 "${opts[@]}" "$base/api/health")
    grep -F '"status":"ready"' <<<"$response" >/dev/null
    response=$(curl -fsS --max-time 6 "${opts[@]}" "$base/robots.txt")
    grep -F "Sitemap: https://$host/sitemap.xml" <<<"$response" >/dev/null
    sitemap=$(curl -fsS --max-time 6 "${opts[@]}" "$base/sitemap.xml")
    grep -F "<loc>https://$host/</loc>" <<<"$sitemap" >/dev/null
    grep -F "<loc>https://$host/collections/atelier</loc>" <<<"$sitemap" >/dev/null
    if grep -E '/(studio|client|api)(/|<)' <<<"$sitemap" >/dev/null; then return 1; fi
    response=$(curl -fsS --max-time 6 "${opts[@]}" "$base/collections/atelier")
    grep -F "rel=\"canonical\" href=\"https://$host/collections/atelier\"" <<<"$response" >/dev/null
    look=$(sed -nE 's|.*<loc>https://[^/]+(/looks/[a-z0-9-]+)</loc>.*|\1|;T;p;q' <<<"$sitemap")
    if [[ -n $look ]]; then
        response=$(curl -fsS --max-time 6 "${opts[@]}" "$base$look")
        grep -F "rel=\"canonical\" href=\"https://$host$look\"" <<<"$response" >/dev/null
    fi
}

if [[ $mode == rehearse ]]; then
    sudo -n test ! -e "$rehearsal_data"
    sudo -n test ! -e "$rehearsal_backup"
    ! docker container inspect karimi-ops-rehearsal >/dev/null 2>&1
    sudo -n install -d -o "$uid" -g "$uid" -m 0700 "$rehearsal_backup" "$rehearsal_data"
    docker run --rm -i --network none --read-only --user "$uid:$uid" \
      --mount "type=bind,src=$olddata,dst=/source,readonly" --mount "type=bind,src=$rehearsal_backup,dst=/snapshot" \
      "$image" node --input-type=module - <<'NODE'
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { DatabaseSync, backup } from 'node:sqlite';
for (const file of ['atelier.sqlite','studio-auth.sqlite']) {
  const source = new DatabaseSync('/source/'+file,{readOnly:true});
  await backup(source,'/snapshot/'+file);
  source.close();
}
await copyFile('/source/client-link.key','/snapshot/client-link.key');
await mkdir('/snapshot/media',{mode:0o700});
for (const file of await readdir('/source/media',{withFileTypes:true})) {
  if (file.isFile() && /^upload-[a-f0-9]{32}$/.test(file.name)) {
    await copyFile('/source/media/'+file.name,'/snapshot/media/'+file.name);
  }
}
NODE
    sudo -n cp -a -- "$rehearsal_backup/." "$rehearsal_data/"
    migration_started_at=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
    start_karimi karimi-ops-rehearsal "$rehearsal_data"
    trap 'docker rm -f karimi-ops-rehearsal >/dev/null' EXIT
    wait_for_release http "$newport"
    verify_routes http
    verify_copied_records "$rehearsal_backup" "$rehearsal_data" "$migration_started_at"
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
sed "s|proxy_pass http://127.0.0.1:$oldport;|proxy_pass http://127.0.0.1:$newport;|" "$available" > "$open"
awk -v upstream="proxy_pass http://127.0.0.1:$newport;" 'index($0,upstream) { print "        if ($request_method !~ \"^(GET|HEAD)$\") { return 503; }" } { print }' "$open" > "$gated"

reload_config() {
    local next="$available.ops-$release-next"
    sudo -n install -m 0644 "$1" "$next" &&
    sudo -n mv -T -- "$next" "$available" &&
    sudo -n nginx -t &&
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
    if docker start "$old" >/dev/null && reload_config "$preflight/nginx.conf" && wait_for_release https 443 "$previous"; then
        printf 'Verified the previous Karimi container and virtual host are live.\n' >&2
    else
        printf 'Could not verify the previous Karimi endpoint after rollback.\n' >&2
    fi
    exit "$failure"
}

trap rollback ERR
docker stop --time 20 "$old" >/dev/null
sudo -n cp -a -- "$olddata/." "$newdata/"
docker rename "$old" "$archive_container"
migration_started_at=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
start_karimi "$old" "$newdata"
wait_for_release http "$newport"
verify_copied_records "$olddata" "$newdata" "$migration_started_at"
verify_routes http
reload_config "$gated"
wait_for_release https 443
verify_routes https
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
