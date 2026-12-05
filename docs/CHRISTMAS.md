# Christmas (COSY JUMPER)

Offered **1 December to 6 January** (`CHRISTMAS` in `src/lib/season.js`, tested by `inSeason`). One build flag, `XMAS` in `src/lib/features.js` (`VITE_XMAS=0`), hides all of it. Design and decision record: the `gn-christmas-theme-scout` report.

| Piece | Where |
|---|---|
| Theme `cosy-jumper`: pine ground, Pixelify Sans (free, paired), wool stitch, Fair Isle band, sewn-patch button | token block and effects in `src/index.css`, registry line in `src/lib/theme.js` |
| Snow: two tiles moved by `transform` on `html::before/::after`, behind the UI | `src/index.css` (`gn-snow-near/far`) |
| Season rules: picker hides the theme out of season, a player still wearing it goes back to the theme they had before (with one line on Home) | `themeOffered`, `seasonRevert`, `endSeasonTheme` in `theme.js`; `index.html` paints the default out of season; `SeasonCard.jsx` |
| Home card "Try the Christmas theme" (offer, never switch; NOT NOW lasts one season) | `src/components/SeasonCard.jsx` |
| Avatar parts: Santa, elf, antlers, earmuffs, bobble (headwear), red nose, scarf (EXTRAS slot). Free, appended to the catalogues, picker-only in season, never rolled by SHUFFLE, hats arrive in their own colours (`dress`) | `src/lib/avatarKit/art.js` (end), `categories.js` `categoryOptions`, `avatarEditorLogic.js` `lookWith` |
| Wide-screen scene (1500 px and up): a stocking per party seat, an open hook per empty seat, tree, presents, snowman | `ChristmasScene.jsx`, `lib/festiveSeats.js` (PartyShell publishes the seats), `lib/pixelArt.js` |
| Festive sound: six loops re-skin the six music slots (`FESTIVE_TRACK` in `musicLogic.js`), nine shared cues (`sounds.js` `festive`), a soft tick on primary buttons and tabs (`pressFeedback.js`) | `musicTracksXmas.js`, engine bell / sleigh / 12-step bars / split chords / `ambience` in `musicEngine.js`, hearth in `musicAmbience.js` |

## Rules worth knowing

- **Effects follow the player's switches.** CRT EFFECTS off removes the wool, vignette, snow and scene; Reduce Motion freezes the snow on its first frame (the global rule in `index.css`).
- **Festive sound is its own switch** (Settings, AUDIO, FESTIVE SOUND; `retro-festive`). Default on only while the theme is worn and in season, so a player can keep the theme with today's sounds or the sounds on another theme. Out of season it stops by itself. `festiveSoundLogic.js` is the one rule; nothing is stored in a room.
- **Error cues stay.** Only the nine shared cues change; miss, buzz and each game's own effects keep their sounds.
- **Avatar catalogues are append-only.** The scarf rides the `extra` slot so the saved code is unchanged; a dedicated neck field would be a separate decision.
- **`index.css` is a rule-media source**, so a CSS edit needs the `sourceHash` values in `src/lib/ruleMedia.json` refreshed (stills unchanged, nothing here touches the default theme). The inline boot script in `index.html` is pinned by hash in `firebase.json`.
- The melodies are public domain; Shchedryk is the tune only (the English "Carol of the Bells" words are in copyright) and We Wish You uses the traditional tune.

## Not verified

Nobody has listened on a phone speaker or a TV, and nothing ran on a low-end phone yet. Loudness was measured through the real engine (peak -14 to -19 dBFS, RMS -28 to -31, within 1.4 dB of the regular loops).
