# Cloud Functions

Fifteen functions, exported from `index.js`. Cloud Functions need the **Blaze (pay-as-you-go) plan**. Every function has a `maxInstances` cap (`setGlobalOptions` in `index.js`, plus one per function), so a burst of room or invite writes cannot run up the bill.

| Function | Trigger | What it does |
|---|---|---|
| `cleanupStaleGames` | Every hour | Deletes rooms idle for a day, stale public listings and old invites, the `results/` record of every deleted room, and error-report buckets (`errors/{UTC day}`) older than the last 14 days. It never deletes leaderboard rows. |
| `creditMatchResults` (`results.js`) | Every write to `games/{gameId}/status` | Credits finished 2-player matches to `leaderboard/{uid}`, once per match, after re-checking the result. This is the only writer of `leaderboard/`. |
| `sendInvitePush` (`push.js`) | Create of `invites/{uid}/{inviteId}` | Sends the invite to the recipient's `users/{uid}/fcmTokens`, one message per token chosen by the record's `platform`. **Web** tokens (and records with no `platform`) get a **data-only** message (the service worker draws the notification, so there is no duplicate). **iOS and Android** tokens get a `notification` block plus `apns` / `android` settings, because a data-only push is silent on iOS; the data carries `gameId` and `url` for tap routing in the app. The link is `/game/{gameId}`. Dead tokens are removed. The client does not call anything: writing the invite is enough. |
| `sendFriendRequestPush` (`push.js`) | Create of `friendRequests/{uid}/{fromUid}` | "Alice wants to be friends on Game Night" to the recipient, same per-platform payloads as the invite push; a tap opens `/friends`. Skipped when the recipient blocked the sender. |
| `sendJoinedPush` (`push.js`) | Create of `games/{gameId}/players/O` | "Bob joined your room. Jump back in!" to the host (seat X) when the host has no live connection (shared the link and left the app). 2P rooms only; skipped for a finished room, the host's own second seat, or a blocked joiner. |
| `linkPreview` (`linkPreview.js`) | HTTPS, through the Hosting rewrite of `/game/**` | Serves the deployed `index.html` with its preview tags naming the room's host, game and seats left. See *Link previews*. |
| `errorDigest` (`errorDigest.js`) | Every day 07:00 UTC | Summarises yesterday's `errors/{day}` bucket into `errorDigests/{day}` (total, accounts, top messages, per game and per build, and which messages are new versus the previous digest; admin-readable, kept 60 days). On an alert it writes a `logger.error` entry with `alert: true` and, if `ERROR_DIGEST_WEBHOOK_URL` is set, posts the summary there. |
| `cleanupDeletedAccount` (`deleteAccount.js`) | Firebase Auth user deleted | Removes what an account owned: the server-only `leaderboard/{uid}` and `entitlements/{uid}` rows, its DAILY MEMORY results and anything the app's "Delete my data" did not get to. It first cancels the account's Game Night Pass subscription. |
| `createCheckout`, `createPortalSession` (`billing.js`) | Callable | A Paddle checkout URL for a product (Google account and 13+ age answer required) and a link to Paddle's customer portal. |
| `paddleWebhook` (`billing.js`) | HTTPS | Verifies the `Paddle-Signature`, applies the event once, and writes `entitlements/{uid}` (pass, packs, Supporter) and the public badge copy. |
| `createRazorpayOrder`, `verifyRazorpayPayment` (`razorpay.js`) | Callable | For buyers paying in rupees: a Razorpay order at the catalog's INR price (same Google account and age checks), then a check of Checkout's signature and the captured payment that grants the item. |
| `razorpayWebhook` (`razorpay.js`) | HTTPS | Verifies `X-Razorpay-Signature`; `payment.captured` / `order.paid` grant and a full `refund.processed` revokes, once per payment id, through the same `applyPlan` as Paddle. |
| `syncAdminAccess` (`billing.js`) | Callable | Sets `entitlements/{uid}/admin` and a `premiumAdmin` claim for verified emails in `ADMIN_EMAILS`, so admins see every premium item in production. |
| `mergeGuestAccount` (`accountMerge.js`) | Callable | Called by a Google account right after it signs into an existing Game Night uid from a guest session. Takes `{ guestIdToken }` (the guest's ID token, captured before the switch); verifies it is an anonymous token for a different uid, then folds the guest's stats, match history (50 newest), Arrows solo progress, Memory bests and friends (not already friends, not the account itself, no block either way) into the account. Name, avatar, friend code and purchases are never merged. Idempotent per guest uid through the audit row `accountMerges/{guestUid}` (returns `{ merged: false, reason: 'already-merged' }`); a failed write releases the claim so the client can retry. Pure rules in `mergeGuest.js`. |
| `claimSavedBadge` (`accountMerge.js`) | Callable | For a non-anonymous caller: sets `unlocks/{uid}/savedBadge = { at }` once and returns `{ granted: true, at }` (repeat calls return the original `at`). Cosmetic sign-up reward, no gameplay effect. `unlocks/{uid}` is owner-readable and never client-writable; it is removed by `cleanupDeletedAccount`. `accountMerges` is audit-only (no client access) and is kept after account deletion: it is keyed by a dead guest uid and holds no profile data. |
| `moderateChatMessage` (`chatModeration.js`) | Create of `games/{gameId}/chatLog/{msgId}` | Prunes the room's chat log back to 30 lines (clients prune too; this catches one that doesn't). When a TypeSafe key is configured it also asks Jev for a typed judgment of the new line in context (category, severity, aimed at a player) and applies the policy in `src/lib/chatModerationLogic.js`: a confident serious call sets `hidden` on the line and counts a strike in `moderation/{uid}`, and both hidden and uncertain lines are queued in `feedback/` (by `auto-moderation`) for an admin. |
| `triageReport` (`chatModeration.js`) | Create of `feedback/{id}` | For a player report, when a TypeSafe key is configured: asks Jev for category, severity and whether the attached chat context supports the report, and stores it as `triage` (with a `priority`) so the admin inbox can sort by it. |

