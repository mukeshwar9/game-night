// The party shell: a persistent header of up to four faces and a footer of chat and
// reactions around the game. Game.jsx mounts it OUTSIDE the gameType-keyed game
// tree, around both of its render branches, so it survives a game switch, BACK
// TO PARTY and the picker. Rules live in src/lib/partyShellLogic.js.
//
// The header has two views the player flips at any time (big tiles / a 64 pt
// face strip; never automatic) plus a minimise to a row of dots. The choice is
// remembered per device, except the fold, which lasts only for the visit; the
// dots row marks live cameras so folded video is never silently hidden. Every tile carries data-seat-card={uid} so reactions
// and chat bubbles float up from the sender's face.
//
// The fitted room: an active shell is exactly one screen tall (100dvh) and
// never scrolls as a page. Faces, the game stage and the footer are three
// bands; only the stage scrolls, inside itself, when a game is taller than its
// band. The footer is the chat drawer (closed / half open / open, moved only by
// the player, src/lib/chatDrawerLogic.js); the stage shrinks as it rises. The
// footer's height is published as --shell-bottom so fixed overlays inside the
// game (the round-end bar, the proposal banner) dock above it.
import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import Avatar from './Avatar'
import { cn } from '@/lib/utils'
import { memberPresent } from '../lib/nightLogic'
import { getGameConfig } from '../lib/games'
import useGameSetup from '../hooks/useGameSetup'
import {
  SHELL_VIEW_KEY, SHORT_LANDSCAPE_QUERY, effectiveShellView, isPartyFamily, liveVideoUids, restoredShellView, shellTiles, toggleShellMinimised, toggleShellView,
} from '../lib/partyShellLogic'
import { CHAT_DRAWER_KEY, effectiveChatDrawer, parseChatDrawer } from '../lib/chatDrawerLogic'
import useKeyboardInset from '../hooks/useKeyboardInset'
import { seatsFromTiles, setFestiveSeats } from '../lib/festiveSeats'
import { setConnectionSlot, useStageTyping } from '../lib/shellBridge'

const EmoteBar = lazy(() => import('./EmoteBar'))

const SEAT_TEXT = ['text-retro-p1', 'text-retro-p2', 'text-retro-p3', 'text-retro-p4']
const SEAT_BORDER = ['border-retro-p1', 'border-retro-p2', 'border-retro-p3', 'border-retro-p4']
const SEAT_BG = ['bg-retro-p1', 'bg-retro-p2', 'bg-retro-p3', 'bg-retro-p4']

const MIC_OFF = <path d="M2 2l20 20M18.9 13.2A7 7 0 0 0 19 12v-2M5 10v2a7 7 0 0 0 12 5M15 9.3V5a3 3 0 0 0-5.7-1.3M9 9v3a3 3 0 0 0 5.1 2.1M12 19v3" />

function Glyph({ children, size = 10 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

function subscribeShortLandscape(onChange) {
  const mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(SHORT_LANDSCAPE_QUERY) : null
  mq?.addEventListener?.('change', onChange)
  return () => mq?.removeEventListener?.('change', onChange)
}
const shortLandscapeNow = () => (typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(SHORT_LANDSCAPE_QUERY).matches)

function readDrawer() {
  try { return parseChatDrawer(localStorage.getItem(CHAT_DRAWER_KEY)) } catch { return parseChatDrawer(null) }
}

/** A shell bar's live height, for --shell-bottom (footer) and --shell-top (header). */
function useHeight(ref, on) {
  const [h, setH] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!on || !el) { setH(0); return undefined }
    const measure = () => setH(Math.round(el.getBoundingClientRect().height))
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref, on])
  return h
}

function readView() {
  try { return restoredShellView(localStorage.getItem(SHELL_VIEW_KEY)) } catch { return restoredShellView(null) }
}

/** The tile's state words, in one place for the big tile and the strip face. */
function stateLabel(tile) {
  if (!tile.online) return 'AWAY'
  if (tile.seatState === 'watching') return 'WATCHING'
  return null
}

const ROLE_WORDS = { artist: ', drawing', solved: ', got it' }
const tileDetail = (tile) => `${tile.symbol ? `, plays ${tile.symbol}` : ''}${tile.score != null ? `, score ${tile.score}` : ''}${ROLE_WORDS[tile.role] ?? ''}`

