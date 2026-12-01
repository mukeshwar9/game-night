# ROW ROW

ROW ROW is Chop Chop with a new picture: a kayak race up a river. The rules are unchanged (`src/lib/chopLogic.js`): the river is the same seeded stack, a boom is a beam, a length is a crate. The registry id stays `chopchop`, so records, match history, `botRecord` levels, open rooms and `/solo/chopchop` carry over.

## Switch

`ROW_ROW` in `src/lib/features.js` is on by default. A build with `VITE_ROW_ROW=0` brings back the crates scene (`ChopScene.jsx`, `ChopChopGame`'s `ChopRacer`, `CratesDemo`), with its own name, rules sheet, icon and catalogue picture. The crates code is the back-out for one release; delete it (and `CHOP_WARN_CRATES`, `warnsStill`, `visibleRows`, `ghostChops`, the `chop-*` keyframes) once the river has been live for a release.

## Decisions

- Name ROW ROW, with "was CHOP CHOP" in the catalogue line for the first release.
- No hints in the race: no "!" tag, no red BEAM! button. A boom is striped, lies across one lane and has a float on its tip; it is visible about 4.5 s ahead at the normal CPU pace.
- Phones go full screen when a race starts (a CSS layer at once, real fullscreen from the first tap, which is the user gesture browsers ask for) and leave it at the results.
- CPU boats are solo only. `riverRaceEntry` can already rank a room CPU id (`bot1`..`bot3`) by replaying its race, but no room offers CPU seats.
- Scores stay client-reported, as in the other races. The stats rule bounds them (below); replaying a tap log on the server is a possible follow-up.

## Files

| File | Role |
|---|---|
| `src/lib/chopLogic.js` | Rules (unchanged), `side` in the stats, the CPU racer (`botRun`, `botStatsAt`), `riverRaceEntry`, `riverRow`, `strokeWriteDelay` |
| `src/lib/rowRowViewLogic.js` | Layout and marker maths: unit size, anchor, rows in view, safe areas, boats, "+N" badges, edge chips |
| `src/lib/rowRowPalette.js` | River materials from the theme tokens; tested on every theme |
| `src/components/rowRowDraw.js` | Canvas drawing only |
| `src/components/RowRowScene.jsx` | Canvas, frame loop, taps, full-screen layer, the screen-reader racer list and buttons |
| `src/pages/RowRowDemo.jsx` | Solo against 1 or 3 CPU boats |
| `src/pages/RowRowRacer.jsx` | The room racer and the spectator river (RaceShell `Racer` and `Watcher`) |

## Layout

`layoutFor(width, height, safe)` gives every number the drawing uses.

| Screen | Unit (one row) | Your boat sits | Rows ahead |
|---|---|---|---|
| Phone upright, 390×844 | height ÷ 15 = 56 px | 2.9 rows above the bottom inset | 11.6 |
| Phone sideways, 844×390 | height ÷ 11.4 = 34 px | 1.7 rows above | 9.2 |
| TV, 1920×1080 | height ÷ 13.5 = 80 px | 1.7 rows above | 11.4 |

The river is 6.1 units wide (clamped to the screen less 14 px of bank). The water runs under the safe insets; the HUD and the chips stay inside them, and a bottom chip clears the inset by 22 px. Wide screens add the standings card, names on the river strip (TV) and huts on the banks, and move the clock to the top right. Upright phones tag the 3 nearest rivals and show 3 chips per edge before a "+N" chip; wide screens tag everyone and show up to 7.

A tap in the left half is a left stroke, the right half a right stroke; the arrow keys work through `useGameKeys`. A resize or a rotation only recomputes the layout.

## CPU model

Tap n comes `base × (0.7 + 0.6 × seededFraction(seed, n, 41 + slot))` after the previous one. It goes the wrong way when `seededFraction(seed, n, 51 + slot)` is under the level's error chance and a boom is in reach; the boat then waits out the same 1 s stun. Everything comes from the round's seed, so every phone computes the same boat with no writes.

| Level | Taps a second | Error chance | Net pace (calibrated, `chopLogic.test.js`) |
|---|---|---|---|
| Easy | 1.79 | 12% | 1.6 rows/s |
| Normal | 2.9 | 6% | 2.6 rows/s |
| Hard | 4.15 | 3% | 3.8 rows/s |

Easy's plan value of 1.9 taps a second ran 6% fast, so it was calibrated down. Solo offers one boat at the chosen level, or three (that level, one easier, one harder); the win/loss record is against the chosen-level boat.

## Multiplayer

Each racer writes its own `round/stats/{round}/{uid}`: `{ chops, bonks, streak, best, cleared, side }`. Writes are coalesced to one every 100 ms with a trailing write, and go at once on a hit, on the first write and in the last 300 ms before the bell; a held write is flushed at the bell. Rivals ease toward their last report over about 100 ms and never move backward. A rival whose seat is offline is drawn faded with an AWAY tag. A rival with no `side` (an older client) is drawn on the left.

The `chopchop` branch in `database.rules.json` accepts only your own stats, only those six fields, whole numbers in range, `chops` that never goes down and stays under 12 a second since `startedAt` (plus 12 of grace), `bonks`/`streak`/`best` no more than `chops + 1`, `cleared` from −1 to `chops`, and `side` of L or R. Unchanged data always validates (`tests/rules/chopchop.test.js`).

## Tests

- `npm test`: `chopLogic.test.js`, `rowRowViewLogic.test.js`, `rowRowPalette.test.js`, `rulesNumbers.test.js`.
- `npm run test:rules`: `tests/rules/chopchop.test.js`.
- `npm run test:e2e -- tests/e2e/chopchop.spec.js`: three clients; asserts no BEAM! text and no "!" drawn on the canvas, reads the race through the "Racers on the river" list, checks the recorded score and the spectator river.
- `VITE_ROW_ROW=0 npm run test:e2e -- tests/e2e/chopchop-crates.spec.js`: the crates back-out.

## Device checklist (Pixel 4a, Chrome)

| Check | Pass |
|---|---|
| Frame rate, solo with 3 CPU boats | 55 fps average over a race; no frame over 50 ms |
| Frame rate, 8 boats | 50 fps average; no frame over 66 ms |
| Tap response | The boat moves on the frame after the touch; the sound starts with it |
| Fast tapping | 10 taps a second with two thumbs for 5 s: all 50 count |
| Edge taps | Taps within 16 px of either edge count |
| Stray gestures | No scroll, zoom, selection, long-press menu, pull-to-refresh or back swipe in a race |
| Safe areas | Nothing under the status or gesture bar, upright and both ways sideways |
| Rotation mid-race | Score, clock and position kept |
| Readability | Three new players each reach a streak of 15 within three races, with no hint |
| Memory | No growth over 10 races (within 5%) |
| Slow network | Your boat unaffected; rivals may stutter but never move backward |

`?perf=1` on the page draws a frame-time histogram and exposes `window.__rowrowPerf` for these checks.
