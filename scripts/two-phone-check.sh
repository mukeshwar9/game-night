#!/usr/bin/env bash
# Two-phone check for Game Night: install the latest build on the Pixel 4a and
# the Pixel 7a, start a party on one, join it from the other, and save
# side-by-side screenshots. Usage doc: docs/TWO-PHONE-CHECK.md.
#
#   scripts/two-phone-check.sh [--host 4a|7a] [--skip-build] [--apk FILE] [--out DIR] [--build-only]
#
# Needs both phones on Wi-Fi with adb over TCP, both unlocked, and a guest
# already set up on each (the home screen shows START A PARTY). It never
# touches a lock screen: a locked phone ends the run with exit 3.
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
ADB="${ADB:-$HOME/Library/Android/sdk/platform-tools/adb}"
SERIAL_4A="${PHONE_4A_SERIAL:-192.168.1.14:5555}"
SERIAL_7A="${PHONE_7A_SERIAL:-192.168.1.38:5555}"
PKG="app.gamenight"
PHONE_LOCK="$HOME/.cache/fm-phone-lab.lock"
HEAVY_LOCK="$HOME/.cache/fm-heavy-step.lock"
CACHE="$HOME/.cache/game-night-two-phone"
HOST=4a
SKIP_BUILD=0
BUILD_ONLY=0
APK=""
OUT=""

usage() { sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit "${1:-2}"; }
while [ $# -gt 0 ]; do
  case "$1" in
    --host) HOST="${2:-}"; shift 2 ;;
    --skip-build) SKIP_BUILD=1; shift ;;
    --apk) APK="${2:-}"; SKIP_BUILD=1; shift 2 ;;
    --out) OUT="${2:-}"; shift 2 ;;
    --build-only) BUILD_ONLY=1; shift ;;
    -h|--help) usage 0 ;;
    *) echo "unknown option: $1" >&2; usage 2 ;;
  esac
done
case "$HOST" in 4a) GUEST=7a ;; 7a) GUEST=4a ;; *) echo "--host must be 4a or 7a" >&2; exit 2 ;; esac

[ -x "$ADB" ] || { echo "adb not found at $ADB (set ADB=...)" >&2; exit 2; }
OUT="${OUT:-$HOME/phone-lab-out/two-phone-$(date +%Y%m%d-%H%M%S)}"
mkdir -p "$OUT" "$CACHE" || exit 2
RESULT="$OUT/result.txt"; : > "$RESULT"

serial_of() { [ "$1" = 4a ] && echo "$SERIAL_4A" || echo "$SERIAL_7A"; }
HOST_S="$(serial_of "$HOST")"; GUEST_S="$(serial_of "$GUEST")"

say() { echo "[two-phone] $*"; }
record() { echo "$1 | $2 - $3" | tee -a "$RESULT"; } # PASS|FAIL|BLOCKED step note
fail() { record FAIL "$1" "$2"; exit 1; }
adbs() { local s="$1"; shift; "$ADB" -s "$s" "$@"; }

# ---- locks (mkdir locks, same convention as the rest of the fleet) ----------
HELD=()
take_lock() { # dir waitSeconds
  local dir="$1" max="$2" waited=0
  while ! mkdir "$dir" 2>/dev/null; do
    [ "$waited" -ge "$max" ] && return 1
    sleep 5; waited=$((waited + 5))
  done
  HELD+=("$dir")
}
release_locks() { local d; for d in "${HELD[@]:-}"; do [ -n "$d" ] && rmdir "$d" 2>/dev/null; done; HELD=(); }
trap release_locks EXIT
trap 'exit 130' INT TERM