function Badges({ tile, status, size }) {
  return (
    <>
      {tile.role === 'artist' && (
        <span aria-hidden="true" data-testid="shell-role" className="absolute -bottom-1 -left-1 flex h-4 w-4 items-center justify-center rounded-full border border-retro-border bg-retro-card text-[10px] leading-none">✎</span>
      )}
      {tile.role === 'solved' && (
        <span aria-hidden="true" data-testid="shell-role" className="sketch-check-pop absolute -bottom-1 -left-1 flex h-4 w-4 items-center justify-center rounded-full bg-retro-win text-[10px] font-bold leading-none text-retro-bg">✓</span>
      )}
      {tile.isHost && (
        <span className="absolute -top-1 -left-1 px-1 rounded-sm bg-retro-cta text-retro-bg font-mono font-bold text-[10px] leading-[12px]" data-testid="host-badge">HOST</span>
      )}
      {status?.inVoice && status.muted && (
        <span className="absolute -bottom-1 -right-1 rounded-full bg-retro-danger text-retro-bg flex items-center justify-center" style={{ width: size, height: size }} data-testid="mute-badge">
          <Glyph size={size - 4}>{MIC_OFF}</Glyph>
        </span>
      )}
    </>
  )
}

const SYMBOL_TEXT = { X: 'text-retro-p1', O: 'text-retro-p2' }

/** A player's score, with their piece in a 2P game (the room draws no other player row). */
function ScoreChip({ tile, className }) {
  if (tile.score == null) return null
  return (
    <span
      className={cn('font-pixel leading-none whitespace-nowrap', tile.symbol ? SYMBOL_TEXT[tile.symbol] : 'text-retro-text', className)}
      data-testid="shell-score"
      aria-hidden="true"
    >
      {tile.symbol ? `${tile.symbol} · ` : ''}{tile.score}
    </span>
  )
}

function ringClass(tile, status) {
  if (status?.speaking) return 'ring-2 ring-retro-win shadow-glow-dot'
  if (tile.turn) return 'ring-2 ring-retro-cta'
  return ''
}

function InviteTile({ onInvite, compact, seat }) {
  return (
    <button
      type="button"
      onClick={onInvite || undefined}
      disabled={!onInvite}
      aria-label={`Invite a friend to seat P${seat}`}
      data-testid="invite-tile"
      className={cn(
        'flex flex-col items-center justify-center gap-1 rounded border-2 border-dashed border-retro-edge text-retro-dim press disabled:opacity-60',
        compact ? 'w-12 h-12 shrink-0' : 'flex-1 min-w-0 h-24',
      )}
    >
      <span className="font-pixel text-base leading-none">+</span>
      {!compact && <span className="font-pixel text-[7px] tracking-wider">INVITE</span>}
    </button>
  )
}

function BigTile({ tile, status, me, onPerson }) {
  const i = (tile.seat - 1) % 4
  const label = stateLabel(tile)
  return (
    <button
      type="button"
      data-seat-card={tile.uid}
      data-testid="shell-tile"
      onClick={onPerson ? () => onPerson(tile) : undefined}
      aria-label={`${tile.name}${me ? ' (you)' : ''}, seat ${tile.seat}${tileDetail(tile)}${label ? `, ${label.toLowerCase()}` : ''}${status?.cameraNote ? `, ${status.cameraNote.toLowerCase()}` : ''}`}
      className={cn(
        'relative flex-1 min-w-0 min-h-24 py-1 flex flex-col items-center gap-1 px-1 rounded border-2 bg-retro-card transition-colors',
        status?.video ? 'justify-end' : 'justify-center',
        tile.online ? SEAT_BORDER[i] : 'border-retro-edge opacity-60',
        ringClass(tile, status),
      )}
    >
      <span className={cn('absolute top-0.5 right-1 font-mono font-bold text-[10px] leading-none', SEAT_TEXT[i])}>P{tile.seat}</span>
      {status?.video
        ? <span className="absolute inset-0 overflow-hidden rounded-[3px]">{status.video}</span>
        : <span className="relative"><Avatar id={tile.avatar} size={48} /></span>}
      <span className={cn('relative w-full line-clamp-2 [overflow-wrap:anywhere] leading-tight font-pixel text-[7px] text-center', status?.video ? 'mt-auto bg-retro-bg/75 text-retro-text' : 'text-retro-text')}>{me ? 'YOU' : tile.name}</span>
      {label || tile.score == null
        ? <span className="font-mono font-bold text-[10px] leading-none text-retro-dim h-2.5">{label}</span>
        : <ScoreChip tile={tile} className={cn('relative text-[8px] h-2.5', status?.video && 'bg-retro-bg/75 px-0.5')} />}
      {status?.cameraNote && (
        <span
          className={cn(
            'absolute top-3 inset-x-0.5 mx-auto w-fit max-w-full px-1 rounded-sm font-mono font-bold text-[10px] leading-[11px] text-center',
            status.cameraNoteOwn ? 'bg-retro-win text-retro-bg' : 'bg-retro-bg/85 text-retro-text border border-retro-border',
          )}
          data-testid={status.cameraNoteOwn ? 'camera-audience-own' : 'camera-audience-note'}
        >
          {status.cameraNote}
        </span>
      )}
      <Badges tile={tile} status={status} size={14} />
    </button>
  )
}

