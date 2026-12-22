// @ts-check
// Two things the party shell (components/PartyShell.jsx) shares with code that
// is not its child or parent: the row under its header where the app-wide
// connection message goes, and "a player is typing on the game stage with the
// keyboard up", when the shell and room give their rows back to the stage.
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