Payments run against Paddle's sandbox unless `PADDLE_ENV=production`. Configuration (`PADDLE_PRICES`, `ADMIN_EMAILS`, `RAZORPAY_KEY_ID`) is in `.env` (see `.env.example`); `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` are secrets, bound only when `PAYMENTS_SECRETS=1` (without it the functions deploy with no Secret Manager and refuse payments as not configured: Paddle with `payments-not-configured`, Razorpay with 503 `razorpay-not-configured`). Razorpay live keys are refused unless `RAZORPAY_ENV=production`. Full notes: `docs/MONETIZATION.md`.

Chat moderation and report triage stay off until a TypeSafe key exists: `TYPESAFE_API_KEY` is a secret bound only when `TYPESAFE_SECRETS=1` (or a plain value in `.env` for the emulator). The thresholds in `src/lib/chatModerationLogic.js` are starting points to tune on real chat.

## Link previews

Chat apps build a link's card from the page's tags without running it.

- `/solo/<type>`: the build writes one `dist/solo/<type>/index.html` per game. These are plain Hosting files; no function runs.
- `/game/<id>`: Hosting rewrites to `linkPreview`, which fetches the live `index.html` (revalidated on every request, so a deploy never leaves it pointing at old assets), reads the few fields of `games/<id>` the card needs and rewrites the tags. A room that is missing, unreadable or slower than 1.5 s gets the page with the general card.
- The card holds the host's display name, the game and the seats left. The function needs no sign-in, so anyone with a room link can read those three.
- Pictures and names come from `public/og/` and `src/lib/previewGames.json`; `npm run art:og` writes both, and a unit test fails when a game is missing.

**Deploy.** The rewrite has `pinTag`, so `firebase deploy --only hosting` (and `npm run deploy`) deploys `linkPreview` with it. Run `npm --prefix functions ci` first, and deploy with an account allowed to deploy functions. Hosting deployed without the function would answer every `/game/` link with an error.

