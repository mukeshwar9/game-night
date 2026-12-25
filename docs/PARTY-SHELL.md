# Party shell (release 1)

A persistent header of up to four faces and a footer of chat, reactions and the mic/camera, around whatever game a party room is playing. It is the same element across game switches, BACK TO PARTY and the picker.

## Where it lives

| Piece | File |
|---|---|
| Rules: who gets the shell, the tile model, header views, ticker line, landscape | `src/lib/partyShellLogic.js` (+ test) |
| Rules: the chat drawer's heights, drag and tap | `src/lib/chatDrawerLogic.js` (+ test) |
| Header, footer, the three views | `src/components/PartyShell.jsx` |
| Footer row (ticker, two quick reactions, picker) and the chat drawer | `src/components/EmoteBar.jsx`, `variant="footer"` |
| Mic, camera, sheets, tile faces | `src/components/voice/VoiceShell.jsx`, `TileVideo.jsx` |
| Mount point | `src/pages/Game.jsx` (`withShell`, around both render branches, outside the `key={game.gameType}` tree) |
| Camera rules shared with the server | `src/lib/voiceLogic.js` (camera section) |
| Camera on the SFU | `src/lib/voice/sfuSession.js`, `voiceController.js`, `functions/voice.js` (`camOn`, `camOff`, video pulls) |
| E2E | `tests/e2e/party-shell.spec.js` (voice UI: `voice-ui.spec.js` with `VITE_VOICE_ENABLED=1`) |

The shell is active when `game.partyRoom === true`. In those rooms the in-page `EmoteBar` dock and `VoicePanel` strip are not drawn (the shell replaces them). Plain 2P rooms and non-party N-player rooms are unchanged.

## The fitted room

