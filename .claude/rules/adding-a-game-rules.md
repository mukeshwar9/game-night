# Adding a Game — Registry Procedure

The room/invite/Firebase/presence layer is game-agnostic. `src/lib/games.js` is the single registry — `Game.jsx` reads config from it and needs **no per-game branches**. To add a new board game:

1. Add a logic file in `src/lib/` exporting `getWinner(board)` and any move helpers (e.g. `getMoveIndex`).
2. Add a board component in `src/components/`.
3. Add an icon component to `src/components/GameIcons.jsx`.
4. Add one entry to `GAME_TYPES` in `src/lib/games.js` with `BoardComponent`, `badge`, `maxWidth`, `desc`, `Icon`, plus `boardSize`, `getMoveIndex`, `getWinner`. `games.js` imports no game logic (`gameSetup.test.js` enforces it): anything that needs the logic module (move hooks, `boardSize`, `startRound`, a non-empty starting state as `fresh(previous)`) goes in a `src/lib/gameSetup/` module named by the entry's `setup: () => import('./gameSetup/x')`, loaded with the game (`loadGameSetup`). Boards are lazy: declare them as `const XBoard = lazyWithRetry(() => import('../components/XBoard'))`; a custom game adds `Page: lazyWithRetry(() => import('../pages/XGame'))`, which `Game.jsx` renders — never import a page or board eagerly into `games.js`. `freshGameState()` derives the initial Firebase state from the entry. The catalogue and the "SWITCH GAME" picker render from the registry via `GamePicker` — no UI changes needed. Add `focus: true` once the board has been checked on the focus stage at 360/390 px; a dense grid (cells under ~30 px on a phone) wraps itself in `ZoomViewport`.
   Then run `npm run art:og` for the game's link-preview picture and name (`public/og/`, `src/lib/previewGames.json`); a unit test fails without it.
5. HOW TO PLAY text in `src/lib/rules.js` (a test requires one per registry type). Every number the sheet states needs a check against the code in `src/lib/rulesNumbers.test.js`, which fails on an unchecked digit.
6. New room keys: per-match keys go in `FIELD_NULLS` so switching clears them; room-level keys that must survive switches (like `seen`, `sealKeys`, `timerScale`) stay out of it. Every key the client writes needs a rule in `database.rules.json` and a case in `tests/rules/`. Multi-client flows get an e2e spec in `tests/e2e/`.
7. Party games add `nPlayer: true, minPlayers, maxPlayers` and use the online-aware coordinator (`src/lib/coordinator.js`) for host-only steps; simultaneous races add `race: true` and build on `RaceShell`; secrets use `commit.js` or `sealed.js`, never plaintext in the room.

For full step-by-step detail (tests, sounds/presence you get for free, when to reach for the hooks below) see the `add-a-game` skill.

A game with `hidden: true` is offered in no list but still resolves through `getGameConfig` and `isKnownGameType`. A new list of games must read `LISTED_GAMES`, never `GAME_TYPES`.

## `applyMove` / `boardProps` hooks

For games that don't fit the standard place-symbol → flip-turn → check-winner shape (extra turn on completion, multiple state arrays, non-turn-based state), supply these instead of `getWinner`:

- **`applyMove({ board, game, index, move, symbol })`** → returns `{ updates, result }`, where `updates` is the full Firebase patch (board, boxes, currentTurn, etc.) and `result` is `null | { winner }`. When present, `Game.jsx` delegates the entire move to this hook instead of the standard path. `move` is the raw payload the board component's `onMove` passes (e.g. SOS passes `{ index, letter }`); `index` is the cell index derived by `getMoveIndex`.
- **`boardProps(game)`** → extra props spread onto `<BoardComponent>` (e.g. `{ boxes }` for Dots and Boxes, `{ sosLines }` for SOS). Omit for games that only need `board`.

Sounds, presence, score tracking, game switching, and the win effect work automatically for any game type through the shared layer — don't reimplement them per game.
