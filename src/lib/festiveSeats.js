// @ts-check
// Which party seats the Christmas scene hangs a stocking for. PartyShell publishes the
// room's seated players while it is mounted; the scene (ThemeBackdrop, App level) reads
// them. Outside a party room the list is null and the scene hangs unnamed stockings.
// Tiny external store: no React, no Firebase.

/** @typedef {{ seat: number, name: string }} FestiveSeat */

/** @type {FestiveSeat[] | null} */
let seats = null
/** @type {Set<() => void>} */
const listeners = new Set()

/** The stocking list for one room: seated players only, at most four, names capped. @param {{ seat: number, name?: string, uid?: string | null, invite?: boolean }[]} tiles @returns {FestiveSeat[]} */
export function seatsFromTiles(tiles) {
  return tiles
    .filter((t) => t.uid && !t.invite && t.seat >= 1 && t.seat <= 4)
    .map((t) => ({ seat: t.seat, name: String(t.name || '').slice(0, 8).toUpperCase() }))
}

/** @param {FestiveSeat[] | null} next */
export function setFestiveSeats(next) {
  if (JSON.stringify(next) === JSON.stringify(seats)) return
  seats = next
  listeners.forEach((l) => l())
}

export const getFestiveSeats = () => seats

/** @param {() => void} listener */
export function subscribeFestiveSeats(listener) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
