# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # dev server at http://localhost:5173 (uses .env.local — a real project)
npm run dev:emu    # dev server against the local emulators (.env.emulator, demo- project)
npm run emulators  # Auth + Realtime Database emulators; Java 21 and the CLI come from a shared cache if not installed (scripts/emulator-tools.mjs)
npm run build      # production build (dist/)
npm run lint       # ESLint; unchanged files come from a cache (npx eslint . skips it)
npm run typecheck  # tsc over src/lib (files opt in with // @ts-check)
npm test           # Vitest — pure logic in src/**/*.test.js
npm run test:rules # database.rules.json tests on the Database emulator
npm run test:e2e   # Playwright on the emulators; `npm run test:e2e -- tests/e2e/<spec>.js`
npm --prefix functions test   # Cloud Functions tests
npm run shot -- /games --theme midnight        # screenshots in one command (emulators, app, browser, all stopped after)
npm run shot -- --room "Connect Four"          # a two-player room, one picture each; --steps <file.mjs> drives the pages
```

Coverage: pure logic (Vitest), security rules (`tests/rules/`) and real multiplayer flows (`tests/e2e/`, one browser context per player — same-browser tabs share the auth uid, so manual two-player testing needs a private window). Rules changes must come with a rules test; flows that touch several clients should get an e2e spec. `test:rules` and `test:e2e` move to free ports by themselves when another checkout holds 9000/9099/5190; to choose them, set `FIREBASE_CONFIG_FILE` and `E2E_DB_PORT`/`E2E_AUTH_PORT`/`E2E_PORT` (`tests/e2e/emulator.js`).

### What to run locally

CI runs every check on every pull request, so a local run only has to cover what the change can break:

- Always: `npm run lint`, `npm run typecheck`, `npm run test:changed` (the unit tests whose imports reach your change, plus every test that reads files directly).
- `database.rules.json`: `npm run test:rules`.
- A screen or room flow: the e2e specs that open it. Find them by the game's name or the component's test id in `tests/e2e/`; add `-g "<title>"` to repeat one test.
- The whole unit or browser suite only when the change reaches everything: the room shell, `games.js`, a shared primitive, a dependency or the test setup. The browser suite takes about 20 minutes.

Run one heavy command at a time, and stop dev servers, emulators and browsers when you are done with them.

### Traps agents have hit

- Stopping a process: never `pkill -f <words>` with words that appear in your own command; the shell running it matches and dies (exit 144). Write `pkill -f '[v]ite preview'` or kill the PID. A hook in `.claude/settings.json` refuses the self-matching form.
- A throwaway script that imports `src/`: run it as `node --import ./scripts/src-imports.mjs <script.mjs>`. Plain `node` fails on the extensionless imports.
- How-to-play pictures: changing a demo, its board, the logic they import or the theme CSS can leave the stills in `public/rule-media/` stale, which fails CI. `npx vitest run src/lib/ruleMediaLogic.test.js` names them; recapture as in `scripts/rule-media/README.md`, and say so when you report such a change.

The eval that measures these, and any other change to this file, `.claude/` or the tools they name: `evals/agents/README.md`.

## Environment

Copy `.env.local.example` to `.env.local` and fill in Firebase config values (`VITE_FIREBASE_*`) for a real project, or use `npm run dev:emu` with the committed `.env.emulator`. Optional: `VITE_APPCHECK_SITE_KEY` (App Check), `VITE_TURN_URLS` / `VITE_TURN_USERNAME` / `VITE_TURN_CREDENTIAL` (TURN for WebRTC).

## Architecture

This is a React + Vite PWA. All multiplayer state lives in **Firebase Realtime Database**; `database.rules.json` is the trust boundary. Cloud Functions in `functions/` (Node 22, Blaze plan) run server-side: hourly room cleanup, `creditMatchResults` (writes the leaderboard after re-checking board-game winners), `sendInvitePush` / `sendFriendRequestPush` / `sendJoinedPush`, `cleanupDeletedAccount`, `linkPreview` (chat previews of `/game/` links; a Hosting deploy takes it along), and `moderateChatMessage` / `triageReport` (chat log pruning; TypeSafe Jev moderation and report triage, off until a key is configured) (`functions/README.md`).

### Layout

- `src/lib/*Logic.js` — pure game/commit logic, no DOM/Firebase/React, `.test.js` beside each. See `.claude/rules/game-logic-rules.md`.
- `src/components/` — board/arena components (rendering only, no rules).
- `src/pages/` — whole games (one page per game, wires board + logic + Firebase together), plus each game's `/demo` bot-play page.
- `src/lib/games.js` — the `GAME_TYPES` registry; the single source of per-game config. `hidden: true` keeps a game out of every list while its links and rooms still open; lists read `LISTED_GAMES`, counts `GAME_COUNT`, card names `cardName()` (`lineup.test.js`). Custom pages (`Page`) and boards (`BoardComponent`) are lazy (`lazyWithRetry`), and so is each entry's logic-backed `setup` (`src/lib/gameSetup/`: move hooks, `startRound`, starting state), merged in by `loadGameSetup(type)` before `freshGameState` or the room uses it. See `.claude/rules/adding-a-game-rules.md`.
- `src/pages/Game.jsx` + `src/hooks/room/` — the room shell: session/seat claims, per-connection presence, proposals, abandon recovery, floats. `src/lib/matchRules.js` is the match-end rule, shared with `functions/`.
- Shared primitives: `detMath.js` (engine-independent trig + `mulberry32` for replayed sims; Animal Stack's vendored planck.js uses it — regenerate with `scripts/vendor-planck.mjs`), `commit.js` (commit–reveal), `sealed.js` + `useSealKey` (per-player encryption), `coordinator.js` (online-aware host), `timerScale.js`, `seenHistory.js`, `normalize.js`, `useServerClock`, `RoundEndPanel`, `teams.js`, `raceLogic.js` + `RaceShell`, `motion.js` (motion tokens and springs; `.claude/rules/motion-rules.md`).
- Focus mode and zoom: registry `focus: true` puts a standard board on `FocusStage` (full-screen stage, HUD, scale-to-fit; real fullscreen where the browser allows, CSS-only on iPhone) from `Game.jsx` and `BotBoardDemo`; dense boards wrap their grid in `ZoomViewport` (drag/pinch/wheel/− FIT +), built on `useBoardCamera` + `boardCameraLogic.js` (Arrows still has its own camera, `arrowsCameraLogic.js`). Custom pages go full screen in place through `FocusFrame` (`FocusStage.jsx`; real-time arenas and registry `focusPage: true`, see `canFocusPage`); the page stays mounted so a sim or peer link survives.
- Party shell: party rooms (`game.partyRoom`) get a persistent header of up to four faces, the viewer's always among them (big tiles or strip, manual toggle) and a footer (chat ticker, reactions, mic, camera) mounted by `Game.jsx` outside the `gameType`-keyed tree: `PartyShell.jsx`, `voice/VoiceShell.jsx`, rules in `partyShellLogic.js`; voice/camera ride the Cloudflare SFU (`voiceLogic.js`, `functions/voice.js`). `docs/PARTY-SHELL.md` has the decisions, config and device-test list.
- Audio: `sounds.js` (SFX) and `music.js` (procedural background music, on by default, starts on the first tap) share one context (`audioContext.js`). A page declares its music with `useMusicScene('lobby'|'wait'|'game'|'results', gameType)`; in-game tracks follow the registry `category` (or an optional `music:` field, see `musicLogic.js`).

### Data model

Each game is a node at `games/{gameId}` in Firebase:

```
gameType:    any GAME_TYPES type (src/lib/games.js)
status:      "waiting" | "playing" | "finished"
board:       string[9] (TTT) | string[42] (Connect Four) | string[84] (Dots & Boxes edges) — '' for empty, 'X'/'O' for occupied; absent for hangwoman
boxes:       string[36] (Dots & Boxes only) — box ownership, '' / 'X' / 'O'; null/absent for other game types
currentTurn: "X" | "O"                                     (absent for hangwoman)
winner:      "X" | "O" | "draw"  (absent until game ends)
winningLine: number[3]            (absent until game ends; absent for dotsandboxes — no line concept)
createdAt:   timestamp
players:
  X: { name, joinedAt, playerId }
  O: { name, joinedAt, playerId }   (absent until second player joins)
scores:
  X: number
  O: number
presence:
  X: { online: boolean }
  O: { online: boolean }
proposal: { action: 'playAgain'|'newMatch'|'switch', gameType, by, declined } — rematch/switch consent handshake; absent when none pending; cleared (null) by every apply/reset write
```

Room chat and reactions: `chatLog/{pushId}` and `emotes/{pushId}` (append-only, pruned; per-match, in `FIELD_NULLS`). Every send also stamps `chatLast/{uid}` / `emoteLast/{uid}` with server time in the same write — the rules rate-limit on it (`tests/rules/chat.test.js`). The legacy single `emote` slot is still read for old clients. The moderation function may set `hidden` on a line; clients skip hidden lines. The dock, chat sheet and floats are `EmoteBar` / `ChatSheet` / `ReactionFloats` (floats anchor to `PlayerCard`'s `data-seat-card`); a registry `chatLocked(game, uid)` hook (Sketch) replaces the chat input with a reason.

Arrival: the client that fills a turn-based duel's second seat stamps `startsAt` (server time) in the same patch that starts the room; both clients derive the 3·2·1 and the "NAME IS HERE!" banner from it (`arrivalLogic.js`, `useArrival`, `ArrivalMoment`) and moves wait client-side only. A guest on the invite screen writes the anonymous `arriving/{uid}` server timestamp (`useArrivingSignal`) that the waiting host reads as "SOMEONE OPENED YOUR LINK". Both keys are in `FIELD_NULLS`, so a rematch has no countdown.

Party games key `players` by uid instead of X/O. Presence is per connection (`presence/{seat}/conns/{pushId}`, `players/{uid}/conns`); a seat is online if any connection exists (`presenceLogic.js`). Spectators write `spectators/{uid}`. Room-level keys that must **survive switches and NEW MATCH** stay out of `FIELD_NULLS`: `night`, `queue`, `vote` (party lobby's next-game vote, `partyVoteLogic.js`), `partyRoom`, `hostUid`, `locked`, `timerScale`, `seen/{deck}`, `sealKeys/{uid}`. Per-match keys that reset are in `FIELD_NULLS` (e.g. `nightMark`, `kicked`, `raceResult`, `pieSwap`).

Hangwoman has no `board`/`currentTurn`; it stores a `round` sub-node instead (`setter`, `phase`, `wrongCount`, `wordLength`, `commitment`, `guesses`, `reveal`, `result`, `turns`, `wordRule`, `verified` — see `src/pages/HangmanGame.jsx` and `docs/HANGMAN.md`). The room-level `hangwomanAnyWord` house rule is deliberately kept out of `FIELD_NULLS`. The word never touches Firebase until reveal: the setter keeps it in sessionStorage and publishes a salted SHA-256 commitment (`src/lib/commit.js`); the guesser's client verifies the reveal against the commitment and all recorded answers.

**Dots and Boxes** default is `dotsandboxes` (`board: string[84]`, `boxes: string[36]`, clinch 19). Compact mode `dotsandboxes4` is 4×4 (`board: string[40]`, `boxes: string[16]`, clinch 9). Horizontal edges on 6×6: 0–41 `row*6+col`; vertical 42–83 `42+row*7+col`. `currentTurn` does **not** flip when a move completes ≥1 box (extra turn). The round ends on majority or a full-board draw (18–18 / 8–8). There is no `winningLine`.

**SOS** uses `board: string[49]` — each cell holds `''` | `'S'` | `'O'` (board letters, not player symbols), row-major in a 7×7 grid. `sosLines: [{ cells: [a,b,c], by: 'X'|'O' }]` is an append-only record of completed S-O-S sequences (absent/null when none yet — Firebase deletes empty arrays; always normalize on read with `normalizeSosLines()`). Round scores are derived: X's count = lines where `by === 'X'`. When a move completes ≥1 SOS, `currentTurn` stays on the mover (extra turn); otherwise it flips. The round ends when all 49 cells are filled: most SOS sequences wins; equal → draw. There is no `winningLine`.

**`gameType` is mutable.** Any player can switch the room to a different game from an end-of-game screen (propose-and-accept in 2P rooms; party rooms can also switch into 2P games with winner-stays seating, see `nightLogic.js`). `freshGameState()` in `src/lib/games.js` is the single source of per-game initial state — used by game creation (`Home.jsx`) and switching; it relies on `null`s to delete the other game's keys. Clients follow automatically: `Game.jsx` remounts the whole game tree via `key={game.gameType}`. Per-game config (board size, move logic, win function, board component, layout width) lives in the `GAME_TYPES` registry in `src/lib/games.js` and is looked up via `getGameConfig(type)` — `Game.jsx` should contain no per-game branches; the few left (Pong, word games, Arrows) are pending registry hooks.

**Firebase read/write conventions** (null-deletes-keys, `''` vs `null`, normalizing sparse reads, race-safe seat claims): see `.claude/rules/firebase-rules.md`.

### Player identity

Identity is the **Firebase Auth uid**. Every visitor is signed in **anonymously** on boot (a real uid, no login UI); they can optionally **upgrade** to a permanent Google account via `linkWithPopup`, which keeps the same uid so profile/avatar/friends carry over and become cross-device. The auth layer lives in `src/lib/auth.js` (`authReady`, `getUid`, `upgradeWithGoogle`, `signOutToGuest`) and `src/lib/AuthContext.jsx` (`useAuth()` → `{ uid, user, profile, isAnonymous, upgrade, signOutToGuest }`). `App` is gated behind `authReady()` (a "CONNECTING…" splash) so a uid is always available before any page renders.

- `getPlayerId()` (`src/lib/playerId.js`) returns the auth uid (falling back to a legacy localStorage UUID only if Auth is unavailable). All seat-claim/reclaim logic keys off it unchanged.
- `playerName` / `playerAvatar` — display name + avatar key, mirrored to `localStorage` from the profile for synchronous reads in `Home`/`Game`; the source of truth is `users/{uid}` (public copy in `profiles/{uid}`).
- `game-{gameId}` — `{ symbol: "X"|"O"|null }` for the current game slot (sessionStorage)
- `hangwoman-word-{gameId}` — `{ word, salt }`, the setter's secret; tab-local, so a setter who reloads in a new tab loses the word and must concede the round

The creator is always X; the first person to join an open O slot becomes O; everyone else is a spectator (`symbol: null`). A guest takes the second seat and starts the room in one write that the rules refuse once the seat is taken; other seat claims (party, a freed seat, a public-lobby join) use a Firebase `runTransaction`. Player slots also store `avatar`. Reopening the invite link reclaims your seat via the uid. Only room members may write a room; see `database.rules.json` for what non-members (joiners, spectators) may write.

### Profiles, friends & invites (social layer)

A persistent social layer keyed by uid lives in `src/lib/social.js` (data) with pages `src/pages/Profile.jsx` and `src/pages/Friends.jsx`, `src/components/Avatar.jsx` (kit looks, `K1…` strings, in `src/lib/avatarKit/`; legacy ids in `src/lib/avatars.js`) and `src/components/InviteFriendModal.jsx`. Nodes (rules in `database.rules.json`, tests in `tests/rules/`):

```
users/{uid}:        { displayName, nameLower, avatar, code, isAnonymous, stats, matches, admin, lastFeedbackAt, … }  // owner-only
profiles/{uid}:     { displayName, nameLower, avatar }        // public to signed-in users; mirrored from users/{uid}
presence/{uid}:     { online, lastSeen }                      // owner + friends
codes/{CODE}:       uid                        // friend-code → uid index; claimed once via runTransaction
friends/{uid}/{friendUid}:        { since }    // written both directions on accept; needs a pending request
friendRequests/{uid}/{fromUid}:   { name, avatar, code, at }
invites/{uid}/{inviteId}:         { gameId, gameType, fromUid, fromName, fromAvatar, at }  // hidden after 24 h
leaderboard/{uid}:  written only by the creditMatchResults function (verified: true, verifiedWins)
dailyMemory/{date}/{uid}: { game, score, at, name, avatar }  // DAILY MEMORY result, written once (one try a day)
unlocks/{uid}:      { savedBadge: { at } }   // server-written cosmetic rewards (claimSavedBadge); owner-read
accountMerges/{guestUid}: { into, at }       // server-only audit of guest -> existing-account merges (mergeGuestAccount)
```

`ensureProfile()` (run from `AuthContext` on boot) creates `users/{uid}` if missing (a transaction that never overwrites a chosen name), allocates a 6-char friend code, and mirrors `profiles/{uid}` and `presence/{uid}` — so accounts migrate the first time they open a new build. Synced per-player localStorage caches (stats, matches, Arrows stars, memory bests) belong to the uid in `gn-cache-owner` (`playerCache.js`): a different uid clears them before any sync, and every upload checks the owner. Read other players through `getProfile` / `subscribeProfile` (public profile + presence); only your own uid reads `users/{uid}`. Names go through `sanitizeDisplayName` (`moderationLogic.js`).

**Setup prerequisites:** enable **Anonymous** + **Google** sign-in providers in the Firebase console, and deploy rules, functions and hosting together — the rules deny the old client's leaderboard writes and `profiles/` is filled by the new client.

### Real-time games

Pong, Snake, Tron, Sumo, Space Duel, Air Hockey, Puck Rush, Sticky Fingers, Quiver, Fender Bender, Bonk Buggies, Paint and Pac Mac change state ~60×/s, so gameplay does **not** go through RTDB. Firebase keeps the room (lobby, presence, score, game-over) and is the **WebRTC signaling channel**; frames travel peer-to-peer over an unreliable/unordered `RTCDataChannel`.

- **Pure sims:** `src/lib/*Logic.js` (`createState`, fixed-timestep `step(state, inputs, dt)`, `computeAI`, `getWinner`), unit-tested, no DOM/network.
- **Transport:** `src/lib/realtime/rtc.js`. Each connection attempt has an id (`signaling/attempt`, with offer/answer/ICE under `signaling/runs/{id}`); whoever starts an attempt (mount, reload, RETRY from either side) replaces the node and peers rebuild their `RTCPeerConnection` without remounting. A 500 ms ping doubles as a heartbeat: play pauses (`reconnecting`) when the peer is silent for 1.5 s, and WAIT / CLAIM WIN appears when their presence is offline. Pure state in `connectionLogic.js`, RTT/delay in `netLogic.js`, ICE config in `iceConfig.js` (public STUN; TURN from `VITE_TURN_*`; public rooms relay-only when TURN is set).
- **Touch to start:** TRON, SNAKE, SPACE DUEL and PAINT TURF hold on their first frame, solo and in a room, until the player touches (`useFirstTouch`, `StartPrompt`); a room also waits for the guest (`realtime/startGate.js`, `waitForTouch` on the realtime hooks).
- **Sync model (host-authoritative):** X hosts the sim and streams ~30 Hz snapshots; O predicts its own input. Pages may opt in to `equalizeHostInput` (host input delayed by RTT/2, capped at 60 ms). The host writes per-point scores to Firebase and finishes the round with a `runTransaction`, reusing the standard finish/win-effect machinery. No `currentTurn`, so turn-flip sounds stay silent.
- **Rendering:** DOM/CSS arenas themed with the `--c-*` vars (canvas only for the physics scenes of Animal Stack and Bonk Buggies); controls in `src/hooks/use*Controls.js`. `/demo` runs each sim against a local AI with no networking. Live P2P needs real two-device/two-network testing for NAT traversal.
- **Bonk Buggies specifics:** a planck.js world (vendored deterministic build, as Animal Stack) drives the whole match — rounds, points, side swaps, spare lid, loser's arena pick — inside the host's `bonkLogic.js` `step()`, which advances the world in place and returns the same state. `bonkNet.js` turns it into the plain `view` the canvas paints (`bonkDraw.js`, scene derived from `--c-*` tokens) and into the ~30 Hz snapshot; the guest never simulates and dead-reckons the view. A match is one room round (`SINGLE_ROUND_GAMES`); room keys are only `bonkScoreX`/`bonkScoreO` (in `FIELD_NULLS`).
- **Pong specifics:** `pongLogic.js` adds a `MODES` table (classic/chaos/pure/blitz; survival is solo-only), analog inputs in [-1, 1], power-ups, multi-ball (`state.balls` is an array), `getRoundWinner()` and a snapshot codec (`encodeSnapshot`/`decodeSnapshot`); sim events are relayed as `{t:'e', v:[…]}` so both sides get the same effects. Firebase keys `pongScoreX`/`pongScoreO` (per round) plus `pongMode`/`matchLength` (host's lobby picks, kept across rematches, cleared on game switch via `FIELD_NULLS`). `PongArena.jsx` (HUD + `fitCourt` sizing, rotates the court so the viewer's side is nearest) wraps `PongCourt.jsx`; effects in `usePongFx.js`. `/demo` pong is `src/pages/PongDemo.jsx` (bot at three skill levels, or SURVIVAL).
- **Lazy Susan** (`lazySusanLogic.js`) is the shared-plate exception: 2–4 seats on RTDB, not P2P, drawn on a canvas (`lazySusanDraw.js`) with every colour derived from the `--c-*` tokens (`lazySusanTheme.js`). The `round` holds no positions: each client derives the plate from seed + start time + claims, and a taken piece is a write-once `round/lsClaims/p{plate}_{piece}` that the rules refuse to overwrite. Scores are replayed from claims and misses, never reported.

- **Side Kick** (`sideKickLogic.js`, `docs/SIDE-KICK.md`) is a `race: true` room (RaceShell) that also runs a fixed three-race cup (`raceLogic.js` `CUP_RACES_BY_GAME`, `raceChampions`, the shell `decorate` hook) and draws a pseudo-3D road on a canvas (`components/sideKickRender.js`, colours from the `--c-*` tokens via `sideKickPalette.js`). Each phone simulates only its own bike and writes ~10 Hz reports under `round/stats/{round}/{uid}`; other riders are ghosts, a kick is a write-once `k/{n}` string the victim's phone applies, and the room coordinator's phone drives the bots (`bot1`..`bot3`).

- **ROW ROW** (`chopchop` id, `ROW_ROW` switch in `features.js`, `docs/ROW-ROW.md`) is Chop Chop's race drawn as a river on one canvas (`RowRowScene`); CPU boats replay the seed, so they never write.

- **Arrows Party** (`arrowsPartyLogic.js`, `docs/ARROWS-PARTY.md`) is a `race: true` room (RaceShell, 2–4 racers) where everyone clears the same seeded puzzle on one shared picture: each racer's zone is a copy made by `transformLevel` (rotate/mirror, arrows keep their index), walled off by void cells so no rival can block you, drawn by `ArrowsBoard` (`zones`, `rivals`, `home` props) with your zone at the bottom. The cup length is host-picked (`arrowsPartyConfig.rounds`, `cupRacesFor(type, room)`); only clear events travel (`round/stats/{round}/{uid}/g/{index}`, `m`, `fin`, `x`), plus optional sabotage crates (`round/drops`).

### Theming

All colors flow through CSS custom properties (`--c-*`) defined in `src/index.css`, with a `[data-theme="…"]` block per `THEMES` entry (`:root` holds MIDNIGHT's tokens as the cascade fallback; the app defaults to `matcha`). Registry + switching live in `src/lib/theme.js` (`THEMES`, `applyTheme`, `getStoredTheme`); `ThemeSwitcher` sits next to every mute button. Full conventions (hex-hardcoding ban, Tailwind semantic tokens, adding a theme, cursor exception): `.claude/rules/theming-rules.md`.

### Shared parts

Menus and shared game pieces build from `src/components/ui/`: `button` (main / second / quiet / danger; `only` when it is the view's one action; `busy` + `busyLabel` from `useBusy`), `icon-button` (with `CloseButton` and `BackButton`: sheets close with the cross, never the word), `choice-row`, `text-box`, `switch-row` and `panel` (groups only; no ledge). `/ui-gallery` (dev builds) shows each in every state and theme. `src/designRatchet.test.js` fails when a file gains a raw button, colour, text size or duration; after removing some, record it with `node scripts/design-ratchet.mjs --write`.

### Word games: shared building blocks

Word and party-word pages share these — use them instead of re-implementing:
- `useGameKeys` (`src/hooks/useGameKeys.js`) for physical keys — never a raw `window` keydown listener (the room chat shares the page; see `src/lib/keyGuard.js`).
- `src/lib/wordDenylist.js` for every word list: `isBannedWord` (never accept/serve/show) and `isFamilySafe` (required for anything a game serves or displays on its own).
- `src/lib/textMatchLogic.js` (`matchKey`, `isCloseMatch`) for free-text answers — plurals, spacing, articles and typos.
- `useServerClock` + `RoundTimer`, `WordFeedback`, `MatchScoreRail` (with registry `matchTarget`; set `hidePlayerCards` when the page renders the rail). Registry `coop: true` exempts a game from the CLAIM WIN banner and win/loss stats.
- Firebase `update()` rejects a patch holding both a path and its ancestor (`round` + `round/setter`); fold nested first-mover keys with `withFirstMover()` (`src/lib/games.js`).

### Async-action busy convention

Every button firing an async action follows the `useBusy()` pattern: synchronous busy flag, disabled state, "…ING" label, `toast.error` on failure. Full rule: `.claude/rules/async-busy-rules.md`.

### Adding a new game

The room/invite/Firebase/presence layer is game-agnostic; `src/lib/games.js`'s `GAME_TYPES` registry is the single source of per-game config, and `Game.jsx` needs no per-game changes. Full procedure and the `applyMove`/`boardProps` hooks for non-standard games: `.claude/rules/adding-a-game-rules.md`, or the `add-a-game` skill for a worked end-to-end walkthrough.

## Rules (`.claude/rules/`)

Enforceable conventions live here — always follow them:
- `theming-rules.md` — CSS custom properties, hex-hardcoding ban, Tailwind semantic tokens, adding a theme
- `firebase-rules.md` — null-deletes-keys, `''` vs `null`, normalizing sparse reads, race-safe claims
- `async-busy-rules.md` — the busy-flag convention for async actions
- `adding-a-game-rules.md` — the registry procedure, `applyMove`/`boardProps` hooks
- `game-logic-rules.md` — pure logic module placement and test-coverage requirement
- `motion-rules.md` — motion tokens, springs vs pixel steps, presses, overlays, reduced motion

## Prior reviews (`docs/reviews/2026-08/`)

Dated source reports behind `docs/REVIEW-2026-08.md`. Before reading any of them, see [`docs/reviews/2026-08/HOW-TO-READ.md`](docs/reviews/2026-08/HOW-TO-READ.md) for reading order — findings are a snapshot, not a live issue tracker.

## Skills (`.claude/skills/`)

- `add-a-game` — full end-to-end procedure for adding a new game, including what you get for free
- `game-thumbnail` — the rules every game picture follows
- `review-a-game` — checklist for reviewing any game in this repo, distilled from past review passes

## Maintaining this file

Keep this file for knowledge useful to almost every future agent session in this project.
Do not repeat what the codebase already shows; point to the authoritative file or command instead.
Prefer rewriting or pruning existing entries over appending new ones.
When updating this file, preserve this bar for all agents and keep entries concise.
