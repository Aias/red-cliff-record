#!/usr/bin/env bash
# Exercise the actual native binaries without loading the developer's .env or ~/.secrets.
set -euo pipefail
repo=$(pwd)
tmp=$(mktemp -d)
cleanup() {
    if [[ -n ${pid:-} ]]; then
        kill "$pid" 2>/dev/null || true
        wait "$pid" 2>/dev/null || true
    fi
    rm -rf "$tmp"
}
trap cleanup EXIT
mkdir -p "$tmp"/{build,dist/server,elsewhere,src/server/db}
cp build/rcr "$tmp/build/"
cp dist/server/rcr-server "$tmp/dist/server/"
cp package.json "$tmp/"
cp src/server/db/db-manager.sh "$tmp/src/server/db/"
ln -s "$repo/dist/client" "$tmp/dist/client"
cd "$tmp"
clean=(env -i PATH="$PATH" HOME="$tmp" NODE_ENV=production)
dev=postgres://localhost:1/rcr_dev
prod=postgres://localhost:1/rcr_prod
grep -vE '^(DATABASE_URL|PUBLIC_URL=)' "$repo/.env.example" > .env
printf 'PUBLIC_URL=http://localhost\nPORT=0\nRCR_SERVER_AOT=1\nDATABASE_URL_DEV=%s\n' "$dev" >> .env

# Only the dev URL exists. A build that inlines "production" in getDatabaseUrl fails here.
ln -s "$tmp/build/rcr" elsewhere/rcr
(cd elsewhere && "${clean[@]}" ./rcr --dev --version)
"${clean[@]}" ./build/rcr --dev records --help > /dev/null

# An explicit --dev must never use either the prod URL or the generic fallback.
printf 'DATABASE_URL=%s\nDATABASE_URL_PROD=%s\n' "$prod" "$prod" > elsewhere/.env
if (cd elsewhere && "${clean[@]}" ./rcr --dev --version) 2>error.json; then
    echo "Unexpected success without DATABASE_URL_DEV" >&2
    exit 1
fi
grep -q 'requires DATABASE_URL_DEV' error.json
mv elsewhere/.env elsewhere/prod-only.env
printf 'DATABASE_URL_PROD=%s\n' "$prod" >> .env
(cd elsewhere && "${clean[@]}" ./rcr db backup dev --dry-run) >backup.json
grep -q '"dryRun":true' backup.json

# No dist/server JS, node_modules, or bunfig.toml is present in this directory.
# The start script must read RCR_SERVER_AOT from .env, or it falls back to the absent server.ts.
"${clean[@]}" bun run start >server.log 2>&1 &
pid=$!
for ((i=0; i<150; i++)); do
    port=$(sed -n 's/.*Server listening on http:\/\/localhost:\([0-9]*\).*/\1/p' server.log)
    [[ -n "$port" ]] && break
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.1
done
if [[ -z "$port" ]]; then
    cat server.log >&2
    exit 1
fi
url="http://127.0.0.1:$port"
curl -fsS --max-time 10 "$url/" -o home.html
grep -q '<title>Red Cliff Record</title>' home.html
curl -fsS --max-time 10 "$url/favicon.ico" -o favicon.ico
cmp favicon.ico dist/client/favicon.ico
status=$(curl -sS --max-time 10 -o response.json -w '%{http_code}' "$url/api/trpc/records.get")
[[ "$status" = 400 ]]
grep -q '"BAD_REQUEST"' response.json
curl -fsS --max-time 10 -H 'Content-Type: application/json' \
    -d '["transform",[{"id":"sample","name":"allRecords","args":[]}]]' \
    "$url/api/zero/query" -o query.json
grep -q '"table":"records"' query.json
echo "Compiled CLI and server checks passed"
