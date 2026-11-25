#!/usr/bin/env bash
set -euo pipefail

host=karimi.davemusau.co.ke
available="/etc/nginx/sites-available/$host"
enabled="/etc/nginx/sites-enabled/$host"
webroot=/var/www/karimi-acme
test ! -e "$available"
test ! -e "$enabled"
test ! -L "$enabled"
test ! -e "$webroot"
if sudo -n nginx -T 2>/dev/null | grep -E "^[[:space:]]*server_name[[:space:]].*karimi\.davemusau\.co\.ke" >/dev/null; then
  printf '%s\n' 'A Karimi virtual host already exists.' >&2
  exit 1
fi

probe() {
  curl -sS --max-time 8 --resolve "$1:443:127.0.0.1" -o /dev/null -w '%{http_code}' "https://$1/"
}
primary_before=$(probe davemusau.co.ke)
country_before=$(probe country.mazaoyako.co.ke)

sudo -n install -d -m 0755 "$webroot/.well-known/acme-challenge"
sudo -n tee "$available" >/dev/null <<'NGINX'
server {
    listen 80;
    server_name karimi.davemusau.co.ke;

    location ^~ /.well-known/acme-challenge/ {
        root /var/www/karimi-acme;
        default_type text/plain;
        try_files $uri =404;
    }

    location / { return 503; }
}
NGINX
sudo -n ln -s "$available" "$enabled"
rollback() {
  if test "$(readlink "$enabled")" = "$available"; then
    sudo -n unlink "$enabled"
    sudo -n nginx -t
    sudo -n systemctl reload nginx
  fi
}
trap rollback ERR
sudo -n nginx -t
sudo -n systemctl reload nginx
proof="$webroot/.well-known/acme-challenge/karimi-route-check"
printf '%s\n' 'karimi-acme-ready' | sudo -n tee "$proof" >/dev/null
for check in $(seq 1 15); do
  actual=$(curl -sS --max-time 4 --resolve "$host:80:127.0.0.1" "http://$host/.well-known/acme-challenge/karimi-route-check")
  if test "$actual" = karimi-acme-ready; then break; fi
  sleep 1
done
sudo -n unlink "$proof"
test "$actual" = karimi-acme-ready
test "$(probe davemusau.co.ke)" = "$primary_before"
test "$(probe country.mazaoyako.co.ke)" = "$country_before"
trap - ERR
printf 'Karimi ACME webroot ready. Neighbouring sites: davemusau %s, Country %s.\n' "$primary_before" "$country_before"