# ---- phone helpers ---------------------------------------------------------
connect_phones() {
  local s
  for s in "$SERIAL_4A" "$SERIAL_7A"; do "$ADB" connect "$s" >/dev/null 2>&1; done
  if [ "$(adbs "$SERIAL_4A" get-state 2>/dev/null)" != device ] || [ "$(adbs "$SERIAL_7A" get-state 2>/dev/null)" != device ]; then
    # A long-lived adb server can lose its macOS local-network permission and
    # answer "No route to host"; a private server started from this shell works.
    say "default adb server cannot reach a phone; trying a private server on :5038"
    export ADB_SERVER_SOCKET=tcp:localhost:5038
    "$ADB" -P 5038 start-server >/dev/null 2>&1
    for s in "$SERIAL_4A" "$SERIAL_7A"; do "$ADB" connect "$s" >/dev/null 2>&1; done
  fi
  for s in "$SERIAL_4A" "$SERIAL_7A"; do
    [ "$(adbs "$s" get-state 2>/dev/null)" = device ] || fail "connect" "$s not answering over adb (Wi-Fi debugging on? same network?)"
  done
}

keyguard_showing() { adbs "$1" shell dumpsys window 2>/dev/null | tr -d '\r' | grep -o 'isKeyguardShowing=[a-z]*' | head -1 | cut -d= -f2; }

ensure_unlocked() { # label serial: wake only, never unlock
  local label="$1" s="$2"
  adbs "$s" shell input keyevent KEYCODE_WAKEUP
  sleep 2
  if [ "$(keyguard_showing "$s")" != false ]; then
    record BLOCKED "unlock $label" "$label is locked; unlock it by hand and re-run (this kit never bypasses a lock screen)"
    exit 3
  fi
}

installed_code() { adbs "$1" shell dumpsys package "$PKG" 2>/dev/null | tr -d '\r' | sed -n 's/.*versionCode=\([0-9]*\).*/\1/p' | head -1; }
installed_name() { adbs "$1" shell dumpsys package "$PKG" 2>/dev/null | tr -d '\r' | sed -n 's/.*versionName=//p' | head -1; }

shot() { adbs "$1" exec-out screencap -p > "$2"; }

