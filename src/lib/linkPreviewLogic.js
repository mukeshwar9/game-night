// @ts-check
// Chat previews for shared /solo/ and /game/ links: what the card says and how
// it goes into the built index.html. Pure; the Vite build writes the solo pages
// with it and the linkPreview function (functions/linkPreview.js) the room ones.

import { activePartySeats, effectiveCap, sizedByItsSeats } from './roomLogic'
import { partyMembers, roomHostUid } from './nightLogic'
import { displayNameFor } from './moderationLogic'
import { isValidGameId } from './pushRouteLogic'

export const previewImagePath = (type) => `/og/${type}.jpg`

/** The room id of a `/game/:id` path, or null. @param {string} path */
export function roomIdOfPath(path) {
  const m = /^\/game\/([^/]+)\/?$/.exec(path || '')
  return m && isValidGameId(m[1]) ? m[1] : null
}

/**
 * @typedef {{ label: string, desc: string, nPlayer?: boolean, maxPlayers?: number }} PreviewGame
 * @typedef {{ title: string, description: string, image: string, imageAlt: string }} Preview
 */

/**
 * The parts of `games/{id}` a room card is made from. The function reads only
 * these: a room also holds chat and round data, and anyone can request the link.
 */
export const PREVIEW_ROOM_PATHS = ['gameType', 'status', 'locked', 'partyRoom', 'partyCap', 'hostUid', 'players', 'queue', 'presence', 'spectators']

/** @param {PreviewGame} game */
const artAlt = (game) => `${game.label} on Game Night`

/**
 * @param {string} type
 * @param {PreviewGame} game
 * @returns {Preview}
 */
export function soloPreview(type, game) {
  return {
    title: `${game.label} — Game Night`,
    description: `${game.desc.charAt(0).toUpperCase()}${game.desc.slice(1).replace(/\.$/, '')}. Play free, no account needed.`,
    image: previewImagePath(type),
    imageAlt: artAlt(game),
  }
}

/**
 * How many more people can sit down and play, as the invite screen counts them.
 * @param {any} room
 * @param {PreviewGame} game
 */
export function seatsLeft(room, game) {
  if (room.locked) return 0
  // A party seats latecomers at its next lobby, so a running round leaves its free seats free.
  if (game.nPlayer) {
    const cfg = { ...game, type: room.gameType }
    // An away friend keeps that seat, so it is not on offer.
    if (sizedByItsSeats(room, cfg)) return 0
    return Math.max(0, effectiveCap(room, cfg) - activePartySeats(room.players).length)
  }
  // A party playing a two-player game: latecomers queue, up to the party's cap.
  if (room.partyRoom) return Math.max(0, effectiveCap(room, null) - partyMembers(room, false).length)
  return ['X', 'O'].filter(seat => !room.players?.[seat]?.playerId).length
}

/**
 * The card for a room, from the host's display name, the game and the seats
 * left. Nothing else about the room may reach it: anyone holding the link can
 * read it without signing in.
 * @param {any} room
 * @param {Record<string, PreviewGame>} games
 * @returns {Preview | null} null for no room, or a game this build doesn't know
 */
export function roomPreview(room, games) {
  const type = room?.gameType
  if (typeof type !== 'string' || !Object.hasOwn(games, type)) return null
  const game = games[type]
  const nPlayer = !!game.nPlayer
  const hostUid = roomHostUid(room, nPlayer)
  const host = partyMembers(room, nPlayer).find(m => m.uid === hostUid)
  const name = displayNameFor(host?.name, 'A friend')
  const seats = seatsLeft(room, game)
  const seatText = seats === 0 ? 'No seats left' : seats === 1 ? '1 seat left' : `${seats} seats left`
  return {
    title: `${name} invited you to ${type === 'party' ? 'a party' : game.label}`,
    description: `${seatText} · Open the link to ${seats === 0 ? 'watch' : 'play'} on Game Night, no account needed.`,
    image: previewImagePath(type),
    imageAlt: artAlt(game),
  }
}

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
/** @param {string} s */
export const escapeHtml = (s) => s.replace(/[&<>"']/g, c => ENTITIES[/** @type {keyof typeof ENTITIES} */ (c)])

/**
 * index.html with its preview tags rewritten for one link. Only the tags'
 * `content` changes, so the page itself loads exactly as before.
 * @param {string} html
 * @param {Preview} preview
 * @param {string} path the link's path, for og:url
 */
export function applyPreview(html, preview, path) {
  const current = /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1]
  if (!current) return html
  // The site's public origin is whatever index.html already names.
  const origin = new URL(current).origin
  const image = `${origin}${preview.image}`
  const values = {
    'description': preview.description,
    'og:url': `${origin}${path}`,
    'og:title': preview.title,
    'og:description': preview.description,
    'og:image': image,
    'og:image:type': 'image/jpeg',
    'og:image:alt': preview.imageAlt,
    'twitter:title': preview.title,
    'twitter:description': preview.description,
    'twitter:image': image,
    'twitter:image:alt': preview.imageAlt,
  }
  return html.replace(/(<meta (?:property|name)="([^"]+)" content=")[^"]*"/g, (tag, head, key) => (
    Object.hasOwn(values, key) ? `${head}${escapeHtml(values[/** @type {keyof typeof values} */ (key)])}"` : tag
  ))
}
