import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchContinueRooms, dismissContinueRoom } from '../lib/continueRooms'
import { getGameConfig } from '../lib/games'
import useBusy from '../hooks/useBusy'
import Avatar from './Avatar'
import Skeleton from './loading/Skeleton'
import { cn } from '@/lib/utils'
import { GameArt, artTypeOf } from './GameArt'
import { toast } from 'sonner'

/* eslint-disable react-refresh/only-export-components */

const TONE_CLASSES = {
  action: 'text-retro-cta text-glow-cta arcade-blink',
  win: 'text-retro-win text-glow-win',
  dim: 'text-retro-dim',
}

// One Continue Playing row. Split out from the parent so the dismiss button's
// busy state (useBusy) is scoped per-row instead of one shared flag blocking
// every other row's button while a dismiss is in flight.
function ContinueRow({ room: r, onDismissed }) {
  const navigate = useNavigate()
  const [busy, runBusy] = useBusy()
  const cfg = getGameConfig(r.gameType)
  const Icon = cfg?.Icon
  const isDismissable = r.status === 'waiting' && !r.opponent

  const dismiss = () => runBusy(
    async () => { await dismissContinueRoom(r); onDismissed(r.id) },
    () => toast.error('COULD NOT REMOVE ROOM. TRY AGAIN.'),
  )

  return (
    <div className="w-full flex items-center gap-1 bg-retro-card border border-retro-border rounded pl-3 pr-1 py-2.5 hover:border-retro-p1/50 transition-colors">
      <button
        onClick={() => navigate(`/game/${r.id}`)}
        disabled={busy}
        className="flex-1 min-w-0 flex items-center gap-2.5 disabled:opacity-50 press-card transition-transform"
      >
        <div className="relative w-8 h-8 shrink-0 rounded-lg overflow-hidden flex items-center justify-center text-retro-dim border border-retro-border">
          {Icon && <Icon />}
          <GameArt type={cfg ? artTypeOf(cfg) : r.gameType} className="absolute inset-0 w-full h-full block" />
        </div>
        <div className="flex-1 min-w-[40%] flex items-center gap-2">
          {r.opponent ? (
            <Avatar id={r.opponent.avatar} size={22} />
          ) : null}
          <div className="min-w-0 text-left">
            <p className="font-pixel text-[9px] text-retro-text tracking-wide truncate">{cfg?.label}</p>
            <p className="font-mono text-[10px] text-retro-dim truncate">
              {r.opponent
                ? `${r.opponent.name}${r.opponent.extra ? ` +${r.opponent.extra}` : ''}`
                : r.id}
            </p>
          </div>
        </div>
        {/* The status gives way before the game name does: a long chip
            (WAITING FOR OPPONENT) used to squeeze the name down to "TIC …". */}
        <span
          title={r.chip.text}
          className={cn('font-pixel text-[8px] text-right min-w-0 max-w-[45%] truncate', TONE_CLASSES[r.chip.tone] || TONE_CLASSES.dim)}
        >
          {r.chip.text}
        </span>
      </button>
      {isDismissable && (
        <button
          onClick={dismiss}
          disabled={busy}
          aria-label={busy ? 'Removing room' : 'Remove room'}
          className="min-h-11 min-w-11 shrink-0 flex items-center justify-center text-retro-dim hover:text-retro-p2 font-pixel text-[9px] rounded transition-colors disabled:opacity-40"
        >
          {busy ? '…' : '✕'}
        </button>
      )}
    </div>
  )
}

// The rooms to resume, loaded once per visit; `null` while loading.
export function useContinueRooms() {
  const [rooms, setRooms] = useState(null)

  useEffect(() => {
    let cancelled = false
    fetchContinueRooms().then(list => { if (!cancelled) setRooms(list) })
    return () => { cancelled = true }
  }, [])

  const dismissed = useCallback((id) => setRooms(list => list.filter(r => r.id !== id)), [])
  return [rooms, dismissed]
}

// A party with friends still in it: the first thing on Home, so a player who
// stepped out has one obvious way back.
export function BackToParty({ room }) {
  const navigate = useNavigate()
  if (!room) return null
  const [first, ...more] = room.partyFriends
  const who = more.length ? `${first} +${more.length}` : first
  return (
    <button
      type="button"
      onClick={() => navigate(`/game/${room.id}`)}
      data-testid="back-to-your-party"
      className="max-w-md mx-auto w-full min-h-14 flex flex-col items-center justify-center gap-1 py-2 px-3 border-2 border-retro-cta bg-retro-tint-cta rounded shadow-neon-cta transition press-card"
    >
      <span className="font-pixel text-[10px] tracking-widest text-retro-text">BACK TO YOUR PARTY</span>
      <span className="max-w-full truncate font-mono text-[11px] text-retro-dim">{who} {more.length ? 'are' : 'is'} still there</span>
    </button>
  )
}

export default function ContinuePlaying({ rooms, onDismissed }) {
  if (rooms === null) {
    return (
      <div className="space-y-1.5">
        <label className="font-pixel text-[10px] text-retro-dim tracking-wider">CONTINUE PLAYING</label>
        <div className="space-y-1.5">
          {[0, 1].map(i => (
            <div key={i} className="w-full flex items-center gap-2.5 bg-retro-card border border-retro-border rounded px-3 py-2.5">
              <Skeleton pulse className="w-8 h-8 shrink-0" />
              <div className="flex-1 min-w-0 space-y-1.5">
                <Skeleton pulse className="h-2.5 w-24" />
                <Skeleton pulse className="h-2 w-14" />
              </div>
              <Skeleton pulse className="h-2 w-8 shrink-0" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (rooms.length === 0) return null

  return (
    <div className="space-y-1.5">
      <label className="font-pixel text-[10px] text-retro-dim tracking-wider">CONTINUE PLAYING</label>
      <div className="space-y-1.5">
        {rooms.map(r => (
          <ContinueRow key={r.id} room={r} onDismissed={onDismissed} />
        ))}
      </div>
    </div>
  )
}
