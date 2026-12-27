# Two-phone check

One command that puts the latest build on the Pixel 4a and the Pixel 7a, starts
a party on one, joins it from the other, and saves side-by-side screenshots.
It is phase 1 of the two-phone plan: it proves install, party create and join
across two real devices. It does not play a game, use voice or camera, or sign
in with Google.

```bash
scripts/two-phone-check.sh                 # build, install, 4a hosts, 7a joins
scripts/two-phone-check.sh --host 7a       # 7a hosts, 4a joins
scripts/two-phone-check.sh --skip-build    # reuse the newest APK from the last build
scripts/two-phone-check.sh --apk FILE      # install this APK (implies --skip-build)
scripts/two-phone-check.sh --build-only    # just build the APK, touch no phone
scripts/two-phone-check.sh --out DIR       # output folder (default ~/phone-lab-out/two-phone-<time>)
```

## Before you run it

- Both phones on the same Wi-Fi as the Mac, wireless debugging on, reachable at
  `192.168.1.14:5555` (4a) and `192.168.1.38:5555` (7a). Override with
  `PHONE_4A_SERIAL` / `PHONE_7A_SERIAL`. The 7a must be installed over Wi-Fi:
  its USB link drops on a 29 MB transfer.
- Both phones **unlocked**. The script wakes the screen and checks the
  keyguard, but never unlocks or bypasses it: a locked phone ends the run with
  `BLOCKED` and exit code 3.
- A guest already set up on each phone (home shows START A PARTY). Installs use
  `adb install -r`, so the existing guest and profile survive.
- For a build: `.env.local` (copy it from the main checkout), `node_modules`,
  and JDK 21 (`/usr/libexec/java_home -v 21`).

## What it does

1. Connects both phones, takes `~/.cache/fm-phone-lab.lock` for the whole run
   (released on exit, also on error), checks both are unlocked, and clears the
   crash buffers.
2. Builds: `npm run build`, `npx cap sync android`, then `gradlew assembleDebug`
   under `~/.cache/fm-heavy-step.lock`. The Gradle step runs in a scratch copy of
   `android/` under `~/.cache/game-night-two-phone/`, where `versionCode` is set
   to one more than the highest installed on either phone (and `versionName`
   gets the commit sha appended). Nothing in the repo is edited, so the worktree
   stays clean and the bump can never be committed.
3. Installs the APK on both phones with `adb install -r`.
4. Force-stops and launches the app on both; waits for START A PARTY.
5. Host taps START A PARTY and the script reads the room code from the screen.
6. Guest taps JOIN ROOM, types the code, taps JOIN ROOM again; the script waits
   for the room on the guest and for the guest to show as present in seat 2 on
   the host.
7. Checks `adb logcat -b crash` is empty on both.

Taps find elements by their text or content description through
`uiautomator dump`, so they follow the layout on both screen sizes (1080x2340
and 1080x2400) instead of using fixed coordinates.

## Output

The folder holds `result.txt` (one `PASS | FAIL | BLOCKED` line per step),
`build.log`, and for each of four moments a screenshot per phone plus a
side-by-side composite (4a on the left, 7a on the right):

| Moment | Files |
|---|---|
| Both phones on Home | `01-home-4a.png` `01-home-7a.png` `01-home-side.png` |
| Party created on the host | `02-party-created-*` |
| Room code typed on the guest | `03-code-typed-*` |
| Guest joined, both in the lobby | `04-joined-*` |

Composites need `ffmpeg`; without it the per-phone shots are still saved.

## Notes

- If `adb connect` answers "No route to host" while `ping` and `nc` work, the
  long-lived adb server has lost macOS local-network permission. The script
  falls back to a private adb server on port 5038 (it does not touch the shared
  one); to use it by hand, `export ADB_SERVER_SOCKET=tcp:localhost:5038`.
- First-run guests (name and look screens) are not automated: finish setup on
  the phone once, then run the script.
- Exit codes: 0 pass, 1 a step failed, 2 usage error, 3 a phone is locked.

## After every deploy (phase 5)

`npm run deploy` ends, after a successful production hosting deploy, with a
live-site check on the same two phones: `scripts/post-deploy-phone-check.sh`.
It uses phone **Chrome** (not the app) on the Pixel 4a and 7a and the same adb,
serial, lock and screenshot conventions as the APK check above.

What it does: opens the live site on both phones (tapping RELOAD past an
UPDATE READY banner), waits for Home (START A PARTY), starts a party on the
host phone (4a by default), opens the room URL on the other phone, waits for it
to be seated in seat 2 on the host, checks that the host has the party lobby's
game list ("Search N games") and the guest has the vote cards ("Vote for
GAME"), and checks `adb logcat -b crash` is empty on both. Chrome is read and
tapped through its DevTools socket (`scripts/phone-cdp.mjs`, `adb forward` to
`chrome_devtools_remote`), because Chrome 158 on the 4a does not expose the page to
uiautomator. The two phones are checked for different things because only the
host starts a game, so only the host has the list; guests vote. The check plays
no game. When it ends both phones are sent back to Home.

```bash
scripts/post-deploy-phone-check.sh                  # by hand, against the live site
scripts/post-deploy-phone-check.sh --host 7a        # 7a hosts, 4a joins
scripts/post-deploy-phone-check.sh --url URL        # another site (default https://game-night-91464.web.app)
scripts/post-deploy-phone-check.sh --out DIR --sha SHA
```

- **Never blocks a deploy.** The deploy's exit code is always firebase's own; a
  failing, blocked, skipped or crashed phone check only prints a result. It
  runs for production hosting deploys only (not `--only database`, another
  `--project`, or a preview channel) and is limited to 8 minutes.
- **Skip it:** `npm run deploy -- --no-phone-check` or `GN_SKIP_PHONE_CHECK=1`.
- **Exit codes:** 0 all steps passed, or SKIPPED (no adb or node, a phone not
  reachable, or `~/.cache/fm-phone-lab.lock` still held after
  `GN_PHONE_LOCK_WAIT` seconds, default 60; a `SKIPPED` line is printed and
  written to `result.txt`); 1 a step failed; 2 usage error; 3 a phone is locked
  (never unlocked by the script). It never runs `adb kill-server` or restarts
  adb; if the default server cannot reach a phone it uses a private server on
  `:5038`.
- **Results:** `~/.cache/game-night-two-phone/post-deploy-<short sha>-<timestamp>/`
  (or `--out`) holds `result.txt` (a `PASS | FAIL | BLOCKED | SKIP | SKIPPED`
  line per step) and side-by-side screenshots, 4a on the left and 7a on the
  right: `01-home-side.png`, `02-party-created-side.png`, `03-joined-side.png`,
  `04-switch-picker-side.png` (plus the per-phone files).
- The pure parts (deploy flags, "is this a production hosting deploy",
  result summary) live in `src/lib/postDeployCheckLogic.js`.
