#!/usr/bin/env bash
# Puts one version of the game on this machine and starts it. `npm run deploy` copies it here and runs it as root, as often as you like.
#
# What it makes, and nothing else:
#   /opt/srl            the program, the last three versions, and its own copy of Node
#   /var/lib/srl        accounts, ratings and results, with a copy of every night in backup/
#   /etc/srl.env        settings, written once and yours after that
#   srl.service, srl-backup.service, srl-backup.timer in /etc/systemd/system, and a system user "srl" without a login
#   With --domain, and only if no web server is here yet: Caddy, which gets the certificate for https by itself
set -euo pipefail

# From https://nodejs.org/dist/v24.24.0/SHASUMS256.txt. Version 26 needs a library that small servers often lack.
NODE=24.24.0
NODE_X64=dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937
NODE_ARM64=b6f6681e3560e4d61ffbcd6686e25640624276f4b6b28015647bbeee0fb9a5a8

FROM=$(cd "$(dirname "$0")/.." && pwd)
ACTION=install DOMAIN="" NOW=0 NAME=$(date -u +%Y%m%d-%H%M%S) FILE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN=$2; shift ;;
    --name) NAME=$2; shift ;;
    --now) NOW=1 ;;
    --back|--status|--backup) ACTION=${1#--} ;;
    --accounts) ACTION=accounts; FILE=$2; shift ;;
    *) echo "Unknown option $1" >&2; exit 2 ;;
  esac
  shift
done

say() { printf '%s\n' "$*"; }
die() { printf 'STOP: %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "this has to run as root, or through sudo."
[ -d /run/systemd/system ] || die "this machine does not run systemd. docs/hosting.md says how to start the server by hand."

setting() { [ -f /etc/srl.env ] && sed -n "s/^$1=//p" /etc/srl.env | tail -n 1 || true; }
PORT=$(setting PORT); PORT=${PORT:-8787}
HOST=$(setting SRL_HOST); case "$HOST" in ""|0.0.0.0|::) HOST=127.0.0.1 ;; esac
node() { /opt/srl/node/bin/node --no-warnings "$@"; }
# What the running game says about itself, or nothing.
health() { node -e 'fetch(process.argv[1], { signal: AbortSignal.timeout(2000) }).then((r) => r.json()).then((j) => { if (!j.ok) process.exit(1); console.log(process.argv[2] ? j[process.argv[2]] : JSON.stringify(j)); }).catch(() => process.exit(1));' "http://$HOST:$PORT/api/health" "${1:-}" 2>/dev/null; }
healthy() { for _ in $(seq 40); do health >/dev/null && return 0; sleep 0.5; done; return 1; }
# The switch from one version to another is one step: a link that points somewhere else.
point() { ln -sfn "$2" "/opt/srl/$1.new"; mv -T "/opt/srl/$1.new" "/opt/srl/$1"; }
quiet() {
  [ "$NOW" = 1 ] && return 0
  local n; n=$(health rooms || echo 0)
  [ "${n:-0}" = 0 ] || { say "Races are running: $n. A restart would end them. Try again later, or add --now."; exit 3; }
}
# Starts whatever "current" points at. If it does not come up, everything goes back to how it was: $1 runs again, and $2 is the one before it.
start() {
  systemctl restart srl.service && healthy && return 0
  say "The new version does not answer. Its last words:"; journalctl -u srl.service -n 14 --no-pager -o cat || true
  if [ -n "${1:-}" ] && [ -d "$1" ]; then
    point current "$1"; if [ -n "${2:-}" ]; then point previous "$2"; else rm -f /opt/srl/previous; fi
    systemctl restart srl.service || true; if healthy; then say "The version from before is running again."; else say "The version from before does not answer either."; fi
  fi
  [ -z "${3:-}" ] || rm -rf "$3"
  exit 1
}

