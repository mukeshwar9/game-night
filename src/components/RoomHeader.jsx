import { Suspense, useContext, useState } from 'react'
import { Link } from 'react-router-dom'
import { lazyWithRetry } from '../lib/lazyWithRetry'
import { RoomSwitchContext } from '../lib/roomSwitchContext'
import { cn } from '../lib/utils'
import BottomSheet from './BottomSheet'
import { FocusButton } from './FocusStage'
import GamePickerSheet from './GamePickerSheet'
import MoreMenuButton from './MoreMenuButton'
import Button from './ui/button'
import { BackButton } from './ui/icon-button'

// The settings sheet is long, so it loads when the menu opens, not with the room.
const loadSettings = () => import('./SettingsPanel')
const SettingsPanel = lazyWithRetry(loadSettings)

const ROW = 'w-full justify-start px-3 text-left press-card'

// The room's one header row: the way out, what is being played and in which
// room, full screen, and a menu that names everything else in words. `onRules`,
// `onSwitch` and `onInvite` are null when that action is not available now.
export default function RoomHeader({ label, gameId, watching = 0, onHome, onFocus = null, onRules = null, onSwitch = null, onInvite = null, currentType, compact = false }) {
  const [open, setOpen] = useState(null) // null | 'menu' | 'settings' | 'switch'
  const crossFamily = useContext(RoomSwitchContext)
  const close = () => setOpen(null)
  const leaveMenuFor = (fn) => () => { close(); fn() }

  // `game-header` and `game-room-meta` hand the row to the theme's scene at the
  // top of the page (Shoreline's white ink on the sea). The party shell (`compact`)
  // puts its faces up there and lays plain ground behind the room, so the row
  // keeps the theme's own ink in it.
  return (
    <div data-typing-hide="" data-testid="room-header" className={cn('flex items-center gap-1', compact ? '-my-1' : 'game-header')}>
      <BackButton as={Link} to="/" onClick={onHome} label="Home" />
      <div className={cn('flex-1 min-w-0', !compact && 'game-room-meta')}>
        <p className="font-pixel text-[11px] leading-tight tracking-wider text-retro-text truncate">{label}</p>
        {/* On a narrow phone the watcher count takes a third line. The three lines
            stay within the buttons' 44 px, so the row keeps its height. */}
        <p className="mt-1 flex flex-wrap items-center gap-x-2 font-pixel text-[8px] leading-tight tracking-widest text-retro-dim whitespace-nowrap">
          <span>ROOM <span className="text-retro-p1">{gameId}</span></span>
          {watching > 0 && <span>{watching} WATCHING</span>}
        </p>
      </div>
      {onFocus && <FocusButton onClick={onFocus} />}
      <MoreMenuButton onClick={() => setOpen('menu')} onPointerEnter={loadSettings} label="Room menu" expanded={open === 'menu'} />

      {open === 'menu' && (
        <BottomSheet glass onClose={close} ariaLabel="Room menu" className="space-y-2">
          <p className="font-pixel text-[10px] tracking-widest text-retro-dim">{label} · ROOM {gameId}</p>
          {onInvite && <Button kind="second" className={ROW} onClick={leaveMenuFor(onInvite)}>INVITE A FRIEND</Button>}
          {onSwitch && <Button kind="second" className={ROW} onClick={() => setOpen('switch')}>SWITCH GAME</Button>}
          {onRules && <Button kind="second" className={ROW} onClick={leaveMenuFor(onRules)}>HOW TO PLAY</Button>}
          <Button kind="second" className={ROW} onClick={() => setOpen('settings')}>SETTINGS</Button>
        </BottomSheet>
      )}
      {open === 'settings' && <Suspense fallback={null}><SettingsPanel onClose={close} /></Suspense>}
      {open === 'switch' && onSwitch && (
        <GamePickerSheet onSwitch={onSwitch} onClose={close} excludeType={currentType} crossFamily={crossFamily} />
      )}
    </div>
  )
}
