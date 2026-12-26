// @ts-check
// Which special pieces a board carries, and the tip shown the first time each
// one appears. Kept apart from arrowsLevelsLogic.js so the two-player game
// does not download the baked campaign boards to use them.

import { ARROWS_TWISTS, arrowRoute, isBent, isCurved, isDiagonal, isDouble, isSleeper } from './arrowsLogic.js'

// One-line tutorials, shown the first time a player meets each twist.
export const ARROWS_TWIST_TIPS = {
  diag: 'NEW · DIAGONAL ARROWS FLY CORNER TO CORNER — ONLY CELLS ON THEIR DIAGONAL BLOCK THEM.',
  bend: 'NEW · CURVED DIAGONALS BEND LIKE A SNAKE, BUT THE HEAD STILL FLIES STRAIGHT ALONG ITS DIAGONAL.',
  curve: 'NEW · HOOKED ARROWS FLY TO THE EDGE, TURN ONCE THE WAY THE HOOK POINTS, THEN RUN ALONG IT.',
  sleep: 'NEW · HOLLOW ARROWS ARE ASLEEP — ONE WAKES WHEN AN ARROW TOUCHING IT LEAVES.',
  double: 'NEW · DOUBLE ARROWS SLIDE OUT AS ONE PIECE — CLEAR THE WAY FOR BOTH HEADS AND INSIDE THE CURVE.',
  mirror: 'NEW · MIRRORS TURN A STRAIGHT ARROW A QUARTER TURN AS IT PASSES. A PLAIN DIAGONAL CANNOT CROSS ONE.',
  crate: 'NEW · A CRATE BLOCKS UNTIL ITS NUMBER OF ARROWS HAVE LEFT THE BOARD. EVERY CLEAR COUNTS IT DOWN.',
  portal: 'NEW · AN ARROW THAT ENTERS A PORTAL RING COMES OUT OF ITS PARTNER, KEEPING ITS HEADING. THE WHOLE ROUTE MUST BE CLEAR.',
  letters: 'NEW · SEVERAL PORTAL PAIRS — EACH RING CARRIES A LETTER, AND A RING ONLY CONNECTS TO ITS OWN LETTER.',
  oneway: 'NEW · A DASHED RING ONLY LETS ARROWS OUT. ENTER ITS SOLID PARTNER; CROSSING THE DASHED ONE DOES NOTHING.',
  turning: 'NEW · A HOOKED RING TURNS THE ARROW A QUARTER TURN CLOCKWISE AS IT COMES OUT THE OTHER SIDE.',
  tunnel: 'NEW · A TUNNEL FLOOR LETS A PIECE CROSS ONLY THE WAY ITS CHEVRONS POINT. ANY OTHER WAY IT IS A SOLID WALL.',
  shape: 'NEW · NOT EVERY BOARD IS A RECTANGLE. EMPTY SPACE IS AN EDGE — AN ARROW THAT REACHES IT LEAVES THE BOARD.',
  // Late pieces: the last six campaign chapters, and endless boards.
  diagmods: 'DIAGONALS GO THROUGH PORTALS KEEPING THEIR SLANT, SLIDE ALONG A MIRROR BAR THAT RUNS THEIR WAY, AND CROSS A SLANTED TUNNEL ITS WAY ONLY.',
  flat: 'A FLAT MIRROR BOUNCES A DIAGONAL LIKE A BALL OFF A WALL. A STRAIGHT ARROW ONLY RUNS ALONG IT.',
  bank: 'A ZIG-ZAG DIAGONAL BOUNCES OFF THE FIRST WALL IT HITS, THEN FLIES OUT. A CORNER SHOT LEAVES STRAIGHT AWAY.',
  glide: 'A RAILED DIAGONAL FLIES TO A WALL, THEN SLIDES ALONG THAT WALL AND OUT.',
  elbow: 'AN ELBOW FLIES AS MANY CELLS AS ITS DOTS, TURNS THE WAY ITS HOOK CURLS, THEN FLIES OUT.',
  swerve: 'A SWERVE FLIES AS MANY CELLS AS ITS DOTS, JOGS ONE LANE THE WAY ITS KINK POINTS, THEN CARRIES ON.',
}

// Does some diagonal's route actually use a mirror, a portal or a tunnel?
export function diagonalUsesMods(level) {
  if (!level.mirrors?.length && !level.portals?.length && !level.tunnels?.length) return false
  const fixed = new Set([
    ...(level.mirrors ?? []).map((m) => m.y * level.cols + m.x),
    ...(level.tunnels ?? []).map((t) => t.y * level.cols + t.x),
    ...(level.portals ?? []).flatMap((p) => [p.a[1] * level.cols + p.a[0], p.b[1] * level.cols + p.b[0]]),
  ])
  return level.arrows.some((a) => isDiagonal(a) && arrowRoute(level, a).cells.some((c) => fixed.has(c)))
}

// Twist kinds present on a board, in the order they are introduced.
export function twistsIn(level) {
  const out = []
  if (level.arrows.some(isDiagonal)) out.push('diag')
  if (level.arrows.some(isBent)) out.push('bend')
  if (level.arrows.some(isCurved)) out.push('curve')
  if (level.arrows.some(isSleeper)) out.push('sleep')
  if (level.arrows.some(isDouble)) out.push('double')
  if (level.mirrors?.length) out.push('mirror')
  if (level.crates?.length) out.push('crate')
  const portals = level.portals ?? []
  if (portals.length) out.push('portal')
  if (portals.length >= 2) out.push('letters')
  if (portals.some((p) => p.oneway)) out.push('oneway')
  if (portals.some((p) => p.turn)) out.push('turning')
  if (level.tunnels?.length) out.push('tunnel')
  if (level.mask) out.push('shape')
  // Endless-only pieces, after every campaign kind.
  if (diagonalUsesMods(level)) out.push('diagmods')
  if (level.mirrors?.some((m) => m.m === '-' || m.m === '|')) out.push('flat')
  for (const t of ARROWS_TWISTS) if (level.arrows.some((a) => a.twist === t)) out.push(t)
  return out
}

// The first twist on this board the player has not been taught yet.
export function newTwist(level, seen) {
  return twistsIn(level).find((t) => !seen?.[t]) ?? null
}
