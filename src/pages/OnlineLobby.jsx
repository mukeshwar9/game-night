import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import Avatar from '../components/Avatar'
import EmptyState from '../components/EmptyState'
import BottomSheet from '../components/BottomSheet'
import GameCard from '../components/GameCard'
import Onboarding from '../components/LazyOnboarding'
import useBusy from '../hooks/useBusy'
import { useAuth } from '../lib/AuthContext'
import { getGameConfig } from '../lib/games'
import { getPlayerId } from '../lib/playerId'
import { defaultAvatarForId } from '../lib/avatarKit'
import { recordRoom } from '../lib/profile'
import { recordPlay } from '../lib/analytics'
import { trackRoomCreated, trackRoomJoined } from '../lib/track'
import { generateGameId } from '../lib/gameLogic'
import { claimPublicRoom, createPublicRoom, getPublicGameTypes, subscribePublicRooms } from '../lib/matchmaking'
import { cn } from '@/lib/utils'
const getPlayerName = profile => profile?.displayName || localStorage.getItem('playerName') || ''
export default function OnlineLobby() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { profile } = useAuth()
  const [rooms, setRooms] = useState([])
  const [filter, setFilter] = useState(params.get('game') || 'all')
  const [createType, setCreateType] = useState(params.get('game') || 'tictactoe')
  const [joinBusy, setJoinBusy] = useState(null)
  const [createBusy, runCreate] = useBusy()
  const [showOnboarding, setShowOnboarding] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const games = useMemo(() => getPublicGameTypes(), [])
  const name = getPlayerName(profile)
  const avatar = profile?.avatar || localStorage.getItem('playerAvatar') || defaultAvatarForId(getPlayerId())
  const visibleRooms = filter === 'all' ? rooms : rooms.filter(room => room.gameType === filter)
  useEffect(() => subscribePublicRooms(setRooms), [])
  const ensureName = () => { if (name) return true; setShowOnboarding(true); return false }
  const joinRoom = async room => {
    if (!ensureName()) return
    setJoinBusy(room.gameId)
    try {
      const result = await claimPublicRoom({ gameId: room.gameId, playerId: getPlayerId(), playerName: name, playerAvatar: avatar })
      if (!result.ok) { toast('ROOM NO LONGER AVAILABLE — PICK ANOTHER'); setRooms(current => current.filter(item => item.gameId !== room.gameId)); return }
      // Race rooms seat by uid (no X/O symbol to remember).
      if (!result.party) sessionStorage.setItem(`game-${room.gameId}`, JSON.stringify({ symbol: 'O', name }))
      recordRoom({ id: room.gameId, gameType: result.gameType })
      trackRoomJoined(result.gameType, 'public')
      navigate(`/game/${room.gameId}`)
    } catch { toast.error("COULDN'T JOIN ROOM — TRY AGAIN") } finally { setJoinBusy(null) }
  }
  const createRoom = () => runCreate(async () => {
    if (!ensureName()) return
    const gameId = generateGameId()
    await createPublicRoom({ gameId, gameType: createType, playerId: getPlayerId(), playerName: name, playerAvatar: avatar })
    recordPlay(createType, 'multi')
    trackRoomCreated(createType, 'public')
    if (!getGameConfig(createType)?.nPlayer) sessionStorage.setItem(`game-${gameId}`, JSON.stringify({ symbol: 'X', name }))
    recordRoom({ id: gameId, gameType: createType })
    navigate(`/game/${gameId}`)
  }, () => toast.error("COULDN'T CREATE ROOM — TRY AGAIN"))
  const CreateIcon = getGameConfig(createType)?.Icon
  if (showOnboarding) return <Onboarding onDone={() => setShowOnboarding(false)} />
  return <main className="min-h-screen bg-retro-bg flex flex-col items-center p-4"><div className="w-full max-w-2xl space-y-5">
    {/* The tab bar and logo already go home, and the private-room card was
        a second copy of the footer link below — one title, then the rooms. */}
    <div><h1 className="font-pixel text-base text-retro-cta text-glow-cta">FIND AN OPPONENT</h1><p className="font-mono text-[11px] text-retro-dim mt-1">Join someone waiting, or open a public room.</p></div>
    <div className="bg-retro-card border border-retro-border rounded p-3 space-y-3"><div className="flex items-center justify-between"><p className="font-pixel text-[10px] text-retro-text tracking-wider">WAITING ROOMS</p><span className="font-mono text-[10px] text-retro-dim">{visibleRooms.length} OPEN</span></div>
      <div className="relative"><div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 pr-8"><button onClick={() => setFilter('all')} className={cn('shrink-0 min-h-11 min-w-11 px-3 rounded border font-pixel text-[8px]', filter === 'all' ? 'border-retro-cta text-retro-cta bg-retro-tint-cta' : 'border-retro-border text-retro-dim')}>ALL</button>{games.map(game => <button key={game.type} onClick={() => setFilter(game.type)} className={cn('shrink-0 min-h-11 min-w-11 px-3 rounded border font-pixel text-[8px]', filter === game.type ? 'border-retro-cta text-retro-cta bg-retro-tint-cta' : 'border-retro-border text-retro-dim')}>{game.label}</button>)}</div><div className="pointer-events-none absolute right-0 top-0 bottom-1 w-8 bg-gradient-to-l from-retro-card to-transparent" aria-hidden="true" /></div>
      {visibleRooms.length === 0 ? <EmptyState>{filter === 'all' ? 'NO ONE IS WAITING YET' : `NO ${getGameConfig(filter).label} ROOMS YET`}</EmptyState> : <div className="space-y-2">{visibleRooms.map(room => { const busy = joinBusy === room.gameId; return <div key={room.gameId} className="flex items-center gap-3 bg-retro-surface border border-retro-border rounded p-2.5"><Avatar id={room.hostAvatar} size={36} /><div className="min-w-0 flex-1"><p className="font-pixel text-[9px] text-retro-cta truncate">{getGameConfig(room.gameType).label}</p><p className="font-mono text-[11px] text-retro-text truncate">{room.hostName} <span className="text-retro-dim">· WAITING</span></p></div><button onClick={() => joinRoom(room)} disabled={!!joinBusy || createBusy} className="min-h-11 px-3 bg-retro-cta text-retro-bg font-pixel text-[9px] rounded disabled:opacity-50">{busy ? 'JOINING…' : 'JOIN'}</button></div> })}</div>}
    </div>
    <div className="bg-retro-card border border-retro-border rounded p-3 space-y-3"><p className="font-pixel text-[10px] text-retro-text tracking-wider">OPEN A PUBLIC ROOM</p><div className="flex gap-2"><button type="button" onClick={() => setPickerOpen(true)} aria-haspopup="dialog" className="min-h-11 flex-1 min-w-0 flex items-center gap-2 bg-retro-surface border border-retro-border rounded px-2.5 text-left hover:border-retro-cta/50 transition-colors"><span className="w-6 h-6 shrink-0 flex items-center justify-center text-retro-dim" aria-hidden="true">{CreateIcon && <CreateIcon />}</span><span className="flex-1 min-w-0 font-pixel text-[9px] text-retro-text truncate">{getGameConfig(createType).label}</span><span className="sr-only"> </span><span className="shrink-0 font-mono text-[11px] text-retro-cta">Change</span></button><button onClick={createRoom} disabled={createBusy || !!joinBusy} className="min-h-11 px-3 bg-retro-cta text-retro-bg font-pixel text-[9px] rounded hover:shadow-neon-cta transition press disabled:opacity-50">{createBusy ? 'CREATING…' : 'CREATE'}</button></div></div>
    <p className="text-center font-mono text-[11px] text-retro-dim">Playing with someone you know? <Link to="/games?intent=friend" className="inline-flex min-h-11 items-center text-retro-cta">Make a private room</Link></p>
  </div>
    {pickerOpen && (
      <BottomSheet onClose={() => setPickerOpen(false)} ariaLabel="Choose a game for your public room" className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="font-pixel text-[10px] text-retro-dim tracking-widest">CHOOSE A GAME</p>
          <button onClick={() => setPickerOpen(false)} aria-label="Close" className="font-pixel text-[10px] text-retro-dim hover:text-retro-text transition-colors p-3 -m-2">✕</button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {games.map(game => (
            <GameCard key={game.type} game={game} disabled={false} onTap={g => { setCreateType(g.type); setPickerOpen(false) }} />
          ))}
        </div>
      </BottomSheet>
    )}
  </main>
}
