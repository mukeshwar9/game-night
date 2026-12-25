// @ts-check
// Screen state shared between code that is not parent and child: the row under
// the party shell's header where the app-wide connection message goes, "a
// player is typing on the game stage with the keyboard up" (the shell and room
// give their rows back to the stage), and the docked result card's height.
import { useSyncExternalStore } from 'react'

/** @template T @param {T} initial */
function cell(initial) {
  let value = initial
  const listeners = new Set()
  return {
    get: () => value,
    /** @param {T} next */
    set(next) {
      if (next === value) return
      value = next
      listeners.forEach(fn => fn())
    },
    /** @param {() => void} fn */
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}

const slot = cell(/** @type {Element | null} */ (null))
const typing = cell(false)
const resultCard = cell(0)

/** Ref callback for the shell's connection row. */
export const setConnectionSlot = slot.set
export const useConnectionSlot = () => useSyncExternalStore(slot.subscribe, slot.get, () => null)

/** Also mirrored on <html> for the CSS that hides `[data-typing-hide]`. */
export function setStageTyping(on) {
  if (typeof document !== 'undefined') document.documentElement.toggleAttribute('data-stage-typing', on)
  typing.set(on)
}
export const getStageTyping = typing.get
export const useStageTyping = () => useSyncExternalStore(typing.subscribe, typing.get, () => false)

/** The docked result card's height in px (0 when none is up), also published as --result-card-h. */
export function setResultCardHeight(/** @type {number} */ px) {
  if (typeof document !== 'undefined') {
    if (px > 0) document.documentElement.style.setProperty('--result-card-h', `${px}px`)
    else document.documentElement.style.removeProperty('--result-card-h')
  }
  resultCard.set(px)
}
export const useResultCardHeight = () => useSyncExternalStore(resultCard.subscribe, resultCard.get, () => 0)
