import { Suspense, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { lazyWithRetry } from '../lib/lazyWithRetry'
import { backDestination } from '../lib/backNavLogic'
import { SoloHeaderContext } from '../lib/soloHeaderContext'
import BottomSheet from './BottomSheet'
import MoreMenuButton from './MoreMenuButton'
import RulesModal from './LazyRulesModal'
import Button from './ui/button'
import { BackButton } from './ui/icon-button'

const loadSettings = () => import('./SettingsPanel')
const SettingsPanel = lazyWithRetry(loadSettings)

const ROW = 'w-full justify-start px-3 text-left press-card'

// The one row above a solo or one-phone game: back, the game's name, and a menu
// that names the rest in words. It replaces the app header, a page heading and
// a titled card, which together pushed the board halfway down a phone. The game
// below fills two slots in it: its CPU level (DifficultySlider) and its
// full-screen button (HeaderFocusButton).
export default function SoloHeader({ gameType, title, sub, onSwitch = null, children }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(null) // null | 'menu' | 'rules' | 'settings'
  const [level, setLevel] = useState(null)
  const [focus, setFocus] = useState(null)
  const slots = useMemo(() => ({ level, focus }), [level, focus])
  const close = () => setOpen(null)

  return (
    <SoloHeaderContext.Provider value={slots}>
      <header className="game-header flex items-center gap-1" data-testid="solo-header">
        <BackButton onClick={() => (backDestination(location) === 'history' ? navigate(-1) : navigate('/'))} />
        <div className="game-room-meta flex-1 min-w-0">
          {/* No letter-spacing: with it, BREAKTHROUGH is wider than the room beside the level menu at 390 px. */}
          <h1 className="font-pixel text-[11px] leading-tight text-retro-text break-words">{title}</h1>
          <p className="mt-1 font-pixel text-[8px] leading-tight tracking-wider text-retro-dim">{sub}</p>
        </div>
        <span ref={setLevel} className="shrink-0 empty:hidden" />
        <span ref={setFocus} className="shrink-0 empty:hidden" />
        <MoreMenuButton onClick={() => setOpen('menu')} onPointerEnter={loadSettings} label="Game menu" expanded={open === 'menu'} />
      </header>
      {children}
      {open === 'menu' && (
        <BottomSheet glass onClose={close} ariaLabel="Game menu" className="space-y-2">
          <p className="font-pixel text-[10px] tracking-widest text-retro-dim">{title}</p>
          {onSwitch && <Button kind="second" className={ROW} onClick={() => { close(); onSwitch() }}>SWITCH GAME</Button>}
          <Button kind="second" className={ROW} onClick={() => setOpen('rules')}>HOW TO PLAY</Button>
          <Button kind="second" className={ROW} onClick={() => setOpen('settings')}>SETTINGS</Button>
        </BottomSheet>
      )}
      {open === 'rules' && <RulesModal gameType={gameType} onClose={close} />}
      {open === 'settings' && <Suspense fallback={null}><SettingsPanel onClose={close} /></Suspense>}
    </SoloHeaderContext.Provider>
  )
}
