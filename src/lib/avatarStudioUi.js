// Tiny external store for the two avatar overlays, so the profile, the settings
// sheet and anything else can open them with one call and a single
// <AvatarStudioHost/> (mounted in App) renders them on top of any page, rooms
// included.
//   openAvatarStudio(onSaved?)  the full-screen look editor; onSaved(avatar) runs after its SAVE
//   openPetPicker()     the pet sheet, kept apart from the look editor
let state = { open: null }
const listeners = new Set()

function set(next) {
  state = { ...state, ...next }
  listeners.forEach(l => l())
}

export const getAvatarStudioUi = () => state
export function subscribeAvatarStudioUi(cb) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
// Also used directly as a click handler, so only a function counts as onSaved.
export const openAvatarStudio = (onSaved) => set({ open: 'look', onSaved: typeof onSaved === 'function' ? onSaved : null })
export const openPetPicker = () => set({ open: 'pet' })
export const closeAvatarOverlay = () => set({ open: null })