**Expected monthly cost: $0.** At 100,000 room-link opens a month and half a second each, the function uses about 50,000 of the 180,000 free vCPU-seconds and 100,000 of the 2 million free requests (request-based billing, us-central1; the free tier is shared with every function on the billing account). Each open reads a few kilobytes of the room at most, so those opens download well under 1 GB of the database's 10 GB a month at no cost. Its stored container image may add a few cents. It keeps no minimum instance, so the first open after a quiet spell waits for a cold start, usually the chat app's own fetch. A minimum instance would remove that wait, but the Firebase CLI refuses one behind a `pinTag` rewrite, so it would mean dropping `pinTag` and deploying the function apart from Hosting.

## How a result is credited

The trigger reads the room each time its `status` changes, and all the decisions are made in the pure core, `src/core.mjs`:

1. **A match is an epoch.** A 2P round that starts at 0–0 opens a new epoch in `results/{gameId}`. This covers a new room, NEW MATCH, a game switch and a winner-stays reseat. PLAY AGAIN inside a match does not open one.
2. **Every finished round is judged once**, keyed by a signature of its board, winner and scores. Replaying a finish (flipping `status` back and forth) records nothing new.
   - Board games in `VERIFIERS` (Tic Tac Toe and 4×4, Connect Four and Connect 5, Gomoku and Gomoku Swap, Hex, Sim, Reversi, Order & Chaos) recompute the winner from the stored board. They use the same `src/lib/*Logic.js` functions the app plays with. The placement games also check stone counts, that `lastMove` is the finishing stone on the winning line, and gravity for Connect Four.
   - If the board contradicts the claimed winner, the round is **rejected** and the whole match is tainted.
   - If the board shows no result and the loser's seat is offline or has left, the round counts as a forfeit (the CLAIM WIN path). If the loser is online, the round is not counted.
3. **The finish that decides the match** closes the epoch. It uses `src/lib/matchRules.js`, the same module `Game.jsx` uses to decide when to record the match. For board games, the winner must also have enough verified rounds in the epoch to account for their score, so a score written straight to 3 does not count.
4. An accepted match is queued in `results/{gameId}/matches/{epoch}`. Then each seat's `leaderboard/{uid}` row is updated in a transaction, with wins, games, streak and bestStreak.
   - Each row keeps its last 16 match keys, so a retried or concurrent run never counts a match twice.
   - Each row also gets `verified: true` and `verifiedWins`, a copy of `wins` that the Leaderboard page sorts on (see *Legacy leaderboard rows*).
   - Both seats must have a profile (`profiles/{uid}` or `users/{uid}`). Otherwise the match is marked rejected and nobody is credited.
   - Name and avatar come from `profiles/{uid}`, then `users/{uid}`, then the seat.

### What the database rules add

`database.rules.json` backs the function up:

- Seats can only be claimed for your own uid.
- Scores move +1 only by a seated player, and any member can reset them to 0.
- `winner` can only be set while `status` is `playing`.
- For the `VERIFIERS` game types, a changed board cell must come from `players[currentTurn]` while the round is `playing`. The only other cell writes are a fresh board for a new room, rematch, game switch or 0–0 reset, with no `lastMove` or winner.
- While such a round is `playing`, the player waiting for their turn cannot change `currentTurn`, `lastMove`, `winner`, `status` or who sits in X and O. The exceptions are claiming the round once the player on turn has left, the party starter swap during the countdown, and removing a player.
- Such a round can only start on the game's empty board. A room that enters `playing` (a first start, a rematch, a game switch, a reopened finished round), the party starter swap and a removal that seats the next player all need every cell blank, or Reversi's four opening discs and nothing else. Seats do not change during a round in any other way, `currentTurn` is always X or O when a round starts and while it runs, and a round becomes `finished` only from `playing` in the same game. A cell's own rule does not run when a write leaves the cell alone, so the rules name every cell up to the game's board size. That check is written out on each field whose change can start a round: `status`, `gameType`, `currentTurn` and `kicked/{uid}`. It is not on the room itself, because the room's rule runs again for every path in a write, and a rematch writes about 200. A new `VERIFIERS` game, or a changed board size or opening position, has to be added to all four.

### Trust limits (documented, not solved)

