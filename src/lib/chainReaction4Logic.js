// Chain Reaction 4P — room-level turn rules that sit on top of
// chainReactionLogic.applyChainReaction4Move: which colours are actually in
// play, skipping a player who dropped out mid-match so the room never
// freezes on their turn, and the CPU seats that fill empty places.
//
// Pure — no DOM/Firebase/React. The page wraps these in runTransaction.
import { CR_COLS, CR_ROWS, CR_SYMBOLS_4, applyChainReaction4Move, criticalMass, decodeCell } from './chainReactionLogic'

// How long a client must see the player to move as offline before it may
// skip them. Long enough to ride out a tab reload or a network blip.
export const CR4_OFFLINE_GRACE_MS = 15000

// CPU seats hold a colour in `crSeatSymbols` like a player, under an id no
// auth uid can take. They have no `players` entry, so presence, the party
// head-count and host hand-over never see them.
export const CR_MAX_CPUS = CR_SYMBOLS_4.length - 1

export function isCpuSeat(id) {
  return /^cpu[1-3]$/.test(id || '')
}

/** "CPU 2" for the seat `cpu2`. */
export function cpuName(id) {
  return `CPU ${String(id).slice(3)}`
}

/** CPU seats a match gets: the lobby's pick, as far as there is room for them. */
export function cpuCount(picked, humans) {
  const n = Number.isInteger(picked) ? picked : 0
  return Math.max(0, Math.min(n, CR_SYMBOLS_4.length - humans))
}

/**
 * Colours for a new match: the people in join order, then the CPUs.
 * @param {string[]} uids - seated, online players in join order.
 * @param {number} [picked] - the lobby's CPU pick (`crCpus`).
 */
export function dealSeats(uids, picked) {
  const humans = uids.slice(0, CR_SYMBOLS_4.length)
  const cpus = Array.from({ length: cpuCount(picked, humans.length) }, (_, i) => `cpu${i + 1}`)
  return Object.fromEntries([...humans, ...cpus].map((id, i) => [id, CR_SYMBOLS_4[i]]))
}

/**
 * The colours dealt this match, in turn order. A 2- or 3-player match only
 * deals X O (A); rotating through undealt colours would hand the turn to
 * nobody. Falls back to all four for a room with no deal recorded.
 */
export function dealtSymbols(crSeatSymbols) {
  const dealt = new Set(Object.values(crSeatSymbols || {}))
  const list = CR_SYMBOLS_4.filter(sym => dealt.has(sym))
  return list.length > 0 ? list : [...CR_SYMBOLS_4]
}

/** uid holding `symbol`, or null. */
export function seatOfSymbol(crSeatSymbols, symbol) {
  for (const [uid, sym] of Object.entries(crSeatSymbols || {})) {
    if (sym === symbol) return uid
  }
  return null
}

// A seat is "away" once it has left the players node or its presence reads
// explicitly offline. Missing presence counts as online (codebase convention).
function isAway(players, uid) {
  if (!uid) return true
  if (isCpuSeat(uid)) return false
  const p = players?.[uid]
  if (!p) return true
  return p.online === false
}

/**
 * The player to move, if they are away (offline or gone): `{ symbol, uid }`.
 * Null when the game isn't in progress or the player to move is online.
 */
export function awayTurnOwner(game, players) {
  if (!game || game.status !== 'playing' || game.winner) return null
  const symbol = game.currentTurn
  if (!symbol) return null
  const uid = seatOfSymbol(game.crSeatSymbols, symbol)
  return isAway(players, uid) ? { symbol, uid } : null
}