function StripFace({ tile, status, me, onPerson }) {
  const i = (tile.seat - 1) % 4
  const label = stateLabel(tile)
  return (
    <button
      type="button"
      data-seat-card={tile.uid}
      data-testid="shell-tile"
      onClick={onPerson ? () => onPerson(tile) : undefined}
      aria-label={`${tile.name}${me ? ' (you)' : ''}, seat ${tile.seat}${tileDetail(tile)}${label ? `, ${label.toLowerCase()}` : ''}${status?.cameraNote ? `, ${status.cameraNote.toLowerCase()}` : ''}`}
      className="relative shrink-0 flex flex-col items-center gap-0.5 w-14"
    >
      <span className={cn('relative rounded border-2 bg-retro-card', tile.online ? SEAT_BORDER[i] : 'border-retro-border opacity-60', ringClass(tile, status))}>
        {status?.video
          ? <span className="block w-8 h-8 overflow-hidden rounded">{status.video}</span>
          : <Avatar id={tile.avatar} size={24} />}
        <Badges tile={tile} status={status} size={12} />
      </span>
      <span className="w-full line-clamp-2 [overflow-wrap:anywhere] leading-tight font-mono font-bold text-[10px] text-retro-text text-center">{me ? 'YOU' : tile.name}</span>
      <ScoreChip tile={tile} className="text-[8px]" />
    </button>
  )
}

function ViewToggle({ view, onToggle, onMinimise }) {
  return (
    <span className="flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={onToggle}
        aria-label={view === 'tiles' ? 'Switch to small faces' : 'Switch to big tiles'}
        data-testid="shell-view-toggle"
        className="min-h-11 min-w-11 flex items-center justify-center rounded border border-retro-edge bg-retro-card text-retro-dim press"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          {view === 'tiles'
            ? <><rect x="3" y="9" width="4" height="6" rx="1" /><rect x="10" y="9" width="4" height="6" rx="1" /><rect x="17" y="9" width="4" height="6" rx="1" /></>
            : <><rect x="3" y="4" width="8" height="7" rx="1" /><rect x="13" y="4" width="8" height="7" rx="1" /><rect x="3" y="13" width="8" height="7" rx="1" /><rect x="13" y="13" width="8" height="7" rx="1" /></>}
        </svg>
      </button>
      {onMinimise && (
        <button
          type="button"
          onClick={onMinimise}
          aria-label="Minimise the player row"
          data-testid="shell-minimise"
          className="min-h-11 min-w-11 flex items-center justify-center rounded border border-retro-edge bg-retro-card text-retro-dim font-pixel text-[10px] press"
        >
          ▴
        </button>
      )}
    </span>
  )
}

