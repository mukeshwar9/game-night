#!/usr/bin/env bash
# Post-deploy phone check for Game Night: open the LIVE site in phone Chrome on
# the Pixel 4a and the Pixel 7a, start a party on one, join it from the other
# by room URL, check the host's game list and the guest's vote cards, check the
# crash buffers, and save side-by-side screenshots. Read-only against the live
# site (it only plays as the phones' guests). Usage doc: docs/TWO-PHONE-CHECK.md.
#
#   scripts/post-deploy-phone-check.sh [--host 4a|7a] [--url URL] [--sha SHA] [--out DIR]
#
# Needs node: it reads and taps phone Chrome through its DevTools socket.
# Exit codes: 0 all steps passed (or SKIPPED: no adb, phones not reachable, lab
# lock busy), 1 a step failed, 2 usage error, 3 a phone is locked. It never
# touches a lock screen and never kills or restarts the adb server.
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
ADB="${ADB:-$HOME/Library/Android/sdk/platform-tools/adb}"
SERIAL_4A="${PHONE_4A_SERIAL:-192.168.1.14:5555}"
SERIAL_7A="${PHONE_7A_SERIAL:-192.168.1.38:5555}"
URL="${GN_LIVE_URL:-https://game-night-91464.web.app}"
CHROME="com.android.chrome"
PHONE_LOCK="$HOME/.cache/fm-phone-lab.lock"
LOCK_WAIT="${GN_PHONE_LOCK_WAIT:-60}"
CACHE="$HOME/.cache/game-night-two-phone"
HOST=4a
SHA=""
OUT=""

usage() { sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit "${1:-2}"; }
while [ $# -gt 0 ]; do
  case "$1" in
    --host) HOST="${2:-}"; shift 2 ;;
    --url) URL="${2:-}"; shift 2 ;;
    --sha) SHA="${2:-}"; shift 2 ;;
    --out) OUT="${2:-}"; shift 2 ;;
    -h|--help) usage 0 ;;
    *) echo "unknown option: $1" >&2; usage 2 ;;
  esac
done
case "$HOST" in 4a) GUEST=7a ;; 7a) GUEST=4a ;; *) echo "--host must be 4a or 7a" >&2; exit 2 ;; esac
URL="${URL%/}"
[ -n "$SHA" ] || SHA="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo nosha)"
OUT="${OUT:-$CACHE/post-deploy-$SHA-$(date +%Y%m%d-%H%M%S)}"
mkdir -p "$OUT" || { echo "cannot create $OUT" >&2; exit 2; }
RESULT="$OUT/result.txt"; : > "$RESULT"

serial_of() { [ "$1" = 4a ] && echo "$SERIAL_4A" || echo "$SERIAL_7A"; }
HOST_S="$(serial_of "$HOST")"; GUEST_S="$(serial_of "$GUEST")"

say() { echo "[post-deploy-check] $*"; }
record() { echo "$1 | $2 - $3" | tee -a "$RESULT"; } # PASS|FAIL|BLOCKED|SKIP|SKIPPED step note
adbs() { local s="$1"; shift; "$ADB" -s "$s" "$@"; }

# ---- locks (mkdir lock, same convention as the rest of the fleet) -----------
LOCK_HELD=0
release_lock() { [ "$LOCK_HELD" = 1 ] && rmdir "$PHONE_LOCK" 2>/dev/null; LOCK_HELD=0; }
trap release_lock EXIT
trap 'exit 130' INT TERM

skipped() { # a missing lab is not a failure of whatever called us
  record SKIPPED "phone check" "$1"
  say "SKIPPED: $1"
  exit 0
}

# ---- phone helpers -----------------------------------------------------------
phones_up() { [ "$(adbs "$SERIAL_4A" get-state 2>/dev/null)" = device ] && [ "$(adbs "$SERIAL_7A" get-state 2>/dev/null)" = device ]; }

