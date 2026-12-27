// The party lobby's vote on the next game: three dealt cards that everyone
// present taps one of, plus at most one suggested card per person.
//
// Room key `vote` (survives switches, so it is not in FIELD_NULLS):
//   { cards: [type, type, type], recent: [type, …newest first],
//     picks: { [uid]: type }, extra: { [uid]: type } }
//
// Pure — no DOM/Firebase/React.
// @ts-check

import { groupPickerForParty, playableAt } from './partyLogic'

export const DEAL_SIZE = 3
/** How many of the last started games a deal leaves out. */
export const RECENT_KEPT = 4

/** @typedef {{ type: string, variantOf?: string, hidden?: boolean, nPlayer?: boolean, minPlayers?: number, maxPlayers?: number }} Cfg */
/** @typedef {ReturnType<typeof playableAt>['fit']} Fit */

const list = (raw) => Object.values(raw && typeof raw === 'object' ? raw : {}).filter(t => typeof t === 'string')
const map = (raw) => Object.fromEntries(Object.entries(raw && typeof raw === 'object' ? raw : {}).filter(([, t]) => typeof t === 'string'))

export function normalizeVote(raw) {
  return {
    cards: list(raw?.cards),
    recent: list(raw?.recent),
    picks: map(raw?.picks),
    extra: map(raw?.extra),
  }
}

/** @param {Cfg[]} types @param {string} type */
const baseOf = (types, type) => types.find(c => c.type === type)?.variantOf || type

/** Card games by how they fit `n` people: `all` can be dealt, `rotate` only suggested. */
function fits(types, n) {
  const { all, rotate } = groupPickerForParty(types, n)
  return { all: all.map(c => c.type), rotate: rotate.map(c => c.type) }
}

function sample(pool, count, rng) {
  const left = [...pool]
  const out = []
  while (out.length < count && left.length) out.push(left.splice(Math.floor(rng() * left.length), 1)[0])
  return out
}

// Fill `keep` up to a full deal. A small catalogue gives up `avoid` first and
// the recently played last, rather than dealing fewer than three.
function fill(pool, keep, { avoid, recent: played, types, rng }) {
  const out = [...keep]
  // `recent` holds base cards; a mode on the table is as recent as its card.
  const recent = pool.filter(t => played.includes(baseOf(types, t)))
  const tiers = [
    pool.filter(t => !avoid.includes(t) && !recent.includes(t)),
    pool.filter(t => !recent.includes(t)),
    pool,
  ]
  for (const tier of tiers) {
    out.push(...sample(tier.filter(t => !out.includes(t)), DEAL_SIZE - out.length, rng))
  }
  return out
}

const onlyPicksFor = (picks, types) => {
  const kept = Object.fromEntries(Object.entries(picks).filter(([, t]) => types.includes(t)))
  return Object.keys(kept).length ? kept : null
}

const stored = (vote, cards) => ({
  cards,
  recent: vote.recent.length ? vote.recent : null,
  picks: onlyPicksFor(vote.picks, [...cards, ...Object.values(vote.extra)]),
  extra: Object.keys(vote.extra).length ? vote.extra : null,
})

/**
 * The deal the lobby needs for `n` people, or null when the one on the table
 * still works. Cards that still fit stay, with their votes.
 * @param {any} raw - the room's `vote`
 * @param {Cfg[]} types
 * @param {number} n
 * @param {() => number} [rng]
 */
export function refreshDeal(raw, types, n, rng = Math.random) {
  const vote = normalizeVote(raw)
  const pool = fits(types, n).all
  const keep = vote.cards.filter(t => pool.includes(t))
  if (keep.length === vote.cards.length && keep.length === Math.min(DEAL_SIZE, pool.length)) return null
  // A suggested game is on the table already: dealing it too would leave one card fewer.
  return stored(vote, fill(pool, keep, { avoid: Object.values(vote.extra), recent: vote.recent, types, rng }))
}