# ui_tap SERIAL REGEX [first|last]: tap the centre of the first/last element
# whose text or content-desc matches REGEX (case-insensitive). Exit 1 if none.
ui_find() {
  local s="$1" re="$2" which="${3:-first}"
  adbs "$s" shell uiautomator dump /sdcard/gn-ui.xml >/dev/null 2>&1 || return 1
  adbs "$s" exec-out cat /sdcard/gn-ui.xml | python3 -I -c '
import re, sys, xml.etree.ElementTree as ET
pat, which = re.compile(sys.argv[1], re.I | re.M), sys.argv[2]
try:
    root = ET.fromstring(sys.stdin.read())
except ET.ParseError:
    sys.exit(1)
hits = []
for n in root.iter("node"):
    label = (n.get("text") or "") + "\n" + (n.get("content-desc") or "") + "\n" + (n.get("class") or "")
    if pat.search(label):
        m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", n.get("bounds") or "")
        if m:
            x1, y1, x2, y2 = map(int, m.groups())
            if x2 > x1 and y2 > y1:
                hits.append(((x1 + x2) // 2, (y1 + y2) // 2, label.strip().split("\n")[0] or "?"))
if not hits:
    sys.exit(1)
x, y, label = hits[0] if which == "first" else hits[-1]
print(x, y, label)
' "$re" "$which"
}

wait_for() { # serial regex seconds -> prints the matching label line
  local s="$1" re="$2" max="$3" i=0 out
  while [ "$i" -lt "$max" ]; do
    out="$(ui_find "$s" "$re" first)" && { echo "$out"; return 0; }
    sleep 2; i=$((i + 2))
  done
  return 1
}

tap_text() { # label serial regex [first|last]
  local label="$1" s="$2" re="$3" which="${4:-first}" hit x y
  hit="$(wait_for "$s" "$re" 20)" || fail "$label" "no element matching /$re/ within 20 s on the screen"
  [ "$which" = last ] && hit="$(ui_find "$s" "$re" last)"
  x="${hit%% *}"; hit="${hit#* }"; y="${hit%% *}"
  adbs "$s" shell input tap "$x" "$y"
}

pair_shot() { # name  -> NAME-4a.png, NAME-7a.png, NAME-side.png
  local n="$1"
  shot "$SERIAL_4A" "$OUT/$n-4a.png"; shot "$SERIAL_7A" "$OUT/$n-7a.png"
  ffmpeg -loglevel error -y -i "$OUT/$n-4a.png" -i "$OUT/$n-7a.png" \
    -filter_complex "[0:v]scale=-2:1200[a];[1:v]scale=-2:1200[b];[a][b]hstack=inputs=2" \
    -frames:v 1 "$OUT/$n-side.png" 2>/dev/null || say "ffmpeg missing: no side-by-side for $n"
}

# ---- 1. phones: connect, take the lab lock, check not locked -----------------
say "output folder: $OUT"
if [ "$BUILD_ONLY" = 0 ]; then
  connect_phones
  take_lock "$PHONE_LOCK" 600 || fail "phone lock" "$PHONE_LOCK is held by another run"
  ensure_unlocked 4a "$SERIAL_4A"
  ensure_unlocked 7a "$SERIAL_7A"
  record PASS "phones ready" "4a $SERIAL_4A and 7a $SERIAL_7A awake and unlocked; host=$HOST"
  adbs "$SERIAL_4A" logcat -b crash -c; adbs "$SERIAL_7A" logcat -b crash -c
fi

# ---- 2. build ---------------------------------------------------------------
if [ "$SKIP_BUILD" = 0 ]; then
  [ -f "$ROOT/.env.local" ] || fail "build" "$ROOT/.env.local missing (copy it from the main checkout; it holds the VITE_FIREBASE_* values)"
  [ -d "$ROOT/node_modules" ] || fail "build" "$ROOT/node_modules missing (npm ci, or clone it from a sibling checkout)"
  JAVA_HOME="$(/usr/libexec/java_home -v 21 2>/dev/null)" || fail "build" "JDK 21 not found (java_home -v 21)"
  export JAVA_HOME
  SHA="$(git -C "$ROOT" rev-parse --short HEAD)"
  # Installs over the phones' current build must have a higher versionCode.
  if [ "$BUILD_ONLY" = 0 ]; then C4="$(installed_code "$SERIAL_4A")"; C7="$(installed_code "$SERIAL_7A")"; else C4="${VERSION_CODE:-1}"; C7=0; fi
  CODE=$(( $( [ "${C4:-0}" -gt "${C7:-0}" ] && echo "${C4:-0}" || echo "${C7:-0}" ) + 1 ))
  take_lock "$HEAVY_LOCK" 900 || fail "build" "$HEAVY_LOCK is held by another heavy step"
  say "building $SHA as versionCode $CODE (web build, cap sync, gradle)"
  ( cd "$ROOT" && npm run build >"$OUT/build.log" 2>&1 && npx cap sync android >>"$OUT/build.log" 2>&1 ) \
    || fail "build" "web build or cap sync failed; see $OUT/build.log"
  # The versionCode bump lives only in a scratch copy; the worktree stays clean.
  SCRATCH="$CACHE/scratch"
  mkdir -p "$SCRATCH"
  rsync -a --delete --exclude=/build --exclude=/app/build --exclude=/.gradle "$ROOT/android/" "$SCRATCH/android/"
  ln -sfn "$ROOT/node_modules" "$SCRATCH/node_modules"
  GRADLE="$SCRATCH/android/app/build.gradle"
  BASE_NAME="$(sed -n 's/.*versionName "\(.*\)".*/\1/p' "$GRADLE" | head -1)"
  sed -i '' -e "s/versionCode [0-9]*/versionCode $CODE/" -e "s/versionName \".*\"/versionName \"$BASE_NAME-$SHA\"/" "$GRADLE"
  ( cd "$SCRATCH/android" && ./gradlew assembleDebug >>"$OUT/build.log" 2>&1 ) \
    || fail "build" "gradle assembleDebug failed; see $OUT/build.log"
  APK="$CACHE/game-night-$SHA.apk"
  cp "$SCRATCH/android/app/build/outputs/apk/debug/app-debug.apk" "$APK" || fail "build" "no debug APK produced"
  rmdir "$HEAVY_LOCK" 2>/dev/null && HELD=("$PHONE_LOCK")
  record PASS "build" "$(basename "$APK") ($(wc -c <"$APK" | tr -d ' ') bytes, versionCode $CODE)"
else
  [ -n "$APK" ] || APK="$(ls -t "$CACHE"/game-night-*.apk 2>/dev/null | head -1)"
  [ -f "$APK" ] || fail "build" "--skip-build needs --apk FILE or a previous build in $CACHE"
  record PASS "build" "skipped, reusing $(basename "$APK")"
fi

if [ "$BUILD_ONLY" = 1 ]; then say "build-only: APK at $APK"; exit 0; fi

# ---- 3. install on both (adb -r keeps the guest profile) -----------------------
for l in 4a 7a; do
  s="$(serial_of "$l")"
  out="$(adbs "$s" install -r "$APK" 2>&1 | tail -2 | tr '\n' ' ')"
  case "$out" in *Success*) record PASS "install $l" "$(installed_name "$s") / code $(installed_code "$s")" ;; *) fail "install $l" "$out" ;; esac