connect_phones() {
  local s
  for s in "$SERIAL_4A" "$SERIAL_7A"; do "$ADB" connect "$s" >/dev/null 2>&1; done
  if ! phones_up; then
    # A long-lived adb server can lose its macOS local-network permission and
    # answer "No route to host"; a private server started from this shell works.
    say "default adb server cannot reach a phone; trying a private server on :5038"
    export ADB_SERVER_SOCKET=tcp:localhost:5038
    "$ADB" -P 5038 start-server >/dev/null 2>&1
    for s in "$SERIAL_4A" "$SERIAL_7A"; do "$ADB" connect "$s" >/dev/null 2>&1; done
  fi
  phones_up
}

keyguard_showing() { adbs "$1" shell dumpsys window 2>/dev/null | tr -d '\r' | grep -o 'isKeyguardShowing=[a-z]*' | head -1 | cut -d= -f2; }

ensure_unlocked() { # label serial: wake only, never unlock
  local label="$1" s="$2"
  adbs "$s" shell input keyevent KEYCODE_WAKEUP
  sleep 2
  if [ "$(keyguard_showing "$s")" != false ]; then
    record BLOCKED "unlock $label" "$label is locked; unlock it by hand and re-run (this check never bypasses a lock screen)"
    exit 3
  fi
}

shot() { adbs "$1" exec-out screencap -p > "$2"; }

# Web content is read and tapped through Chrome's DevTools socket (scripts/phone-cdp.mjs):
# phone Chrome does not always expose the page to uiautomator.
cdp() { node "$ROOT/scripts/phone-cdp.mjs" "$@"; }
wait_for() { cdp "$1" wait "$2" "$3"; }   # serial regex seconds
tap_text() { cdp "$1" click "$2" >/dev/null; } # serial regex

open_url() { adbs "$1" shell am start -a android.intent.action.VIEW -d "$2" -p "$CHROME" >/dev/null 2>&1; }

pair_shot() { # name -> NAME-4a.png, NAME-7a.png, NAME-side.png (4a left, 7a right)
  local n="$1"
  shot "$SERIAL_4A" "$OUT/$n-4a.png"; shot "$SERIAL_7A" "$OUT/$n-7a.png"
  ffmpeg -loglevel error -y -i "$OUT/$n-4a.png" -i "$OUT/$n-7a.png" \
    -filter_complex "[0:v]scale=-2:1200[a];[1:v]scale=-2:1200[b];[a][b]hstack=inputs=2" \
    -frames:v 1 "$OUT/$n-side.png" 2>/dev/null || say "ffmpeg missing: no side-by-side for $n"
}

# reload_past_update SERIAL: a deployed build waits behind UPDATE READY on a
# phone that already had the site open; tap RELOAD so the check sees the new one.
reload_past_update() {
  if tap_text "$1" '^RELOAD$'; then sleep 6; return 0; fi
  return 1
}

FAILED=0
step_fail() { record FAIL "$1" "$2"; FAILED=1; }

# ---- 1. phones: adb, connect, lab lock, not locked ------------------------------
say "live site: $URL"; say "output folder: $OUT"
[ -x "$ADB" ] || skipped "adb not found at $ADB (set ADB=...)"
command -v node >/dev/null 2>&1 || skipped "node not found (needed to read the phone's Chrome)"
connect_phones || skipped "Pixel 4a ($SERIAL_4A) and/or 7a ($SERIAL_7A) not reachable over adb"
waited=0
while ! mkdir "$PHONE_LOCK" 2>/dev/null; do
  [ "$waited" -ge "$LOCK_WAIT" ] && skipped "$PHONE_LOCK is held by another run (waited ${LOCK_WAIT}s)"
  sleep 5; waited=$((waited + 5))
done
LOCK_HELD=1
ensure_unlocked 4a "$SERIAL_4A"
ensure_unlocked 7a "$SERIAL_7A"
record PASS "phones ready" "4a $SERIAL_4A and 7a $SERIAL_7A awake and unlocked; host=$HOST; $URL"
adbs "$SERIAL_4A" logcat -b crash -c; adbs "$SERIAL_7A" logcat -b crash -c