/**
 * Skip the away player to move. The turn passes to the next colour (in dealt
 * order, skipping eliminated ones) whose player is online; every away colour
 * passed over is skipped too. A skipped player who never placed an orb has
 * nothing on the board to come back to, so they are eliminated (a no-show
 * forfeit); one with orbs just loses the turn and keeps playing if they
 * return. If that leaves a single colour standing, it wins.
 *
 * @param {object} game - the room node (status, currentTurn, crSeatSymbols,
 *   crEliminated, crPlaced).
 * @param {object} players - uid-keyed players with `online` presence.
 * @param {string} [expectedTurn] - CAS guard: only skip if it is still this
 *   colour's turn, so a transaction retried after someone else's skip or move
 *   is a no-op.
 * @returns {{ updates: object, skipped: string[], eliminated: string[] } | null}
 *   null when there is nothing to skip (player online, game over, or no online
 *   player to hand the turn to).
 */
export function skipAwayTurn(game, players, expectedTurn) {
  const away = awayTurnOwner(game, players)
  if (!away) return null
  if (expectedTurn != null && away.symbol !== expectedTurn) return null

  const eliminated = { ...(game.crEliminated || {}) }
  const placed = game.crPlaced || {}
  const order = dealtSymbols(game.crSeatSymbols).filter(sym => !eliminated[sym])
  const start = order.indexOf(away.symbol)
  if (start === -1) return null

  const skipped = []
  let next = null
  for (let step = 0; step < order.length; step++) {
    const sym = order[(start + step) % order.length]
    if (step > 0 && !isAway(players, seatOfSymbol(game.crSeatSymbols, sym))) { next = sym; break }
    skipped.push(sym)
  }
  // Nobody online to take the turn — leave the room as it is.
  if (!next) return null

  const newlyEliminated = skipped.filter(sym => !placed[sym])
  for (const sym of newlyEliminated) eliminated[sym] = true

  const alive = order.filter(sym => !eliminated[sym])
  const updates = { currentTurn: next, crEliminated: eliminated }
  if (alive.length === 1) {
    updates.currentTurn = null
    updates.winner = alive[0]
    updates.status = 'finished'
  }
  return { updates, skipped, eliminated: newlyEliminated }
}

// How much `symbol` stands to lose: orbs in cells next to a rival cell that is
// one orb from exploding.
function exposed(board, symbol) {
  let total = 0
  for (let i = 0; i < board.length; i++) {
    const { owner, count } = decodeCell(board[i])
    if (owner !== symbol) continue
    const row = Math.floor(i / CR_COLS)
    const col = i % CR_COLS
    const around = [
      row > 0 ? i - CR_COLS : -1, row < CR_ROWS - 1 ? i + CR_COLS : -1,
      col > 0 ? i - 1 : -1, col < CR_COLS - 1 ? i + 1 : -1,
    ]
    const threatened = around.some(n => {
      if (n < 0) return false
      const next = decodeCell(board[n])
      return !!next.owner && next.owner !== symbol && next.count >= criticalMass(n) - 1
    })
    if (threatened) total += count
  }
  return total
}

/**
 * The cell a CPU seat plays, or null when it has no move. One move deep: win
 * if it can, else knock out colours, take orbs, and keep its own out of reach
 * of rival cells that are about to explode.
 *
 * @param {object} game - the room node (board, crMoves, crPlaced, crEliminated,
 *   crSeatSymbols).
 * @param {string} symbol - the CPU's colour.
 * @param {() => number} [rng] - breaks ties.
 */
export function pickCpuMove(game, symbol, rng = Math.random) {
  const board = game.board || []
  const symbols = dealtSymbols(game.crSeatSymbols)
  let best = -Infinity
  let moves = []
  for (let index = 0; index < board.length; index++) {
    const res = applyChainReaction4Move({ board, game, index, symbol, symbols })
    if (!res) continue
    if (res.result?.winner === symbol) return index
    const after = res.updates.board
    let score = res.justEliminated.length * 100 - exposed(after, symbol) * 2
    for (const cell of after) {
      const { owner, count } = decodeCell(cell)
      if (owner) score += owner === symbol ? count : -count
    }
    // A corner holds its orbs on the fewest sides.
    score -= criticalMass(index) / 10
    if (score > best) { best = score; moves = [index] } else if (score === best) moves.push(index)
  }
  return moves.length ? moves[Math.floor(rng() * moves.length)] : null
}
