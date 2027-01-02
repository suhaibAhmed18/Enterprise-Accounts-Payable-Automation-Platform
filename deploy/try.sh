#!/bin/sh
# Installs everything on this computer as a customer would, puts data in, makes a backup, destroys the installation and brings it back.
# For computers that are made for it, such as the ones that check each change. It removes the containers and data named apex-ap.
set -eu
cd "$(dirname "$0")"
[ -f .env ] && { echo "There is an installation here already. This test would delete it."; exit 1; }
trap 'docker compose logs --tail 80 || true' EXIT
./apex setup
sed -i 's#^APP_HOST=.*#APP_HOST=localhost#; s#^TLS=.*#TLS=internal#; s#^SMTP_URL=.*#SMTP_URL=smtp://localhost:2525#' .env
# The usual ports can be taken on a computer that is not made for this.
printf 'HTTP_PORT=8080\nHTTPS_PORT=8443\n' >> .env
sudo chown 1000:1000 backups 2>/dev/null || chown 1000:1000 backups
for tls in auto internal files; do docker compose run --rm --no-deps -e TLS=$tls proxy caddy adapt --config /etc/caddy/Caddyfile > /dev/null; done
./apex start
docker compose exec -T api node dist/cli.js demo
get() { curl -ksS --fail-with-body "https://localhost:8443$1"; }
get /sign-in | grep -q 'Apex AP'
# The icon on the home screen of a phone.
get "$(get /manifest.webmanifest | grep -o '/[^"]*\.png' | head -1)" | head -c 8 | grep -q PNG
curl -ksSI https://localhost:8443/sign-in | grep -i 'strict-transport-security\|content-security-policy' | wc -l | grep -q 2
count() { docker compose exec -T db psql -U postgres -d apex -tAc 'select count(*), (select count(*) from app.audit_log), (select count(*) from app.files) from app.invoices'; }
# One of the pages once as it is and once as a scan, read by the program in its container, without any connection to the outside.
docker compose exec -T worker node --input-type=module - < try-scan.mjs
before="$(count)"
./apex backup
./apex check
echo "Before: $before. Now everything is deleted except .env and the backups."
docker compose down -v
./apex restore
# This time with a certificate of the company, which only its owner can read.
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 2 -subj /CN=localhost -addext subjectAltName=DNS:localhost -keyout certs/key.pem -out certs/cert.pem 2>/dev/null
chmod 600 certs/key.pem certs/cert.pem
sed -i 's#^TLS=.*#TLS=files#' .env
./apex start
curl -sS --fail --cacert certs/cert.pem https://localhost:8443/sign-in | grep -q 'Apex AP'
after="$(count)"
echo "After: $after"
[ "${before%%|*}" = "${after%%|*}" ] || { echo "Invoices are missing."; exit 1; }
# A page comes back as it was: this opens it with its key, compares it with what was uploaded, and reads it again.
docker compose exec -T worker node --input-type=module - < try-scan.mjs
./apex rotate-key
# From here on, the new key alone has to be enough, for the pages and for the backup.
sed -i 's#^MASTER_KEY_OLD=.*#MASTER_KEY_OLD=#' .env
./apex start
docker compose exec -T worker node --input-type=module - < try-scan.mjs
./apex check
get /sign-in | grep -q 'Apex AP'
trap - EXIT
docker compose down -v
# The backups belong to the user inside the container.
rm -rf .env certs backups 2>/dev/null || sudo rm -rf .env certs backups
echo "Everything works: installed, backed up, destroyed, restored, and moved to a new key."