/**
 * DEAL 3 MORE: three other cards. Suggested cards stay, with their votes.
 * @param {any} raw
 * @param {Cfg[]} types
 * @param {number} n
 * @param {() => number} [rng]
 */
export function redeal(raw, types, n, rng = Math.random) {
  const vote = normalizeVote(raw)
  const pool = fits(types, n).all
  const avoid = [...vote.cards, ...Object.values(vote.extra)]
  return stored(vote, fill(pool, [], { avoid, recent: vote.recent, types, rng }))
}

/**
 * The cards on the table for `n` people: the deal, then suggestions that are
 * not already dealt. `by` lists who suggested a card. A dealt card that stops
 * fitting is dealt again; nothing replaces a suggestion, so it stays until a
 * game starts, or the host's list below would jump up by a card. `fit` and
 * `short` say what it waits for (`playableAt`).
 * @param {any} raw
 * @param {Cfg[]} types
 * @param {number} n
 * @returns {{ type: string, fit: Fit, short: number, by: string[] }[]}
 */
export function tableCards(raw, types, n) {
  const vote = normalizeVote(raw)
  const { all, rotate } = fits(types, n)
  const suggested = Object.entries(vote.extra).sort(([a], [b]) => a.localeCompare(b))
  const by = (type) => suggested.filter(([, t]) => t === type).map(([uid]) => uid)
  const stays = (type) => by(type).length > 0 && types.some(c => c.type === type && !c.hidden)
  return [...new Set([...vote.cards, ...suggested.map(([, t]) => t)])]
    .filter(t => all.includes(t) || rotate.includes(t) || stays(t))
    .map(type => ({ type, ...playableAt(types.find(c => c.type === type), n), by: by(type) }))
}

/**
 * Whether a card on the table has too few or too many people to be voted for.
 * @param {{ fit?: Fit }} card
 */
export const isWaiting = ({ fit }) => fit === 'short' || fit === 'over'

/**
 * `cards` with a null for each place in the deal that has no card: nothing is
 * dealt yet, or a card stopped fitting and the host's phone has still to replace
 * it. The lobby draws a null as tall as a card, so nothing below it moves.
 * @template {{ type: string }} Card
 * @param {any} raw
 * @param {Card[]} cards - what `tableCards` returned for `raw`
 * @returns {(Card | null)[]}
 */
export function withOpenPlaces(raw, cards) {
  const { cards: deal } = normalizeVote(raw)
  const dealt = cards.filter(c => deal.includes(c.type))
  const open = Array(Math.max(0, DEAL_SIZE - dealt.length)).fill(null)
  return [...dealt, ...open, ...cards.filter(c => !dealt.includes(c))]
}

/**
 * Who voted for what, counting only the people present and cards they can play.
 * `leaders` is every card sharing the most votes (empty before the first vote).
 * @param {any} raw
 * @param {{ type: string, fit?: Fit }[]} cards
 * @param {string[]} presentUids
 */
export function tally(raw, cards, presentUids) {
  const { picks } = normalizeVote(raw)
  const voters = Object.fromEntries(cards.map(c => [c.type, isWaiting(c) ? [] : presentUids.filter(uid => picks[uid] === c.type)]))
  const voted = cards.reduce((sum, c) => sum + voters[c.type].length, 0)
  const top = Math.max(0, ...cards.map(c => voters[c.type].length))
  const leaders = top ? cards.filter(c => voters[c.type].length === top).map(c => c.type) : []
  return { voters, voted, everyone: voted > 0 && voted === presentUids.length, leaders }
}

/**
 * The `vote` node once a game starts: the table is cleared and the game joins
 * the recently played. A variant counts as its base card.
 * @param {any} raw
 * @param {Cfg[]} types
 * @param {string} gameType
 */
export function closeVote(raw, types, gameType) {
  const vote = normalizeVote(raw)
  const base = baseOf(types, gameType)
  return { recent: [base, ...vote.recent.filter(t => t !== base)].slice(0, RECENT_KEPT) }
}