# ---- 2. Home in Chrome on both ------------------------------------------------------
HOME_URL="$URL/?pdc=$(date +%s)"
for l in 4a 7a; do open_url "$(serial_of "$l")" "$HOME_URL"; done
sleep 8
for l in 4a 7a; do
  s="$(serial_of "$l")"
  reload_past_update "$s" && record PASS "update banner $l" "UPDATE READY seen and reloaded"
  wait_for "$s" 'START A PARTY' 45 >/dev/null || step_fail "home $l" "no START A PARTY on $l within 45 s (site down, blank page or stuck splash)"
done
pair_shot 01-home
[ "$FAILED" = 0 ] && record PASS "home" "both phones show START A PARTY (01-home-*)"

ROOMCODE=""
if [ "$FAILED" = 0 ]; then
  # ---- 3. host starts a party ---------------------------------------------------------
  tap_text "$HOST_S" 'START A PARTY'
  if wait_for "$HOST_S" 'ROOM [A-Z0-9]{6}' 40 >/dev/null; then
    ROOMCODE="$(cdp "$HOST_S" url | grep -oE '/game/[A-Z0-9]{6}' | cut -d/ -f3)"
  fi
  sleep 2
  pair_shot 02-party-created
  if [ -n "$ROOMCODE" ]; then record PASS "start party on $HOST" "room $ROOMCODE (02-party-created-*)"
  else step_fail "start party on $HOST" "no room code on $HOST after START A PARTY (02-party-created-*)"; fi
fi

if [ "$FAILED" = 0 ]; then
  # ---- 4. guest joins by room URL ----------------------------------------------------------
  open_url "$GUEST_S" "$URL/game/$ROOMCODE"
  if ! wait_for "$GUEST_S" "ROOM $ROOMCODE" 45 >/dev/null; then
    step_fail "join from $GUEST" "$GUEST never reached room $ROOMCODE by URL"
  elif ! wait_for "$HOST_S" 'seat 2(?!, away)' 45 >/dev/null; then
    step_fail "join from $GUEST" "$HOST never showed the guest as present in seat 2"
  else
    sleep 3
    record PASS "join from $GUEST" "$GUEST seated in room $ROOMCODE, seen on $HOST"
  fi
  pair_shot 03-joined
fi

if [ "$FAILED" = 0 ]; then
  # ---- 5. game list on the host, vote cards on the guest ---------------------------------
  # Only the host starts a game, so only the host has the lobby's game list
  # (PartyLobby.jsx canPick); a guest picks by voting on a card (PartyVote.jsx).
  wait_for "$HOST_S" 'Search [0-9]+ games' 20 >/dev/null || step_fail "switch-game picker $HOST" "no game list ('Search N games') on the host, $HOST"
  wait_for "$GUEST_S" '^Vote for .+' 20 >/dev/null || step_fail "switch-game picker $GUEST" "no vote cards ('Vote for GAME') on the guest, $GUEST"
  pair_shot 04-switch-picker
  [ "$FAILED" = 0 ] && record PASS "switch-game picker" "game list on $HOST, vote cards on $GUEST (04-switch-picker-*)"
else
  record SKIP "switch-game picker" "not run: an earlier step failed"
fi

# ---- 6. crash buffers (always) ----------------------------------------------------------------------
for l in 4a 7a; do
  n="$(adbs "$(serial_of "$l")" logcat -b crash -d 2>/dev/null | grep -c .)"
  if [ "$n" = 0 ]; then record PASS "crash buffer $l" "empty"; else step_fail "crash buffer $l" "$n lines (adb logcat -b crash -d)"; fi
done

# Leave the party room: both phones back to Home, so the room shows its guests as away.
for l in 4a 7a; do open_url "$(serial_of "$l")" "$URL/"; done

if [ "$FAILED" = 0 ]; then say "ALL PASS. room $ROOMCODE, screenshots + result.txt in $OUT"; exit 0; fi
say "FAILED. screenshots + result.txt in $OUT"; exit 1
