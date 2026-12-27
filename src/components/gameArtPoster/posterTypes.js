// The games with a POP POSTER drawing, apart from the drawings so GameArt can
// choose without loading that chunk. A game that keeps no card of its own has
// none, and shows its CUT PAPER picture instead.
const POSTER_TYPES = new Set([
  'tictactoe', 'connectfour', 'dotsandboxes', 'sos', 'onitama', 'arrows', 'gomokuswap', 'reversi',
  'chainreaction', 'blockade', 'faceoff', 'battleship', 'mancala', 'checkers', 'hunch',
  'animalstack', 'pong', 'airhockey', 'snake', 'chopchop', 'tron', 'lazysusan', 'bonkbuggies',
  'darts', 'wirecrossed', 'reaction', 'aim', 'firstcut', 'bamboozle', 'sidekick', 'pulprush',
  'typing', 'math', 'updraft', 'paint', 'pacmac', 'minesweeper', 'puckrush', 'stickyfingers',
  'quiver', 'fenderbender', 'artillery', 'birdseye', 'archery', 'minigolf', 'simon', 'pairs',
  'wordduel', 'hangwoman', 'converge', 'wordhunt', 'password', 'anagrams', 'dice', 'yacht', 'herd',
  'trivia', 'sketch', 'codewords', 'justone', 'wavelength', 'fibbage', 'spyfair', 'headsup',
  'chameleon',
])

// Modes that share their card's picture.
const ALIAS = {
  arrowsparty: 'arrows', chainreaction4: 'chainreaction', gomoku: 'gomokuswap',
  pairs4: 'pairs', pulpharvest: 'pulprush',
}

/** The drawing a game shows in POP POSTER, or null when it has none. */
export function posterTypeFor(type) {
  const t = ALIAS[type] || type
  return POSTER_TYPES.has(t) ? t : null
}
