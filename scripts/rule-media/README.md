# Rule media capture

Run `npm run dev:emu`, then `npm run rules:media -- --stale` to recapture only the sets the freshness test reports, or `-- --only=wordhunt,wavelength` for chosen scenes; without either it recaptures all of them, several minutes of browser work. The original five board scenes retain the scout's Playwright capture driver; expanded scenes use `chrome-devtools-axi` with a named session. Both capture actual demo controls rather than rendering a mock board or changing React state.

The expanded driver writes screenshots to a staging directory outside `public/`. This avoids Vite reloading the demo while a scene is being captured. It verifies the PNG signature when AXI saves a screenshot but returns a parsing error. It publishes a game's light and dark stills together, after all three steps succeed. Unsupported controls produce a reason in `ruleMedia.json`; a failed regeneration retains the previous complete capture.

Each step stores a caption index, dimensions and a highlight rectangle measured from the DOM. A dark variant can have its own geometry. Captions are resolved from `rules.js` at render time. Source hashes cover the demo, its board, imported logic and common theme CSS. They are deliberately conservative: a shared game helper change can require recapturing several scenes.

Scenes are not byte deterministic. Bot turns, random deals and real-time simulation timing can change the illustrative position. Verify the three states and their captions after regeneration. The tests enforce caption validity, registry membership, image dimensions, size limits and source freshness.

Scenes marked `held` stop the game's clock whenever the script is outside the page (`heldClock.mjs`), because the browser tool waits up to three seconds after each call for the page to stop changing. Use it for any scene with a countdown, a time limit or movement; without it, the game plays on between two stills. A held scene's waits are game time, so they stay short and the same on every computer.

The capturing computer needs `ffmpeg` on its `PATH`, and fonts with symbols and emoji, such as DejaVu Sans and Noto Color Emoji on Linux. Without the fonts, signs such as ✓, ⌫ and ⚑ are drawn as empty boxes in the stills.
