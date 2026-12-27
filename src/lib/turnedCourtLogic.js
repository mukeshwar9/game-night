// @ts-check
// The tall tables (AIR HOCKEY, PUCK RUSH) lie on their side on a phone held
// sideways: arenaLandscape.css turns them a quarter clockwise, which puts a
// court's bottom end at the left of the screen and its left edge at the top.
// These read a finger or an arrow key on the screen back into court
// coordinates, x across the short side and y down the long one.

/**
 * Every court here is taller than it is wide, so one drawn wider has been turned.
 * @param {{ width: number, height: number }} rect
 */
export function isTurned(rect) { return rect.width > rect.height }

/**
 * @param {{ left: number, top: number, width: number, height: number }} rect the court on the screen
 * @param {number} clientX
 * @param {number} clientY
 * @param {number} courtW
 * @param {number} courtH
 */
export function pointOnCourt(rect, clientX, clientY, courtW, courtH) {
  const right = (clientX - rect.left) / rect.width
  const down = (clientY - rect.top) / rect.height
  return isTurned(rect)
    ? { x: down * courtW, y: (1 - right) * courtH }
    : { x: right * courtW, y: down * courtH }
}

/**
 * A step to the right and down the screen, as a step on the court.
 * @param {boolean} turned
 * @param {number} right
 * @param {number} down
 */
export function stepOnCourt(turned, right, down) {
  return turned ? { x: down, y: -right } : { x: right, y: down }
}
