// @ts-check
// Pixel art from ASCII rows, drawn as SVG rects (so it can use theme tokens in a
// `style` fill, which SVG presentation attributes cannot). Pure.

/**
 * Horizontal runs of one character per row: the fewest rects that draw the art.
 * '.' and ' ' are empty.
 * @param {string[]} rows
 * @returns {{ x: number, y: number, w: number, ch: string }[]}
 */
export function pixelRuns(rows) {
  /** @type {{ x: number, y: number, w: number, ch: string }[]} */
  const runs = []
  rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const ch = row[x]
      if (ch === '.' || ch === ' ') { x += 1; continue }
      let w = 1
      while (x + w < row.length && row[x + w] === ch) w += 1
      runs.push({ x, y, w, ch })
      x += w
    }
  })
  return runs
}

/** Width and height of an art grid. @param {string[]} rows */
export function artSize(rows) {
  return { w: Math.max(0, ...rows.map((r) => r.length)), h: rows.length }
}

// ── Christmas scene art (components/ChristmasScene.jsx). Letters map to CSS tokens there.
export const STOCKING = ['...cccccccc.', '...cccccccc.', '...cccccccc.', '....ssssss..', '....swswss..', '....ssssss..', '....swswss..', '....ssssss..', '....ssssss..', '..ssssssss..', '.sssssssss..', 'tsssssssss..', 'ttsssssss...', '.tttssss....']
export const TREE = ['......y......', '.....yyy.....', '......g......', '.....ggg.....', '....gdggg....', '....ggrgg....', '...ggggggg...', '..gdggggbgg..', '...ggggggg...', '..ggrggggdg..', '.ggggggggggg.', 'gdgggbggggrgg', '.ggggggggggg.', 'ggggrggggdggg', 'ggggggggbgggg', '.....ttt.....', '.....ttt.....']
export const PRESENT = ['..yy.yy..', '...yyy...', 'rrrryrrrr', 'rrrryrrrr', 'yyyyyyyyy', 'rrrryrrrr', 'rrrryrrrr', 'rrrryrrrr', 'rrrryrrrr']
export const SNOWMAN = ['...hhhh...', '...hhhh...', '.hhhhhhhh.', '..wwwwww..', '.wwkwwkww.', '.wwwwowww.', '..wwwwww..', '.rrrrrrrr.', 'wwwwwwwwww', 'wwwwkwwwww', 'wwwwwwwwww', 'wwwwkwwwww', '.wwwwwwww.']
export const FLAKE = ['....c....', '.c..c..c.', '..c.c.c..', '...ccc...', 'ccccccccc', '...ccc...', '..c.c.c..', '.c..c..c.', '....c....']
