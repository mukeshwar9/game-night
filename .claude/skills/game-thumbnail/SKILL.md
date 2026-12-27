---
name: game-thumbnail
description: The rules every game picture (thumbnail, tile, cover art) follows — one large subject, no words, one background colour per game, clear at 32 px. Use when drawing, redrawing or reviewing the art for a game, in any GAME ART style.
user-invocable: true
---

# game-thumbnail

Players find a game by its picture, often at list size. Every picture follows these rules, whatever style draws it.

## Rules

1. **One large subject**, covering at least half the picture.
2. **No words.** A word game may show at most three large letters.
3. **One flat background colour, owned by that game.** The colour says which game it is, not which category it is in.
4. **Nothing important in the top right corner.** The favourite heart sits over it in the large view.
5. **Clear at 32 px.**
6. **Unlike its neighbours.** No two games in the same `category` (`src/lib/games.js`) share a silhouette or have close background colours.

## Which style

POP POSTER is the default (`DEFAULT_ART_STYLE` in `src/lib/gameArtStyle.js`). The rules above also hold for CUT PAPER, TOON and PIXEL SCENE.

- **POP POSTER:** add the game to `POSTER_TYPES` in `src/components/gameArtPoster/posterTypes.js`, draw it under `gameArtPoster/scenes/` and give it its own ground colour in `grounds.js`.
- **CUT PAPER, TOON, PIXEL SCENE:** these read `ART_TYPES` and `ART_ALIAS` in `src/components/GameArt.jsx`.

A mode (`variantOf`) with no picture of its own shows its base game's. The unit suite fails for a listed game with no picture in the default style; hidden games are exempt.

Invite link previews are made from these pictures: after changing one, run `npm run art:og`.

## Look before merging

Look at the picture at **157, 48, 32 and 24 px**, on **Matcha and one dark theme**, beside the other games in its category:

```bash
npm run art:sheet -- --only=<type>,<neighbour> --sizes=157,48,32,24 --theme=matcha --out=sheet-matcha.png
npm run art:sheet -- --only=<type>,<neighbour> --sizes=157,48,32,24 --theme=midnight --out=sheet-midnight.png
```

The sheet draws POP POSTER, TOON and CUT PAPER, in that order. Look at PIXEL SCENE in the running app at the same sizes.
