import { useContext, useState } from 'react'
import GamePickerSheet from './GamePickerSheet'
import { ResultAction } from './ResultCard'
import { RoomSwitchContext } from '../lib/roomSwitchContext'

// `variant="button"` (default): the prominent labelled button used on end-of-game
// screens. `variant="action"`: one of the result card's row. Both open the same
// picker modal (in a room, so does the header's menu: RoomHeader).
export default function GameSwitcher({ currentType, onSwitch, variant = 'button' }) {
  const [open, setOpen] = useState(false)
  // Game-night mode: a party room (or a party room playing a 2P game) may
  // also switch across seat families — see RoomSwitchContext.
  const crossFamily = useContext(RoomSwitchContext)

  return (
    <>
      {variant === 'action' ? (
        <ResultAction onClick={() => setOpen(true)}>SWITCH GAME</ResultAction>
      ) : (
        <div className="flex flex-col items-center mt-2">
          <button
            onClick={() => setOpen(true)}
            className="px-3 py-2 font-pixel text-[10px] border border-retro-p1 text-retro-p1 rounded hover:shadow-neon-p1 transition press"
          >
            SWITCH GAME
          </button>
        </div>
      )}

      {open && (
        <GamePickerSheet
          onSwitch={onSwitch}
          onClose={() => setOpen(false)}
          excludeType={currentType}
          crossFamily={crossFamily}
        />
      )}
    </>
  )
}
