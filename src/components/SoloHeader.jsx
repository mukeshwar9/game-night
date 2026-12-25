import { Suspense, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { lazyWithRetry } from '../lib/lazyWithRetry'
import { backDestination } from '../lib/backNavLogic'
import { SoloHeaderContext } from '../lib/soloHeaderContext'
import BackChevron from './BackChevron'
import BottomSheet from './BottomSheet'
import MoreMenuButton from './MoreMenuButton'
import RulesModal from './LazyRulesModal'

const loadSettings = () => import('./SettingsPanel')
const SettingsPanel = lazyWithRetry(loadSettings)

const ROW = 'w-full min-h-12 px-3 rounded border border-retro-border bg-retro-card text-left font-pixel text-[10px] tracking-wider text-retro-text press-card'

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
        <button
          type="button"
          aria-label="Back"
          onClick={() => (backDestination(location) === 'history' ? navigate(-1) : navigate('/'))}
          className="-ml-2 min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center text-retro-cta press"
        >
          <BackChevron />
        </button>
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
          {onSwitch && <button type="button" className={ROW} onClick={() => { close(); onSwitch() }}>SWITCH GAME</button>}
          <button type="button" className={ROW} onClick={() => setOpen('rules')}>HOW TO PLAY</button>
          <button type="button" className={ROW} onClick={() => setOpen('settings')}>SETTINGS</button>
        </BottomSheet>
      )}
      {open === 'rules' && <RulesModal gameType={gameType} onClose={close} />}
      {open === 'settings' && <Suspense fallback={null}><SettingsPanel onClose={close} /></Suspense>}
    </SoloHeaderContext.Provider>
  )
}