case "$ACTION" in
  status)
    [ -e /opt/srl/current ] || die "the game is not installed here."
    say "Version   $(basename "$(readlink /opt/srl/current)")"
    say "Service   $(systemctl is-active srl.service || true)"
    say "Health    $(health || echo 'no answer')"
    say "Accounts  $(du -h "$(setting SRL_DB)" 2>/dev/null | cut -f1 || echo none)"
    say "Backups   $(ls /var/lib/srl/backup 2>/dev/null | wc -l), the last one $(ls /var/lib/srl/backup 2>/dev/null | tail -n 1)"
    say; journalctl -u srl.service -n 12 --no-pager || true
    exit 0 ;;
  back)
    [ -e /opt/srl/previous ] || die "there is no version from before."
    quiet; NEW=$(readlink /opt/srl/previous); OLD=$(readlink /opt/srl/current); point current "$NEW"; point previous "$OLD"; start "$OLD" "$NEW"
    say "Back on $(basename "$NEW")."; exit 0 ;;
  backup)
    systemctl start srl-backup.service; say "/var/lib/srl/backup/$(ls /var/lib/srl/backup | tail -n 1)"; exit 0 ;;
  accounts)
    [ -e /opt/srl/current ] || die "install the game first."
    # Opens the file the way the game would, and counts what is in it.
    count() { node -e 'const { DatabaseSync } = require("node:sqlite"); const d = new DatabaseSync(process.argv[1], { readOnly: true }); if (d.prepare("PRAGMA quick_check").get().quick_check !== "ok") throw new Error("damaged"); console.log(d.prepare("SELECT count(*) n FROM users").get().n);' "$1" 2>/dev/null; }
    DB=$(setting SRL_DB); N=$(count "$FILE") || die "that file is no accounts file of this game."; HAVE=$(count "$DB" || echo 0)
    [ "$HAVE" = 0 ] || [ "$NOW" = 1 ] || die "this server already has accounts ($HAVE), and they would be replaced. If you want that, add --now."
    quiet; systemctl stop srl.service; mkdir -p /var/lib/srl/backup
    for X in "" -wal -shm; do [ ! -f "$DB$X" ] || mv "$DB$X" "/var/lib/srl/backup/before-$NAME.sqlite$X"; done
    install -o srl -g srl -m 0640 "$FILE" "$DB"; systemctl start srl.service; healthy || die "the game does not start with that file. The old one is /var/lib/srl/backup/before-$NAME.sqlite."
    say "Accounts on this server now: $N. The file from before is kept as /var/lib/srl/backup/before-$NAME.sqlite."; exit 0 ;;
esac

# --- The program -----------------------------------------------------------------------------------------
[ -f "$FROM/server.mjs" ] && [ -f "$FROM/dist/index.html" ] || die "this is not a packed game."
[ ! -e /opt/srl/current ] || quiet
if ! id srl >/dev/null 2>&1; then useradd --system --home-dir /var/lib/srl --no-create-home --shell /usr/sbin/nologin srl; say "Made the system user srl."; fi
install -d -m 0755 /opt/srl /opt/srl/releases
install -d -o srl -g srl -m 0750 /var/lib/srl

if [ "$(/opt/srl/node/bin/node --version 2>/dev/null || true)" != "v$NODE" ]; then
  case "$(uname -m)" in
    x86_64) ARCH=x64 SUM=$NODE_X64 ;;
    aarch64) ARCH=arm64 SUM=$NODE_ARM64 ;;
    *) die "there is no ready-made Node for $(uname -m)." ;;
  esac
  T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; URL="https://nodejs.org/dist/v$NODE/node-v$NODE-linux-$ARCH.tar.gz"
  say "Getting Node $NODE from nodejs.org."
  if command -v curl >/dev/null; then curl -fsSL --retry 3 -o "$T/node.tgz" "$URL"; elif command -v wget >/dev/null; then wget -q -O "$T/node.tgz" "$URL"; else die "neither curl nor wget is here. Install one of them first."; fi
  echo "$SUM  $T/node.tgz" | sha256sum -c --quiet - || die "the download of Node is not what it should be. Nothing was changed."
  rm -rf "/opt/srl/node-v$NODE"; mkdir -p "/opt/srl/node-v$NODE"; tar -xzf "$T/node.tgz" -C "/opt/srl/node-v$NODE" --strip-components=1 --no-same-owner --wildcards '*/bin/node' '*/LICENSE'
  "/opt/srl/node-v$NODE/bin/node" --version >/dev/null || { rm -rf "/opt/srl/node-v$NODE"; die "Node does not run on this system. The line above says what is missing."; }
  OLDNODE=$(readlink /opt/srl/node || true); point node "/opt/srl/node-v$NODE"
fi

NEW="/opt/srl/releases/$NAME"; [ ! -e "$NEW" ] || die "the version $NAME is already here."
mkdir "$NEW"; cp -R "$FROM/server.mjs" "$FROM/dist" "$FROM/deploy" "$NEW/"; chown -R root:root "$NEW"; chmod -R u=rwX,go=rX "$NEW"