An active shell is exactly one screen tall (`100dvh`) and the page never scrolls. It is three bands: the faces, the game stage, the footer. Only the stage scrolls, inside itself, when a game is taller than its band; the board starts at the top of the stage, and a change of game scrolls the stage back there. Inside the shell the room page drops `min-h-screen`, puts the game name and room code in its header row (HOME is a ← there; it stands on plain ground, so it takes the theme's normal ink, not the ink a theme prints over its scene), and does not draw the 2P player cards: the two players' faces carry their X / O and match score instead. The footer's height is published as `--shell-bottom`, and the round-end bar (`GameStatus`) and the proposal banner dock above it. While the phone keyboard is up the shell pads itself by the keyboard's height. In a 2P game a member waiting for a seat reads their place (YOU'RE NEXT IN LINE) in the stage, under the header row; it is not a toast, because a toast lands on the faces.

## Behaviour decisions (captain's picks)

- The header draws at most four faces. With more people, the two players (or a party game's turn holder or artist) come first, then you, then join order, and each keeps their own seat number. A party holds four; one that began as a party game's own room has no saved size, so its lobby also keeps everyone already in it.
- Header has two views, big tiles and a 64 pt face strip, flipped by the player with the toggle at any moment. Nothing switches by itself. The pick is remembered per device (`gn-party-shell-view`). A minimise folds the strip to a 30 pt row of dots for the visit only (a stored fold opens as the strip next time), and the dots row marks any other player whose camera is on with CAMERA ON · TAP TO SEE (your own camera does not count; a short landscape phone, which stays folded, says TURN UPRIGHT TO SEE and the tap does nothing).
- Exception: a phone turned sideways (`(orientation: landscape) and (max-height: 500px)`) has no height for faces, so it draws the dots row until upright. The stored pick is not changed. Tablets and upright phones use the picked view.
- Chat drawer: the footer pulls up to three heights, closed (the one-line footer), half open (the last lines and quick phrases on screen, the stage shrinks above them) and open (mostly chat, the game in a short band on top). Only the player moves it: drag the handle, tap it (one step up, from the top it closes), tap the chat line (opens half way) or ✕. A new message never opens it. The height is remembered per device (`gn-party-chat-drawer`). Real-time arenas and races (`realtime` / `race` in the registry) have no half stop, and a room without chat stays closed; there the drawer draws the nearest lower height and the stored pick is not changed. Lines on screen in the drawer count as read. The chat sheet is not used in party rooms any more.
- Voice: open mic, **muted on join**. A resume after the app was in the background keeps the player's choice.
- Camera: off every session, started only by the player's tap after an explainer sheet. The camera button shows before voice is joined; turning it on outside voice joins listen only (no mic prompt), and leaves again if the camera then fails. LISTEN ONLY is chosen only on the first JOIN VOICE sheet; after that the mic button joins with the mic, and a listen-only player turns the mic on from the speaker button or the YOU sheet (leave and rejoin with the mic, the camera comes back). A join the camera opened does not count as seeing the JOIN VOICE sheet, so that player sees it before the mic first turns on. The default audience is `CAM_SHOW_EVERYONE_BY_DEFAULT` in `src/lib/voiceLogic.js`. The camera stops on leave, in the background, on a weak link and when the host turns cameras off. Whole party by default: everyone in the private party sees your video, and the "ONLY FRIENDS CAN SEE ME" tick in the camera sheet (or the YOU sheet row) narrows it to people on your friends list (`friends/{you}/{viewer}`), the server's friends-first rule (`voice/{gameId}/{uid}/camAll` is false then). The audience is always visible: your own tile shows SEEN BY EVERYONE or ONLY FRIENDS CAN SEE YOU while your camera is on, and a non-friend viewer sees CAMERA IS FRIENDS ONLY on that person's tile instead of a silent avatar (`cameraOwnerLabel` / `cameraViewerLabel`; the viewer label is skipped for friends, per-viewer hides and cameras-off). Private (non-public) party rooms only, 13+ through the existing birth-year gate, per-viewer HIDE THEIR VIDEO and HIDE ALL VIDEO, host switch `games/{gameId}/camerasOff`.
- Weak link: two weak samples (RTT over 700 ms, send estimate under 120 kbps, or 15% loss) pause video, receiving and sending; three good ones bring receiving back. The camera restarts only when the player taps it. Voice is never dropped for video.
- Not done in release 1 (design only): the landscape left rail for arenas (needs the arena pages and the portrait manifest lock reworked), reaction combos under faces, the one-time "MORE ROOM? SWITCH TO STRIP" tip.

## Config the captain must supply

Voice and video stay off until these exist; with them missing nothing is broken, the controls just do not appear.

1. A Cloudflare Realtime SFU app: create it in the Cloudflare dashboard (Realtime > SFU), note the **App ID** and **App Secret**.
2. Functions secrets (needs Secret Manager, Blaze plan): `firebase functions:secrets:set CF_SFU_APP_ID` and `CF_SFU_APP_SECRET`. Optional TURN for networks that block UDP: `CF_TURN_KEY_ID` and `CF_TURN_TOKEN` (strongly recommended for video; mobile carriers often need it).
3. Functions environment (`functions/.env` or deploy params): `VOICE_ENABLED=1`, `VOICE_SECRETS=1`, and `VOICE_TURN=1` if TURN is set.
4. Client build environment: `VITE_VOICE_ENABLED=1` (`.env.local` or the hosting build).
5. Deploy rules, functions and hosting together (`database.rules.json` gained `voice/{gameId}/{uid}/cam`, `camAll` and `games/{gameId}/camerasOff`).

## Known limits to know about

- `camerasOff` is writable by any party member, like `locked` (the host UI is the gate). Real enforcement of the host flag is in the function (no `camOn`, no video pulls) and the `cam` rule, but a non-host member could flip the flag back by hand. Tighten with a host-only rule if that matters.
- The round-end bar and the proposal banner dock above the footer (`--shell-bottom`); no other game draws a fixed bar at the bottom today. A new one must use the same variable.
- Games are not scaled into the stage: a game taller than the stage (setup screens, Battleship, Side Kick's lobby, Word Hunt's score rows above the letters on a 360x740 phone with big tiles) scrolls inside the stage. Pages that size themselves from the window (Pong's inline court, Sketch's canvas) subtract `--shell-bottom`.
- In the open drawer the game is not shrunk to a picture; its band shows the top of the stage, which scrolls.
- The dots row shows whose turn it is but not the 2P score.

## Needs real devices (cannot be checked by the unit, rules or e2e tests)

- The Cloudflare SFU camera path end to end: `camOn` offer/answer, retiring a stopped camera section and turning the camera on a second time in the same session, pulling audio and video in one batch, a pull while the publisher turns the camera off.
- Four phones, two networks: voice and video together, echo, heat, battery and data use (about 0.2–0.5 GB per player-hour at 240p/15 fps by the design estimate).
- Camera permission prompts and the blocked-camera note on iOS Safari/PWA and Android Chrome; the camera ending when the app is backgrounded; weak-signal fallback on a throttled link.
- Reactions floating from tile faces with the shell header sticky on iOS (safe-area insets).