done

# ---- 4. launch both from a clean app state -----------------------------------
for l in 4a 7a; do
  s="$(serial_of "$l")"
  adbs "$s" shell am force-stop "$PKG"
  adbs "$s" shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
done
for l in 4a 7a; do
  wait_for "$(serial_of "$l")" 'START A PARTY' 30 >/dev/null \
    || fail "home $l" "no START A PARTY on $l (guest setup unfinished or app stuck); see $OUT"
done
pair_shot 01-home
record PASS "home" "both phones show START A PARTY (01-home-*)"

# ---- 5. host starts the party ---------------------------------------------------
tap_text "start party" "$HOST_S" 'START A PARTY'
ROOM_LABEL="$(wait_for "$HOST_S" 'ROOM [A-Z0-9]{6}' 30)" || fail "start party" "no room code on $HOST after START A PARTY"
ROOMCODE="$(echo "$ROOM_LABEL" | grep -oE '[A-Z0-9]{6}$')"
[ -n "$ROOMCODE" ] || fail "start party" "could not read the room code from: $ROOM_LABEL"
sleep 2
pair_shot 02-party-created
record PASS "start party on $HOST" "room $ROOMCODE (02-party-created-*)"

# ---- 6. guest joins with the code --------------------------------------------------
tap_text "join room" "$GUEST_S" '^JOIN ROOM$' first
wait_for "$GUEST_S" 'JOIN A ROOM' 15 >/dev/null || fail "join room" "join sheet did not open on $GUEST"
sleep 1
tap_text "code field" "$GUEST_S" 'android\.widget\.EditText'
sleep 1
adbs "$GUEST_S" shell input text "$ROOMCODE"
sleep 1
pair_shot 03-code-typed
tap_text "join room" "$GUEST_S" '^JOIN ROOM$' last
wait_for "$GUEST_S" "ROOM $ROOMCODE" 30 >/dev/null || fail "join room" "$GUEST never reached room $ROOMCODE (03-code-typed-*)"
# The host sees the guest in seat 2 (not "away") once the connection is live.
wait_for "$HOST_S" 'seat 2(?!, away)' 30 >/dev/null || fail "join room" "$HOST never showed the guest as present in seat 2"
sleep 3
pair_shot 04-joined
record PASS "join from $GUEST" "$GUEST seated in room $ROOMCODE, seen on $HOST (04-joined-*)"

# ---- 7. crash buffers ------------------------------------------------------------------
for l in 4a 7a; do
  n="$(adbs "$(serial_of "$l")" logcat -b crash -d 2>/dev/null | grep -c .)"
  if [ "$n" = 0 ]; then record PASS "crash buffer $l" "empty"; else record FAIL "crash buffer $l" "$n lines (adb logcat -b crash -d)"; fi
done

say "done. room $ROOMCODE, screenshots + result.txt in $OUT"
