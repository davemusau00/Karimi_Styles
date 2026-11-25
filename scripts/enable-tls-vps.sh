#!/usr/bin/env bash
set -euo pipefail

host=karimi.davemusau.co.ke
available="/etc/nginx/sites-available/$host"
candidate="$available.tls-candidate"
enabled="/etc/nginx/sites-enabled/$host"
certificate="/etc/letsencrypt/live/$host"
hook=/etc/letsencrypt/renewal-hooks/deploy/karimi-nginx-reload
backend=http://127.0.0.1:4294
test "$(readlink "$enabled")" = "$available"
test ! -e "$candidate"
test ! -L "$candidate"
grep -F 'root /var/www/karimi-acme;' "$available" >/dev/null
! grep -E 'listen[[:space:]]+443' "$available" >/dev/null
sudo -n test -r "$certificate/fullchain.pem"
sudo -n test -r "$certificate/privkey.pem"
sudo -n test ! -e "$hook"
sudo -n test ! -L "$hook"
test "$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' -H "Host: $host" "$backend/studio/signin")" = 200
release=$(curl -fsS --max-time 5 -D - -o /dev/null -H "Host: $host" "$backend/" |
  awk 'tolower($1)=="x-karimi-release:" {gsub(/\r/,"",$2); print $2}')
[[ $release =~ ^[0-9a-f]{12}$ ]]

probe_neighbor() {
  curl -sS --max-time 8 --resolve "$1:443:127.0.0.1" -o /dev/null -w '%{http_code}' "https://$1/"
}
main_before=$(probe_neighbor davemusau.co.ke)
country_before=$(probe_neighbor country.mazaoyako.co.ke)
backup_dir=/var/backups/karimi/nginx
backup="$backup_dir/$host.$(date -u +%Y%m%dT%H%M%SZ)"
sudo -n install -d -m 0750 "$backup_dir"
sudo -n cp -a -- "$available" "$backup"
draft=$(mktemp)
trap 'rm -f -- "$draft"' EXIT

cat > "$draft" <<'NGINX'
server {
    listen 80;
    server_name karimi.davemusau.co.ke;

    location ^~ /.well-known/acme-challenge/ {
        root /var/www/karimi-acme;
        default_type text/plain;
        try_files $uri =404;
    }

    location / { return 301 https://karimi.davemusau.co.ke$request_uri; }
}

server {
    listen 443 ssl;
    server_name karimi.davemusau.co.ke;
    ssl_certificate /etc/letsencrypt/live/karimi.davemusau.co.ke/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/karimi.davemusau.co.ke/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    client_max_body_size 8m;

    location / {
        proxy_pass http://127.0.0.1:4294;
        proxy_http_version 1.1;
        proxy_set_header Host karimi.davemusau.co.ke;
        proxy_set_header X-Karimi-Client-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-For "";
        proxy_set_header X-Forwarded-Host "";
    }
}
NGINX

rollback() {
  local status=$?
  trap - ERR
  sudo -n cp -a -- "$backup" "$available"
  sudo -n nginx -t && sudo -n systemctl reload nginx
  printf 'Restored Karimi HTTP configuration from %s\n' "$backup" >&2
  exit "$status"
}
trap rollback ERR
sudo -n install -m 0644 "$draft" "$candidate"
sudo -n mv -T -- "$candidate" "$available"
sudo -n nginx -t
sudo -n systemctl reload nginx

probe_tls() {
  curl -fsS --max-time 4 -i --resolve "$host:443:127.0.0.1" "https://$host$1"
}
for check in $(seq 1 20); do
  if page=$(probe_tls / 2>/dev/null) &&
      printf '%s\n' "$page" | grep -Fi "X-Karimi-Release: $release" >/dev/null &&
      printf '%s\n' "$page" | grep -F '<title>Karimi Styles' >/dev/null; then
    break
  fi
  test "$check" -lt 20
  sleep 1
done
probe_tls /api/health | grep -F '"status":"ready"' >/dev/null
probe_tls /studio/signin | grep -F 'Sign in to Karimi Studio' >/dev/null
test "$(curl -sS --max-time 4 --resolve "$host:443:127.0.0.1" -o /dev/null -w '%{http_code}' "https://$host/api/studio")" = 403
test "$(curl -sS --max-time 4 --resolve "$host:80:127.0.0.1" -o /dev/null -w '%{redirect_url}' "http://$host/")" = "https://$host/"
test "$(probe_neighbor davemusau.co.ke)" = "$main_before"
test "$(probe_neighbor country.mazaoyako.co.ke)" = "$country_before"
trap - ERR

cat > "$draft" <<'HOOK'
#!/bin/sh
set -eu
if [ "${RENEWED_LINEAGE:-}" = /etc/letsencrypt/live/karimi.davemusau.co.ke ]; then
    /usr/sbin/nginx -t && /usr/bin/systemctl reload nginx
fi
HOOK
sudo -n install -m 0755 "$draft" "$hook"
printf 'Karimi release %s passed HTTPS checks. Neighbouring sites: davemusau %s, Country %s.\n' "$release" "$main_before" "$country_before"
printf 'Rollback configuration: %s\n' "$backup"