- **Custom and real-time games** (Pong, Snake, the word games, Battleship, …) keep no board the server could replay. They are credited when both seats are distinct profiles and the finish came through the normal path (`status` → `finished` with scores that end the match). A modified client can still forge these.
- **Who opens a round is not checked.** The app lets the loser start the next round. A modified client that starts a rematch, a switch or a removal's new match can open it itself, on an empty board.
- **Board games are checked at the finish, not move by move.** The turn-gated rules stop a player writing on the opponent's turn. The stone-count check at the finish catches extra stones, and cells blanked with `null` (RTDB rules can't validate deletes). What's left: on their own turn, a player can rearrange stones while keeping the counts consistent, for example moving one of their stones instead of placing a new one. Closing that needs per-move validation.
- **Sybil accounts.** Anyone can make a second anonymous account and farm wins against it. Profile-required crediting only stops made-up uids.
- **A very fast rematch.** If a new round starts before the function reads the finished room (a cold start plus an instant PLAY AGAIN), that round counts as "unknown" for either side. If the next match starts that fast, the previous match may not be credited. Neither case over-credits.
- **Rooms in play at deploy time.** Their current match started before the function saw it, so it is not credited. The next match is.

## Building (esbuild bundle)

The core and the link preview import app code from `../src/lib`, but `firebase deploy` uploads only `functions/`. So `build.js` bundles `src/core.mjs` and the logic modules it imports into `lib/core.cjs` (for `results.js`) and `lib/preview.cjs` (for `linkPreview.js`).

- `npm --prefix functions run build` builds the bundle. `firebase.json` runs it as the functions `predeploy` step, so every deploy ships fresh logic.
- `lib/` is git-ignored. We commit the bundler config, not the bundle.
- `"gcp-build": ""` stops Cloud Build from re-running `build` in the cloud, where `../src` does not exist.
- `firebase.json`'s `ignore` keeps `src/` and `test/` out of the upload.

## Deploy

```bash
firebase deploy --only functions,database
```

Deploy the functions together with `database.rules.json`, because the rules are what stop clients writing `leaderboard/`. Clients from before this change still try to write it; the rules reject those writes quietly, since the client swallows the error.

## Legacy leaderboard rows (kept, hidden, opt-in delete)

Rows written by the old client mirror (no `verified: true`) are **not deleted by anything automatic**. Instead they stay hidden:

- The Leaderboard page queries `orderByChild('verifiedWins')` (indexed in `database.rules.json`). Only server-written rows have `verifiedWins`, and a missing child sorts lowest, so legacy rows can't crowd the top 50.
- The page also filters out rows that lack `verified: true`.
- A legacy player's row is replaced by a verified one, starting from zero, the first time they are credited a match.

Deleting the leftovers is the project owner's call. `scripts/purge-legacy-leaderboard.js` does it on purpose. It is a dry run unless you pass `--yes`, and it uses Application Default Credentials (`gcloud auth application-default login`):

```bash
# list what would go
node functions/scripts/purge-legacy-leaderboard.js --database-url https://<project>-default-rtdb.firebaseio.com
# delete it
node functions/scripts/purge-legacy-leaderboard.js --database-url https://<project>-default-rtdb.firebaseio.com --yes
```

The emulator test runs the script too, both as a dry run and with `--yes`.

## Tests

```bash
npm --prefix functions test               # unit tests of the pure core, run on the built bundle (node --test)
npm --prefix functions run test:emulator  # Functions + RTDB emulators, demo project, free ports
```

The emulator test writes Tic Tac Toe rooms the way `Game.jsx` does. It checks that:

- a match is credited once;
- a replayed finish is not counted again;
- a second match in the same room is counted;
- a forged winner and a jumped score are refused;
- a seat without a profile gets nothing;
- a legacy client-written row restarts from zero;
- legacy rows stay out of the top-N query, and the opt-in purge script's dry run and `--yes` both work.

It needs the Firebase CLI and Java, and it never touches a real project.

## Keeping in sync with the app

- **When a match ends** comes from `src/lib/matchRules.js` (`matchTargetFor`, `isMatchFinish`), imported by both `Game.jsx` and `src/core.mjs`. Nothing needs mirroring, but a change there changes leaderboard crediting too, so rebuild and redeploy the functions along with the app.
- **`VERIFIERS`** lists games by type. A new board game is credited on trust until it is added there, together with the flags that describe it. The turn-gated board rule in `database.rules.json` lists the same types, so add it there too.