if [ ! -f /etc/srl.env ]; then
  say "Measuring how much this machine carries."; CARS=$(cd "$NEW" && node server.mjs measure); say "  $CARS"
  sed "s/^SRL_CARS=.*/SRL_CARS=${CARS%% *}/" "$NEW/deploy/srl.env" > /etc/srl.env; chmod 0644 /etc/srl.env; say "Wrote the settings to /etc/srl.env."
fi
for U in srl.service srl-backup.service srl-backup.timer; do install -m 0644 "$NEW/deploy/$U" "/etc/systemd/system/$U"; done
systemctl daemon-reload; systemctl enable --quiet srl.service srl-backup.timer; systemctl start srl-backup.timer

OLD=$(readlink /opt/srl/current || true); [ ! -f "$(setting SRL_DB)" ] || systemctl start srl-backup.service || say "No backup before the change: see journalctl -u srl-backup."
BEFORE=$(readlink /opt/srl/previous || true); [ -z "$OLD" ] || point previous "$OLD"; point current "$NEW"
if [ -n "$OLD" ]; then start "$OLD" "$BEFORE" "$NEW"; else start; fi
say "Version $NAME is running: $(health)"

# Keeps the last three versions, and always the one that runs and the one before it.
KEEP="$(readlink /opt/srl/current) $(readlink /opt/srl/previous || true)"
for D in $(ls -1d /opt/srl/releases/* | sort -r | tail -n +4); do case " $KEEP " in *" $D "*) ;; *) rm -rf "$D" ;; esac; done
[ -z "${OLDNODE:-}" ] || [ "$OLDNODE" = "/opt/srl/node-v$NODE" ] || rm -rf "$OLDNODE"

# --- The way in ------------------------------------------------------------------------------------------
MARK="# Made by the SRL deploy. Delete this line and it leaves the file alone."
by_hand() {
  say; say "$1 Nothing of it was changed. To let players in, add the game to it yourself:"
  say "  nginx   /opt/srl/current/deploy/nginx.conf is a finished example"
  say "  Caddy   ${DOMAIN:-race.example.org} { reverse_proxy 127.0.0.1:$PORT }"
}
caddyfile() { printf '%s\n%s {\n\treverse_proxy 127.0.0.1:%s\n}\n' "$MARK" "$DOMAIN" "$PORT" > /etc/caddy/Caddyfile; systemctl enable --quiet caddy; systemctl reload-or-restart caddy; }
taken() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
if [ -z "$DOMAIN" ]; then
  [ -n "$OLD" ] || say "Only this machine can reach it so far. Run the deploy again with --domain race.example.org to open it."
elif [ -f /etc/caddy/Caddyfile ] && grep -qxF "$MARK" /etc/caddy/Caddyfile; then caddyfile
elif command -v caddy >/dev/null || command -v nginx >/dev/null || command -v apache2 >/dev/null || command -v httpd >/dev/null; then by_hand "There already is a web server here."
elif taken 80 || taken 443; then by_hand "Something already listens on port 80 or 443."
elif command -v apt-get >/dev/null && { apt-get update -qq || true; apt-cache show caddy >/dev/null 2>&1; }; then
  say "Installing Caddy for https."; DEBIAN_FRONTEND=noninteractive apt-get install -y -qq caddy >/dev/null; caddyfile
else by_hand "This system has no Caddy package."; fi
if [ -n "$DOMAIN" ] && [ -f /etc/caddy/Caddyfile ] && grep -qxF "$MARK" /etc/caddy/Caddyfile; then
  if command -v ufw >/dev/null && ufw status | grep -q '^Status: active' && ! ufw status | grep -Eq '^(80,443|443|Nginx Full|WWW Full)'; then say "The firewall (ufw) is on. Let players in with: ufw allow 80,443/tcp"; fi
  OPEN=0; for _ in $(seq 20); do if node -e 'fetch(process.argv[1], { signal: AbortSignal.timeout(3000) }).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))' "https://$DOMAIN/api/health"; then OPEN=1; break; fi; sleep 1.5; done
  if [ "$OPEN" = 1 ]; then say "Open for everybody: https://$DOMAIN"
  else say "https://$DOMAIN does not answer yet. Its DNS record has to point to this machine ($(hostname -I 2>/dev/null | cut -d' ' -f1)), and ports 80 and 443 have to be open. Caddy keeps trying by itself. It says why in: journalctl -u caddy -n 20"; fi
fi
