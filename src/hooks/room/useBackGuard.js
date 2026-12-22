import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ref, update } from 'firebase/database'
import { db } from '../../lib/firebase'
import { getGameConfig } from '../../lib/games'
import { getPlayerId } from '../../lib/playerId'
import { backGuardKind } from '../../lib/backGuardLogic'
import { hasOpenModal } from '../useModalHistory'

// M-22: guard the browser back gesture / iOS edge-swipe during an active
// match, or in a party lobby with a friend in it (backGuardLogic), instead of
// silently ejecting the player. Pushes one history marker for the whole
// guarded window; overlays (Rules/Invite/Switcher)
// push their own marker on top via useModalHistory, so a back-gesture while
// one is open just closes that overlay (its own listener fires unconditionally)
// — this listener only reacts once ITS marker is the one actually consumed,
// i.e. it lets the topmost pushed state win. On a genuine pop past our
// marker we can't veto the browser's already-applied history change, so we
// re-push the marker (undoing the URL/entry effect) and surface the confirm
// instead; confirming does a normal client-side navigate('/') rather than
// trying to replay the exact number of back-steps.
export default function useBackGuard({ game, gameId, mySeat }) {
  const navigate = useNavigate()
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false)

  // What leaving would cost this client: a live round ('match'), a party with
  // friends in it ('party'), or nothing. Spectators are never guarded.
  const guardKind = game
    ? backGuardKind(game, { uid: getPlayerId(), mySeat, nPlayer: !!getGameConfig(game.gameType).nPlayer })
    : null
  const guarded = !!guardKind
  const isActivePlay = guardKind === 'match'

  useEffect(() => {
    if (!guarded) return
    // One marker is enough: a lobby that empties and fills again keeps it.
    if (!window.history.state?.matchGuard) window.history.pushState({ matchGuard: true }, '')

    const onPopState = (e) => {
      if (e.state?.matchGuard) return
      // An open overlay's own marker: its listener handles this back press.
      if (e.state?.modalHistory && hasOpenModal()) return
      window.history.pushState({ matchGuard: true }, '')
      setShowLeaveConfirm(true)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [guarded, gameId])

  const cancelLeaveMatch = () => setShowLeaveConfirm(false)
  // LEAVE tells the opponent straight away instead of letting them sit out the
  // 120 s abandon window: a `leftAt` marker on this player's OWN presence seat
  // (never the opponent's, never the result) that also drops every connection
  // of the seat, so their CLAIM WIN transaction sees the seat offline. The
  // marker clears if this player reopens the room (useRoomPresence). Party
  // rooms need nothing extra — unmounting marks the seat offline and the
  // coordinator hands over.
  const confirmLeaveMatch = () => {
    setShowLeaveConfirm(false)
    if (db && isActivePlay && mySeat && !getGameConfig(game.gameType).nPlayer) {
      update(ref(db, `games/${gameId}/presence/${mySeat}`), { leftAt: Date.now(), online: false, conns: null }).catch(() => {})
    }
    navigate('/')
  }
  const handleHomeLinkClick = (e) => {
    if (guarded) {
      e.preventDefault()
      setShowLeaveConfirm(true)
    }
  }

  return { showLeaveConfirm, leaveKind: guardKind, cancelLeaveMatch, confirmLeaveMatch, handleHomeLinkClick }
}