/**
 * @param {object} props
 * @param {boolean} props.active           render the chrome (party rooms); children always render in the same slot
 * @param {any} props.game
 * @param {string} props.myUid
 * @param {string | null} props.hostUid
 * @param {boolean} props.inLobby
 * @param {(() => void) | null} [props.onInvite]
 * @param {object} [props.footer]          EmoteBar props (onSend, cooldown, onSendText, …)
 * @param {(tile: any) => void} [props.onPerson]
 * @param {Record<string, any>} [props.statusFor]  uid -> { speaking, muted, inVoice, video, cameraNote, cameraNoteOwn }
 * @param {import('react').ReactNode} [props.trailing] footer extras (the mic)
 * @param {import('react').ReactNode} [props.notice]   a strip that sits just above the footer (voice errors)
 * @param {boolean} [props.fast]           a game too fast to play half open (no half stop for the drawer)
 * @param {import('react').ReactNode} props.children
 */
export default function PartyShell({ active, game, myUid, hostUid, inLobby, onInvite = null, footer = null, onPerson, statusFor, trailing = null, notice = null, fast = false, children }) {
  const [picked, setView] = useState(readView)
  useEffect(() => {
    try { localStorage.setItem(SHELL_VIEW_KEY, picked) } catch { /* private mode */ }
  }, [picked])
  const shortLandscape = useSyncExternalStore(subscribeShortLandscape, shortLandscapeNow, () => false)
  // Typing on the stage with the keyboard up: faces fold to one line of dots
  // and the chat row steps aside (the player's own view choice is untouched).
  const typing = useStageTyping()
  const view = typing ? 'mini' : effectiveShellView(picked, shortLandscape)

  const [pickedDrawer, setDrawer] = useState(readDrawer)
  useEffect(() => {
    try { localStorage.setItem(CHAT_DRAWER_KEY, pickedDrawer) } catch { /* private mode */ }
  }, [pickedDrawer])

  // `shellMark` arrives with the game's setup chunk, which can land after the
  // room snapshot these tiles were built from.
  const setupReady = useGameSetup(game?.gameType)
  const tiles = useMemo(() => shellTiles(game, { inLobby, hostUid, myUid, mark: setupReady ? getGameConfig(game?.gameType)?.shellMark : undefined }), [game, inLobby, hostUid, myUid, setupReady])
  const family = isPartyFamily(game)
  // COSY JUMPER hangs a stocking per seat in the wide margins (ChristmasScene).
  useEffect(() => { setFestiveSeats(seatsFromTiles(tiles)) }, [tiles])
  useEffect(() => () => setFestiveSeats(null), [])
  const present = tiles.filter(t => t.uid && memberPresent(game, t.uid, family)).length
  const showFooter = active && !!footer && (game?.status !== 'waiting' || tiles.filter(t => t.uid).length >= 2)
  const drawerOpts = { fast, chat: !!footer?.onSendText && !footer?.quiet }
  const drawer = showFooter ? effectiveChatDrawer(pickedDrawer, drawerOpts) : 'closed'
  const footerRef = useRef(null)
  const footerH = useHeight(footerRef, showFooter)
  const headerRef = useRef(null)
  const headerH = useHeight(headerRef, active)
  const keyboard = useKeyboardInset(active)
  const stageRef = useRef(null)
  // The stage outlives the game inside it, so it would open the next game as far
  // down as the last one was scrolled. A layout effect, so a page that scrolls to
  // its own caret or board on mount still has the last word.
  useLayoutEffect(() => {
    if (stageRef.current) stageRef.current.scrollTop = 0
  }, [game?.gameType])

  const seated = tiles.filter(t => !t.invite)
  const statusOf = (t) => (t.uid ? statusFor?.[t.uid] : undefined)
  const videoUids = liveVideoUids(tiles, statusFor, myUid)

  // The wrapper and the children's slot are identical whether or not the chrome
  // shows, so a room that flips between party and plain never remounts the game.
  return (
    <div
      className={cn('party-shell', active && 'h-[100dvh] flex flex-col overflow-hidden')}
      style={active ? { '--shell-bottom': `${footerH}px`, '--shell-top': `${headerH}px`, paddingBottom: keyboard || undefined } : undefined}
      data-testid={active ? 'party-shell' : undefined}
      data-view={view}
      data-drawer={active ? drawer : undefined}
      data-present={present}
    >
      {active && <header
        ref={headerRef}
        className="relative shrink-0 z-30 border-b border-retro-border bg-retro-bg/95 backdrop-blur pt-[env(safe-area-inset-top)]"
        data-testid="shell-header"
      >
        {view === 'tiles' && (
          <div className="px-2 pt-2 pb-1.5 flex items-start gap-1.5">
            <div className="flex-1 min-w-0 flex gap-1.5">
              {tiles.map(t => (t.invite
                ? <InviteTile key={t.key} seat={t.seat} onInvite={onInvite} compact={false} />
                : <BigTile key={t.key} tile={t} me={t.uid === myUid} status={statusOf(t)} onPerson={onPerson} />))}
            </div>
            <ViewToggle view={view} onToggle={() => setView(toggleShellView(view))} />
          </div>
        )}
        {view === 'strip' && (
          <div className="flex items-center gap-1.5 px-2 h-16">
            <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar">
              {tiles.map(t => (t.invite
                ? <InviteTile key={t.key} seat={t.seat} onInvite={onInvite} compact />
                : <StripFace key={t.key} tile={t} me={t.uid === myUid} status={statusOf(t)} onPerson={onPerson} />))}
            </div>
            <ViewToggle view={view} onToggle={() => setView(toggleShellView(view))} onMinimise={() => setView(toggleShellMinimised(view))} />
          </div>
        )}
        {view === 'mini' && (
          <button
            type="button"
            onClick={shortLandscape ? undefined : () => setView(toggleShellMinimised(view))}
            aria-disabled={shortLandscape || undefined}
            aria-label={shortLandscape
              ? (videoUids.length ? 'Player row, a camera is on, turn the phone upright to see it' : 'Player row, turn the phone upright to open it')
              : (videoUids.length ? 'Show the player row, a camera is on' : 'Show the player row')}
            data-testid="shell-expand"
            data-video={videoUids.length || undefined}
            className="w-full min-h-11 flex items-center justify-center gap-2"
          >
            {seated.map(t => (
              <span
                key={t.key}
                data-seat-card={t.uid}
                className={cn(
                  'w-3 h-3 rounded-full flex items-center justify-center',
                  SEAT_BG[(t.seat - 1) % 4], !t.online && 'opacity-40',
                  statusOf(t)?.speaking && 'ring-2 ring-retro-win', t.turn && 'ring-2 ring-retro-cta',
                )}
              >
                {videoUids.includes(t.uid) && <span className="w-1 h-1 rounded-full bg-retro-bg" data-testid="mini-video-dot" />}
              </span>
            ))}
            {videoUids.length > 0 && <span className="font-pixel text-[7px] text-retro-text tracking-wider" data-testid="mini-video-cue">{shortLandscape ? 'CAMERA ON · TURN UPRIGHT TO SEE' : 'CAMERA ON · TAP TO SEE'}</span>}
            {!shortLandscape && <span className="font-pixel text-[7px] text-retro-dim">▾</span>}
          </button>
        )}
      </header>}

      {active && <div ref={setConnectionSlot} className="shrink-0" data-connection-slot="" data-testid="shell-connection-slot" />}

      <div
        ref={stageRef}
        className={active ? cn('relative min-h-0 overflow-y-auto overscroll-contain', drawer === 'open' ? 'flex-none h-[max(8rem,24dvh)]' : 'flex-1') : undefined}
        data-testid={active ? 'shell-stage' : undefined}
      >
        {children}
      </div>

      {active && showFooter && (
        <footer
          ref={footerRef}
          className={cn(
            'relative z-30 border-t border-retro-border bg-retro-bg/95 backdrop-blur px-2 pt-1.5',
            keyboard ? 'pb-1.5' : 'pb-[max(0.375rem,env(safe-area-inset-bottom))]',
            drawer === 'open' ? 'flex-1 min-h-0 flex flex-col' : 'shrink-0',
            typing && 'hidden',
          )}
          data-testid="shell-footer"
        >
          {notice && <div className="absolute bottom-full inset-x-0 px-2 pb-1 space-y-1" data-testid="shell-notice">{notice}</div>}
          <Suspense fallback={<div className="h-11" />}>
            <EmoteBar variant="footer" trailing={trailing} drawer={drawer} onDrawer={setDrawer} drawerOpts={drawerOpts} {...footer} />
          </Suspense>
        </footer>
      )}
    </div>
  )
}
