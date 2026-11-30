// The party shell's chat drawer: the chat bar under the game pulls up to one
// of three heights and stays there until the player moves it. Closed is the
// one-line footer, half open keeps the last few lines on screen while the game
// shrinks above them, open is mostly chat with the game as a small band on top.
//
// "Nothing switches by itself": a new message never opens the drawer, a game
// switch never moves the player's pick. A game that cannot be played half open
// (a fast real-time arena) or a room without chat only draws a different
// height; the stored pick is left as it was.
// Pure — no DOM/Firebase/React.
// @ts-check

export const CHAT_DRAWER_KEY = 'gn-party-chat-drawer'
/** Lowest to highest. */
export const CHAT_DRAWER_STATES = Object.freeze(['closed', 'half', 'open'])
export const DEFAULT_CHAT_DRAWER = 'closed'

/** A drag shorter than this (px) is a tap. */
export const DRAWER_TAP_SLOP = 8
/** A drag of at least this (px) moves one stop; twice it moves two. */
export const DRAWER_STEP_PX = 48

/**
 * A stored drawer height, or closed.
 * @param {unknown} raw
 */
export function parseChatDrawer(raw) {
  return typeof raw === 'string' && CHAT_DRAWER_STATES.includes(raw) ? raw : DEFAULT_CHAT_DRAWER
}

/**
 * Whether a game is too fast to play with half the screen given to chat: the
 * real-time arenas and the simultaneous races. Those offer closed and open only.
 * @param {{ realtime?: boolean, race?: boolean } | null | undefined} cfg
 */
export function isFastGame(cfg) {
  return !!cfg && (cfg.realtime === true || cfg.race === true)
}

/**
 * The heights the drawer may stop at in this room, lowest first.
 * @param {{ fast?: boolean, chat?: boolean }} [opts]
 * @returns {readonly string[]}
 */
export function chatDrawerStops({ fast = false, chat = true } = {}) {
  if (!chat) return ['closed']
  return fast ? ['closed', 'open'] : CHAT_DRAWER_STATES
}

/**
 * The height to draw for the player's pick. A pick this room cannot draw
 * falls to the nearest lower stop (half open in a fast game draws closed, so
 * the arena keeps its height); the pick itself is not changed.
 * @param {string} picked
 * @param {{ fast?: boolean, chat?: boolean }} [opts]
 */
export function effectiveChatDrawer(picked, opts) {
  const stops = chatDrawerStops(opts)
  const want = CHAT_DRAWER_STATES.indexOf(parseChatDrawer(picked))
  let best = 'closed'
  for (const s of stops) if (CHAT_DRAWER_STATES.indexOf(s) <= want) best = s
  return best
}

/**
 * Move the drawer `steps` stops up (positive) or down (negative), clamped.
 * @param {string} current  the drawn height
 * @param {number} steps
 * @param {{ fast?: boolean, chat?: boolean }} [opts]
 */
export function stepChatDrawer(current, steps, opts) {
  const stops = chatDrawerStops(opts)
  const at = Math.max(0, stops.indexOf(effectiveChatDrawer(current, opts)))
  const to = Math.min(stops.length - 1, Math.max(0, at + Math.trunc(steps)))
  return stops[to]
}

/**
 * Where the handle lands after the player lets go. `dy` is the finger's
 * vertical travel in px (negative = pulled up). A tap raises the drawer one
 * stop, and from the top stop closes it, so the handle alone reaches every
 * height without a drag.
 * @param {string} current
 * @param {number} dy
 * @param {{ fast?: boolean, chat?: boolean }} [opts]
 */
export function chatDrawerAfterDrag(current, dy, opts) {
  const stops = chatDrawerStops(opts)
  const drawn = effectiveChatDrawer(current, opts)
  if (!Number.isFinite(dy) || Math.abs(dy) < DRAWER_TAP_SLOP) {
    return drawn === stops[stops.length - 1] ? stops[0] : stepChatDrawer(drawn, 1, opts)
  }
  const steps = Math.min(2, Math.floor(Math.abs(dy) / DRAWER_STEP_PX))
  if (steps === 0) return drawn
  return stepChatDrawer(drawn, dy < 0 ? steps : -steps, opts)
}

/**
 * Where tapping the chat line in the footer opens the drawer to: half open,
 * or open in a fast game (which has no half).
 * @param {{ fast?: boolean, chat?: boolean }} [opts]
 */
export function chatDrawerOpenFromTicker(opts) {
  return stepChatDrawer('closed', 1, opts)
}
