#!/bin/bash
# Installs the built app on a simulated iPhone, lets it play (play.js) and takes a picture whenever it asks for one.
# usage: simulator.sh <App.app> <folder for pictures>
set -euo pipefail
APP=$1 OUT=$2 HERE=$(cd "$(dirname "$0")" && pwd) ID=app.srl.league
mkdir -p "$OUT"
PHONE=$(xcrun simctl list devices available -j | python3 -c 'import json,sys,re
D=[(tuple(map(int,re.findall(r"\d+",r.split("iOS")[-1]))),d["name"],d["udid"]) for r,l in json.load(sys.stdin)["devices"].items() if "iOS" in r for d in l if re.match(r"iPhone \d+( Pro)?$",d["name"])]
print(max(D)[2], max(D)[1].replace(" ","_"), ".".join(map(str,max(D)[0])))')
read -r UDID NAME IOS <<< "$PHONE"; echo "Phone: $NAME, iOS $IOS"
xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl install "$UDID" "$APP"

# One start of the app. $1 names the pictures.
go() {
  local log="$OUT/$1.log" done="" began; began=$(date +%s); : > "$log"
  SIMCTL_CHILD_SRL_QUERY="?menu" SIMCTL_CHILD_SRL_PLAY="$HERE/play.js" xcrun simctl launch --console --terminate-running-process "$UDID" $ID > "$log" 2>&1 & local pid=$!
  while (($(date +%s) - began < 480)); do
    # Asked before the pictures are taken: on a slow Mac one takes so long that the game is through while others still wait for their turn.
    local over=""; if grep -q 'SRL|DONE' "$log"; then over=1; fi
    while read -r shot; do case " $done " in *" $shot "*) ;; *) done="$done $shot"; xcrun simctl io "$UDID" screenshot "$OUT/$1-$shot.png" > /dev/null 2>&1; esac; done < <(grep -o 'SRL|SHOT [a-z0-9]*' "$log" | awk '{print $2}')
    [ -n "$over" ] && break; sleep 0.5
  done
  xcrun simctl io "$UDID" screenshot "$OUT/$1-end.png" > /dev/null 2>&1 || true
  xcrun simctl terminate "$UDID" $ID || true; kill $pid 2> /dev/null || true
  echo "=== $1, $(($(date +%s) - began)) s"; grep -o 'SRL|.*' "$log" || { echo "Nothing heard from the game:"; tail -40 "$log" | cut -c1-600; }
  # Small copies go into the log, for whoever can't download the pictures.
  for f in "$OUT/$1"-*.png; do sips -Z 900 -s format jpeg -s formatOptions 45 "$f" --out /tmp/small.jpg > /dev/null 2>&1 && echo "PIC|$(basename "$f" .png)|$(base64 -i /tmp/small.jpg | tr -d '\n')"; done
}
go first
echo "--- The web view loses everything it has stored ---"
rm -rf "$(xcrun simctl get_app_container "$UDID" $ID data)/Library/WebKit"
go second
# One by one: "set -e" doesn't stop at a line joined with "&&", so it would let every one of these through.
bad() { echo "error: $1"; exit 1; }
grep -q 'DONE played' "$OUT/first.log" || bad "the first start was not played to the end"
grep -q 'DONE again' "$OUT/second.log" || bad "the second start was not played to the end"
grep -q 'the save came back' "$OUT/second.log" || bad "the save did not come back"
if grep -h 'SRL|ERROR' "$OUT"/*.log; then bad "the game reported an error"; fi
# An empty screen is a small file: nothing in it but one colour.
for f in "$OUT"/first-race1.png "$OUT"/first-end.png "$OUT"/second-race2.png; do size=$(stat -f %z "$f"); echo "$(basename "$f") $size bytes"; [ "$size" -gt 600000 ] || { echo "error: $(basename "$f") looks empty"; exit 1; }; done
