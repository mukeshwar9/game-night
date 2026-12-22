import { Suspense, useEffect, useRef, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ref, update, set as dbSet, runTransaction, serverTimestamp } from 'firebase/database'
import { pendingRoll, lastRollMatches } from '../lib/diceLogic'
import { db } from '../lib/firebase'
import { normalizeBoard, generateGameId } from '../lib/gameLogic'
import { chatLockFor, freshGameState, getGameConfig, resultMarginFor, isKnownGameType, isQuietRoom, lobbySwitchOverrides, withFirstMover, PARTY_LOBBY, buildPartyRoom } from '../lib/games'
import { importWithRetry, lazyWithRetry } from '../lib/lazyWithRetry'
import { getPlayerId } from '../lib/playerId'
import { defaultAvatarForId } from '../lib/avatarKit'
import { recordRoom, recordMatch } from '../lib/profile'
import { recordPlay, recordRoundEnd } from '../lib/analytics'
import { trackGameFinished } from '../lib/track'
import { setTelemetryContext } from '../lib/telemetry'
import { isSeatOnline } from '../lib/presenceLogic'
import { resultRole, showsWinBurst } from '../lib/resultMoodLogic'
import LoadingLine from '@/components/loading/LoadingLine'
import GameStatus from '../components/GameStatus'
import PlayerCard from '../components/PlayerCard'
import VoiceShell from '../components/voice/VoiceShell'
import { shellActive } from '../lib/partyShellLogic'
import { isFastGame } from '../lib/chatDrawerLogic'
import WaitingRoom from '../components/WaitingRoom'
import InviteFriendModal from '../components/InviteFriendModal'
import WinEffect from '../components/WinEffect'
import SaveCard from '../components/SaveCard'
import OfflineNotice from '../components/loading/OfflineNotice'
import ProposalBanner from '../components/ProposalBanner'
import DeadEnd, { deadEndPrimaryClass } from '../components/DeadEnd'
import GameSwitcher from '../components/GameSwitcher'
import SettingsButton from '../components/SettingsButton'
import { useMusicScene } from '../lib/music'
import { roomMusicScene } from '../lib/musicLogic'
import ReactionFloats from '../components/ReactionFloats'
import { sounds } from '../lib/sounds'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { VideoCallReactionDock, VideoCallShell } from '../components/VideoCallLayout'
import RulesModal, { RulesButton } from '../components/RulesModal'
import LiveAnnouncer from '../components/LiveAnnouncer'
import Onboarding from '../components/LazyOnboarding'
import WatchingChip from '../components/WatchingChip'
import SeatOffer from '../components/SeatOffer'
import { isMyTurn, roomAnnouncement, seatedIds, spectatorCount } from '../lib/roomLogic'
import useRoomSession, { UPDATE_NEEDED_ERROR } from '../hooks/room/useRoomSession'
import UpdateNeeded from '../components/UpdateNeeded'
import PartyAccessNotice from '../components/PartyAccessNotice'
import { VoiceProvider } from '../components/voice/VoiceProvider'
import VoicePanel from '../components/voice/VoicePanel'
import useProposal from '../hooks/room/useProposal'
import useAbandonRecovery from '../hooks/room/useAbandonRecovery'
import useBackGuard from '../hooks/room/useBackGuard'
import useFloats from '../hooks/room/useFloats'
import useRoomEffect from '../hooks/room/useRoomEffect'
import useArrival from '../hooks/room/useArrival'
import ArrivalMoment from '../components/ArrivalMoment'
import { arrivingCount, countdownEligible, movesBlocked } from '../lib/arrivalLogic'
import useServerClock, { getServerNow } from '../hooks/useServerClock'
import useTurnTitle from '../hooks/room/useTurnTitle'
import useScreenWakeLock from '../hooks/room/useScreenWakeLock'
import { buildSwitchUpdates, nextStarter } from '../hooks/room/roomUpdates'
// Game-night mode: night scoreboard, winner-stays seating, host controls.
import NightPanel from '../components/NightPanel'
import useRoomFeedWatchdog from '../hooks/room/useRoomFeedWatchdog'
import BottomSheet from '../components/BottomSheet'
import { RoomSwitchContext } from '../lib/roomSwitchContext'
import { recordNightMatch, nightSwitchUpdates, hostUidOf } from '../lib/night'
import { effectiveCap, partyMembers } from '../lib/partyLogic'
import { rotateWinnerStays } from '../lib/nightLogic'
import { getArrowsMatchEnd } from '../lib/arrowsLogic'
// Match-end rule, shared with the results Cloud Function (functions/).
import { matchTargetFor, isMatchFinish, isCoopGame } from '../lib/matchRules'
import { LEADERBOARD_ENABLED } from '../lib/features'
import { haptic, hapticNotify } from '../lib/haptics'
import { moveFeedbackPlan } from '../lib/motion'
import { canFocus, canFocusPage } from '../lib/focusLogic'
import useFocusMode from '../hooks/useFocusMode'
import FocusStage, { FocusButton, FocusFrame, FocusSeat } from '../components/FocusStage'

// The reaction bar and animated emoji pull in framer-motion (~120 KB). Load
// them only when a room first shows the bar or floats a reaction, not with
// the room page itself.
const EmoteBar = lazyWithRetry(() => import('../components/EmoteBar'))

// Real-time custom arenas (M-05/M-24) — physics-driven games with their own
// dedicated page component, square/wide viewport-hungry courts, and a live
// score that keeps changing even while a modal hides the board.
const REALTIME_CUSTOM_GAMES = new Set(['pong', 'snake', 'tron', 'sumo', 'spaceduel', 'pacmac', 'airhockey', 'paint', 'puckrush', 'stickyfingers', 'fenderbender', 'bonkbuggies', 'quiver'])

function toArray(val) {
  if (!val) return []
  if (Array.isArray(val)) return val
  return Object.values(val)
}

// M-64: after ~8s on a stalled room-join, surface a "still connecting" hint
// plus a way out instead of leaving a bare spinner with no escape.
function LoadingScreen() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 8000)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="min-h-screen bg-retro-bg flex flex-col items-center justify-center gap-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <LoadingLine />
      {slow && (
        <div className="flex flex-col items-center gap-2">
          <p className="font-pixel text-[10px] text-retro-dim tracking-wider">STILL CONNECTING…</p>
          <Link
            to="/"
            className="font-pixel text-[10px] text-retro-p1 text-glow-p1 hover:opacity-80 transition-opacity inline-block p-3 -m-3"
          >
            CANCEL
          </Link>
        </div>
      )}
    </div>
  )
}

// Suspense fallback while a game's page or board chunk downloads (machine
// work, so the same PixelDots line as the room's own loading screen).
// The room's outer frame. On its own it is a full-screen page; inside the
// party shell it fills the shell's stage band instead (the shell owns the
// screen height and the safe areas), so the room never scrolls as a page.
function roomFrameClass(inShell) {
  return inShell
    ? 'min-h-full bg-retro-bg flex flex-col items-center px-3 pt-2 pb-3'
    : 'min-h-screen bg-retro-bg flex flex-col items-center p-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]'
}

function HomeLink({ compact, onClick }) {
  return (
    <Link
      to="/"
      onClick={onClick}
      aria-label={compact ? 'Home' : undefined}
      className={cn('shrink-0 font-pixel text-[10px] text-retro-dim hover:text-retro-p1 transition-colors inline-flex items-center min-h-11 p-3 -m-3', compact && 'min-w-11 justify-center')}
    >
      {compact ? '←' : '← HOME'}
    </Link>
  )
}

// What you are playing and which room you are in: its own quiet line, or
// (`inline`, the fitted party room) squeezed into the header row.
function RoomMeta({ label, gameId, inline = false }) {
  return (
    <p className={cn(
      'game-room-meta font-pixel text-retro-dim tracking-widest text-center',
      inline ? 'flex-1 min-w-0 truncate text-[8px]' : 'text-[9px] -mt-2',
    )}>
      {label} <span aria-hidden="true">·</span> ROOM <span className="text-retro-p1">{gameId}</span>
    </p>
  )
}

function GameAreaFallback() {
  return <LoadingLine className="py-12" />
}

// M-22: lightweight in-app confirm for an intercepted back-gesture / "← HOME"
// tap during an active match — full-screen so a fast edge-swipe can't miss
// it, same danger-toned vocabulary as the rest of the app's destructive
// confirmations. Rendered above everything else, including modal backdrops.
// A centred BottomSheet without its own history marker: the back gesture that
// opened it is already being guarded (useBackGuard).
function LeaveMatchConfirm({ party = false, onConfirm, onCancel }) {
  const title = party ? 'LEAVE THE PARTY?' : 'LEAVE MATCH?'
  return (
    <BottomSheet glass
      centered
      history={false}
      onClose={onCancel}
      ariaLabel={party ? 'Leave the party?' : 'Leave match?'}
      layerClassName="z-[70]"
      className="border-retro-danger/60 text-center space-y-4"
    >
      <p className="font-pixel text-[11px] text-retro-danger text-glow-danger tracking-widest">{title}</p>
      <p className="font-mono text-[11px] text-retro-dim leading-relaxed">{party ? 'YOUR FRIENDS STAY HERE. YOU CAN COME BACK FROM HOME.' : "YOU'LL LEAVE THE ROUND MID-PLAY."}</p>
      <div className="flex gap-2">
        <button
          onClick={onCancel}
          className="flex-1 px-4 py-2.5 border border-retro-border text-retro-text font-pixel text-[10px] rounded hover:border-retro-p1/50 transition press"
        >
          STAY
        </button>
        <button
          onClick={onConfirm}
          className="flex-1 px-4 py-2.5 bg-retro-danger text-retro-bg font-pixel text-[10px] rounded hover:shadow-neon-danger transition press"
        >
          LEAVE
        </button>
      </div>
    </BottomSheet>
  )
}

// A move's sound and haptic, timed to the piece: at once for pieces that
// appear in place, when the disc lands for boards that drop it (registry
// `landMs`). The mover's own finger gets a light tick at the touch.
function playLanded(cfg, symbol, { touch = false } = {}) {
  for (const { at, kind } of moveFeedbackPlan(cfg?.landMs ?? 0, { touch })) {
    const play = kind === 'touch' ? () => sounds.touch() : () => sounds.move(symbol)
    if (at) setTimeout(play, at)
    else play()
  }
}

// The invite sheet's party mode: head-count and cap of a party-first room.
function partyInviteInfo(game, cfg) {
  if (!game?.partyRoom) return null
  const members = partyMembers(game, !!cfg?.nPlayer)
  const hostName = members.find(m => m.uid === hostUidOf(game))?.name
  return { size: members.length, cap: effectiveCap(game, cfg), hostName }
}

// The result screen's one-tap GG goes out as an ordinary room reaction.
const GG_GLYPH = '🤝'

export default function Game() {
  const { gameId } = useParams()
  const navigate = useNavigate()
  const {
    game, loading, error, errorGameType, needName, invite, joinWithName, opponentOnline, opponentLeft, opponentAway,
    mySeat, mySymbol, connected, seatOffer, takeSeat, midJoin,
  } = useRoomSession(gameId)
  useRoomFeedWatchdog(gameId, game?.gameType)
  const [creatingRoom, setCreatingRoom] = useState(false)
  const [showWinEffect, setShowWinEffect] = useState(false)
  const [winEffectWinner, setWinEffectWinner] = useState(null)
  const [winEffectIntensity, setWinEffectIntensity] = useState('round')
  const [showRules, setShowRules] = useState(false)
  const [showInvite, setShowInvite] = useState(false)
  // Focus mode (registry `focus`): the board alone, full screen.
  const focusMode = useFocusMode()
  const [focusChat, setFocusChat] = useState(false)
  const prevStatus = useRef(null)
  const prevTurn = useRef(null)
  const prevFilledCount = useRef(0)
  const prevDiceLast = useRef(null)
  const prevDiceTurnScore = useRef(0)
  const prevDiceRollIndex = useRef(0)
  const prevMoveCount = useRef(0)
  // F-48: the one unacknowledged board move (its token, 0 = none). A ref for
  // re-entry protection inside handleMove, mirrored to state for rendering.
  const pendingMoveRef = useRef(0)
  const moveTokenRef = useRef(0)
  const [movePending, setMovePending] = useState(false)
  const [moveSlow, setMoveSlow] = useState(false)
  const blockedMoveFeedbackAt = useRef(0)
  // Lobby liveliness (waiting-room chat/switch/join cues) bookkeeping.
  const mySwitchedTo = useRef(null)
  const lobbyLivelinessInit = useRef(false)
  const prevLobbyGameType = useRef(null)
  const prevLobbyHasOpponent = useRef(false)

  const { floats, sendEmote, sendChat, emoteCooldown, chatCooldown, announcement: chatAnnouncement } = useFloats({ game, gameId, mySymbol })
  // Error reports (telemetry.js) carry the current gameType.
  useEffect(() => {
    setTelemetryContext({ gameType: game?.gameType ?? null })
    return () => setTelemetryContext({})
  }, [game?.gameType])
  const { showAbandonBanner, claimingWin, claimAbandonedWin } =
    useAbandonRecovery({ game, gameId, mySymbol, opponentOnline, opponentLeft })
  const { showLeaveConfirm, leaveKind, cancelLeaveMatch, confirmLeaveMatch, handleHomeLinkClick } =
    useBackGuard({ game, gameId, mySeat })
  // Per-game background protocols (registry `roomEffect`, e.g. Pig's seed).
  useRoomEffect({ game, gameId, mySymbol })
  // The friend-arrival beat: "NAME IS HERE!" and a 3·2·1 from the room's
  // server timestamp before a duel's first move (arrivalLogic.js).
  const arrival = useArrival(game)
  const { now: clockNow } = useServerClock({ tickMs: 30_000 })

  // Turn/result line for screen readers (<LiveAnnouncer>) and the background
  // tab title — 2P rooms speak for the seat, party rooms for the uid.
  const isPartyRoom = !!(game && getGameConfig(game.gameType).nPlayer)
  const turnMe = isPartyRoom ? getPlayerId() : mySeat
  const announcement = roomAnnouncement(game, { me: turnMe, party: isPartyRoom, coop: !!(game && getGameConfig(game.gameType).coop) })
  useTurnTitle(isMyTurn(game, turnMe))
  // A live match keeps the phone awake: auto-lock would background the app
  // and take the player offline while they wait out an opponent's turn.
  useScreenWakeLock(game?.status === 'playing')
  // Background music follows the room: waiting loop, the game's genre loop
  // while playing, the results loop once a round ends.
  useMusicScene(roomMusicScene(game), game?.gameType ?? null)

  // Sounds + win effect — react to game state changes
  useEffect(() => {
    if (!game) return
    // F-48: while this client's own move is unacknowledged the snapshot is
    // only its optimistic local echo — hold the finish sound, win effect and
    // match record (and the prev* bookkeeping) until the write settles; the
    // effect re-runs then, or sees the rolled-back state if it was rejected.
    if (movePending) return
    const cfg = getGameConfig(game.gameType)

    if (cfg.nPlayer) {
      // Game night: count the finished party match (idempotent — see night.js).
      if (prevStatus.current === 'playing' && game.status === 'finished') recordNightMatch(gameId, game.gameType)
      // Play counters (analytics.js): the room's host/coordinator records each
      // finished party round, once. (Pages that end rounds in page-local
      // phases instead of status 'finished' record their own.)
      if (prevStatus.current === 'playing' && game.status === 'finished' && hostUidOf(game) === getPlayerId()) {
        recordRoundEnd(game.gameType, 'multi', 'finished')
      }
      if (prevStatus.current === 'playing' && game.status === 'finished' && game.players?.[getPlayerId()]) {
        trackGameFinished(game.gameType, 'multi', 'finished')
      }
      prevStatus.current = game.status
      return
    }

    if (prevStatus.current === 'waiting' && game.status === 'playing') {
      sounds.join()
      // Games without the countdown (real-time, custom pages) still greet the
      // waiting host; the countdown games do it with the arrival banner.
      if (mySymbol.current === 'X' && game.players?.O && !countdownEligible(cfg, game)) {
        toast(`${(game.players.O.name || 'YOUR FRIEND').toUpperCase()} IS HERE!`)
      }
    }

    if (prevStatus.current === 'playing' && game.status === 'finished') {
      const w = game.winner
      // Play counters (analytics.js): one client records each round — the
      // winner's (X on a draw). A finish while the loser is offline is an
      // abandonment, which is exactly the CLAIM WIN / LEAVE path.
      if (mySymbol.current && mySymbol.current === (w === 'draw' ? 'X' : w)) {
        const loser = w === 'X' ? 'O' : w === 'O' ? 'X' : null
        const outcome = loser && !isSeatOnline(game.presence?.[loser]) ? 'abandoned' : 'finished'
        recordRoundEnd(game.gameType, 'multi', outcome)
      }
      // Product analytics (track.js): every seated client reports its own result.
      if (mySymbol.current) {
        const abandoned = w !== 'draw' && w === mySymbol.current && !isSeatOnline(game.presence?.[w === 'X' ? 'O' : 'X'])
        trackGameFinished(game.gameType, 'multi', isCoopGame(game.gameType) ? 'finished'
          : abandoned ? 'abandoned' : w === 'draw' ? 'draw' : w === mySymbol.current ? 'win' : 'loss')
      }
      // Round wins reached the target (or Password / Arrows' final round) —
      // the same rule the results function credits the leaderboard on.
      const isMatch = isMatchFinish(game)
      // Co-op finishes (Word Co-op, Password's team score) have no winner or
      // loser: play the match fanfare, skip the DRAW overlay and keep them
      // out of W/L stats and the night standings.
      const coopFinish = isCoopGame(game.gameType)
      if (coopFinish) sounds.matchWin()
      else if (w === 'draw') sounds.draw()
      else if (w === mySymbol.current) (isMatch ? sounds.matchWin() : sounds.win())
      else if (mySymbol.current) sounds.lose()
      setWinEffectWinner(w)
      setWinEffectIntensity(isMatch ? 'match' : 'round')
      // The burst is the winner's: a loser or a spectator gets the calm screen.
      setShowWinEffect(!coopFinish && showsWinBurst(resultRole({ winner: w, mySymbol: mySymbol.current })))
      // Game night: count the decided match into tonight's standings
      // (idempotent across every client that sees the finish — see night.js).
      if (isMatch && !coopFinish) recordNightMatch(gameId, game.gameType)
      if (isMatch && mySymbol.current && !coopFinish) {
        const opSym = mySymbol.current === 'X' ? 'O' : 'X'
        recordMatch({
          gameType: game.gameType,
          won: w === mySymbol.current,
          opponentName: game.players?.[opSym]?.name,
          opponentUid: game.players?.[opSym]?.playerId,
          opponentAvatar: game.players?.[opSym]?.avatar,
        })
      }
    }

    // Count non-empty cells; `!== ''` (not truthiness) so numeric ids/heights
    // of 0 (quarto piece 0, santorini level 1 ground) still count as filled.
    const filledCount = cfg.boardSize ? normalizeBoard(game.board, cfg.boardSize).filter(v => v !== '').length : 0

    if (cfg.applyMove) {
      if (cfg.rollFace) {
        // Pig is boardless (filledCount always 0): detect an opponent action
        // by tracking the die roll index + turn score, and verify the roll
        // face against the deterministic seed (anti-cheat, see diceLogic.js).
        const opp = prevTurn.current && prevTurn.current !== mySymbol.current
        const rolled = (game.diceRollIndex ?? 0) > prevDiceRollIndex.current
        const bankedOrBust = (game.diceTurnScore ?? 0) === 0
          && prevDiceTurnScore.current > 0
          && JSON.stringify(game.diceLast) !== JSON.stringify(prevDiceLast.current)
        const isBust = Array.isArray(game.diceLast)
          ? game.diceLast[0] === 1 && game.diceLast[1] === 1
          : game.diceLast === 1
        // A roll lands when its request is resolved (by either client), so
        // the roller hears it then too; a bank is heard by the opponent.
        if (game.status === 'playing' && (rolled || (opp && bankedOrBust))) {
          if (isBust) sounds.bust()
          else sounds.move(prevTurn.current)
        }
        // Verify every resolved roll against the seed and its request's
        // server time (anti-cheat, see diceLogic.js).
        if (rolled && lastRollMatches(game, { isBig: !!cfg.bigDice }) === false) {
          toast.error('ROLL MISMATCH — TAMPERING SUSPECTED')
        }
      } else if (cfg.moveCountKey) {
        // Moves that don't always touch `board` (Blockade's pawn moves), so
        // filledCount can't detect them — track the registry's counter instead.
        if (
          game.status === 'playing' &&
          (game[cfg.moveCountKey] ?? 0) > prevMoveCount.current &&
          prevTurn.current &&
          prevTurn.current !== mySymbol.current
        ) {
          playLanded(cfg, prevTurn.current)
        }
      } else {
        // Other applyMove games: detect opponent moves by filled count increase
        if (
          game.status === 'playing' &&
          filledCount > prevFilledCount.current &&
          prevTurn.current &&
          prevTurn.current !== mySymbol.current
        ) {
          playLanded(cfg, prevTurn.current)
        }
      }
    } else {
      // Standard games: opponent's move = turn flipped to mine
      if (
        game.status === 'playing' &&
        prevTurn.current &&
        game.currentTurn !== prevTurn.current &&
        game.currentTurn === mySymbol.current
      ) {
        playLanded(cfg, prevTurn.current)
      }
    }

    prevStatus.current = game.status
    prevTurn.current = game.currentTurn
    prevFilledCount.current = filledCount
    prevDiceLast.current = game.diceLast ?? null
    prevDiceTurnScore.current = game.diceTurnScore ?? 0
    prevDiceRollIndex.current = game.diceRollIndex ?? 0
    prevMoveCount.current = cfg.moveCountKey ? (game[cfg.moveCountKey] ?? 0) : 0
  }, [game, mySymbol, gameId, movePending])

  // Lobby liveliness — while a challenge-created lobby room (`game.lobby`)
  // sits in 'waiting', surface cues for activity that would otherwise happen
  // silently behind the chat/reaction UI: a remote game-type switch (toast +
  // bell) and the second seat filling (join sound, no auto-start). Guarded to
  // lobby rooms only — legacy/link-created rooms have no `lobby` flag and
  // never run this.
  useEffect(() => {
    if (!game || !game.lobby || game.status !== 'waiting') {
      lobbyLivelinessInit.current = false
      return
    }
    if (!lobbyLivelinessInit.current) {
      lobbyLivelinessInit.current = true
      prevLobbyGameType.current = game.gameType
      prevLobbyHasOpponent.current = !!(game.players?.X && game.players?.O)
      return
    }

    if (game.gameType !== prevLobbyGameType.current) {
      if (mySwitchedTo.current === game.gameType) {
        mySwitchedTo.current = null
      } else if (mySymbol.current) {
        const opSym = mySymbol.current === 'X' ? 'O' : 'X'
        const opName = (game.players?.[opSym]?.name || 'OPPONENT').toUpperCase()
        const label = getGameConfig(game.gameType)?.label || game.gameType
        toast(`${opName} SWITCHED TO ${label}`)
        sounds.bell()
      }
    }
    prevLobbyGameType.current = game.gameType

    const hasOpponent = !!(game.players?.X && game.players?.O)
    if (hasOpponent && !prevLobbyHasOpponent.current) {
      sounds.join()
      if (mySymbol.current === 'X') toast(`${(game.players.O.name || 'YOUR FRIEND').toUpperCase()} IS HERE!`)
    }
    prevLobbyHasOpponent.current = hasOpponent
  }, [game, mySymbol])

  // M-15: a blocked tap (not your turn / round not live) otherwise resolves
  // silently on touch, which has no hover state to pre-sense a disabled
  // board. Throttled to ~1s so rapid taps during the opponent's turn don't
  // spam toasts/haptics.
  const blockedMoveFeedback = () => {
    const now = Date.now()
    if (now - blockedMoveFeedbackAt.current < 1000) return
    blockedMoveFeedbackAt.current = now
    toast.error('NOT YOUR TURN')
    hapticNotify('WARNING')
  }

  // F-48: a move is PENDING from the tap until Firebase acknowledges the write.
  // The board shows the optimistic local echo straight away, but the move
  // sound, the win effect and the round-end buttons wait for the ack; no
  // second move is accepted meanwhile (extra-turn games included), and a
  // stale promise can never release a newer move (token check). Offline taps
  // are refused instead of queued — a queued write could land later on a
  // reset or switched game.
  const handleMove = async (colOrIndex) => {
    if (!game || !mySymbol.current) return
    if (pendingMoveRef.current) return // a write is pending — ignore rapid re-taps
    if (game.status !== 'playing') { blockedMoveFeedback(); return }
    // The 3·2·1 after a friend arrives: the banner says why, so no toast.
    // Client-side only; turn and win rules are untouched.
    if (countdownEligible(getGameConfig(game.gameType), game) && movesBlocked({ startsAt: game.startsAt, now: getServerNow() })) return
    if (game.currentTurn !== mySymbol.current) { blockedMoveFeedback(); return }

    const cfg = getGameConfig(game.gameType)
    if (cfg.custom) return
    if (connected === false) {
      toast.error("YOU'RE OFFLINE — MOVE NOT SENT")
      haptic(30)
      return
    }
    // Seeded dice (Pig): the deterministic roll seed must be established
    // before any roll so no client can fall back to insecure Math.random().
    // Banks are seedless.
    if (cfg.rollFace && colOrIndex === 'roll' && !game.diceSeed) return
    // A roll already waiting on the server must resolve before anything else.
    if (cfg.rollFace && pendingRoll(game)) return
    const board = normalizeBoard(game.board, cfg.boardSize)
    const index = cfg.getMoveIndex(board, colOrIndex)
    if (index === -1) return

    // Acquire before any async preparation (Pig's roll face) so a fast second
    // tap can't compute from the pre-tap board.
    const token = ++moveTokenRef.current
    pendingMoveRef.current = token
    const release = () => {
      if (pendingMoveRef.current !== token) return
      pendingMoveRef.current = 0
      setMovePending(false)
      setMoveSlow(false)
    }

    try {
      // Pig: a roll is a request stamped with the server's time; its faces
      // don't exist until it is on the server, and either client resolves it
      // (useRoomEffect → runPigRollResolver). See diceLogic.js.
      if (cfg.rollFace && colOrIndex === 'roll') {
        setMovePending(true)
        try {
          await update(ref(db, `games/${gameId}`), {
            diceRoll: { i: game.diceRollIndex ?? 0, by: mySymbol.current, at: serverTimestamp() },
            lastActivityAt: Date.now(),
          })
        } catch {
          toast.error('ROLL NOT SENT — CHECK CONNECTION')
        } finally {
          release()
        }
        return
      }
      const movePayload = cfg.rollFace ? { action: colOrIndex } : colOrIndex

      let updates, result
      if (cfg.applyMove) {
        const applied = cfg.applyMove({ board, game, index, move: movePayload, symbol: mySymbol.current })
        // Rejected by the game's own rules (non-flanking Reversi cell, illegal
        // pop, …) — give the same feedback as any other blocked tap instead of
        // silently swallowing it.
        if (!applied) { release(); blockedMoveFeedback(); return }
        updates = applied.updates
        result = applied.result
      } else {
        const newBoard = [...board]
        newBoard[index] = mySymbol.current
        result = cfg.getWinner(newBoard)
        updates = { board: newBoard, currentTurn: mySymbol.current === 'X' ? 'O' : 'X' }
      }

      // M-47: persist the cell/edge just played so boards can render a lasting
      // marker after the placement animation ends. Board-array games only —
      // boardless games (dice/simon/visualmemory) have no cell grid to mark.
      // A hook that already set its own lastMove wins.
      if (cfg.boardSize > 0 && updates.lastMove === undefined) updates.lastMove = index

      if (result) {
        updates.winner = result.winner
        updates.status = 'finished'
        if (result.line?.length) updates.winningLine = result.line
        if (result.winner !== 'draw') {
          updates[`scores/${result.winner}`] = (game.scores?.[result.winner] || 0) + 1
        }
      }

      updates.lastActivityAt = Date.now()
      setMovePending(true)
      // Feedback is for the touch and the piece landing, not the network: the
      // optimistic echo draws the piece now, so its sound and haptic play now
      // (or when it lands, for dropped discs) rather than one round trip
      // later. A slow ack gets a visible "SAVING MOVE…" line; a failed one a
      // toast, and Firebase rolls the piece back.
      if (!cfg.quietMoves) playLanded(cfg, mySymbol.current, { touch: true })
      const slowTimer = setTimeout(() => { if (pendingMoveRef.current === token) setMoveSlow(true) }, 1200)
      try {
        await update(ref(db, `games/${gameId}`), updates)
      } catch {
        // Firebase rolls the optimistic echo back to the server's state.
        toast.error('MOVE NOT SAVED — CHECK CONNECTION')
      } finally {
        clearTimeout(slowTimer)
        release()
      }
    } catch {
      release()
      toast.error('MOVE FAILED — TRY AGAIN')
    }
  }

  // Apply functions (called directly when no second player / opponent offline)
  const applyPlayAgain = async () => {
    // Arrows: a decided/final match must start over, never advance into a
    // 4th tier-less round (safety net behind the page's New Match routing).
    if (game.gameType === 'arrows' && getArrowsMatchEnd(game)) return applyNewMatch()
    const starter = nextStarter(game)
    const fresh = freshGameState(game.gameType, game)
    // Word Race keeps its used answer indexes across rematches so PLAY AGAIN
    // cannot hand out the same puzzle repeatedly within a room.
    if (game.gameType === 'wordrace' && game.round?.used) {
      fresh.round = { used: game.round.used, roundNum: (game.round.roundNum || 1) + 1 }
    }
    try {
      if (game.gameType === 'wordcoop') {
        const seed = `${Date.now()}-${Math.random().toString(36).slice(2)}`
        // The Wordle answer list is ~100 KB: load it only when a co-op round
        // actually starts, never as part of the room page.
        const [{ getAnswerList }, { buildWordCoopRoundStart }] = await Promise.all([
          importWithRetry(() => import('../lib/dictionary')),
          importWithRetry(() => import('../lib/wordcoopLogic')),
        ])
        const round = buildWordCoopRoundStart({
          answerList: getAnswerList(),
          previousRound: game.round,
          seed,
          starter,
        })
        await update(ref(db, `games/${gameId}`), {
          ...freshGameState('wordcoop'),
          status: 'playing',
          winner: null,
          winningLine: null,
          proposal: null,
          starter,
          currentTurn: starter,
          round,
          lastActivityAt: Date.now(),
        })
        return
      }
      await update(ref(db, `games/${gameId}`), {
        ...withFirstMover(fresh, game.gameType, starter),
        status: 'playing',
        winner: null,
        winningLine: null,
        proposal: null,
        starter,
        lastActivityAt: Date.now(),
      })
    } catch { toast.error('PLAY AGAIN FAILED — CHECK CONNECTION') }
  }

  // A hoisted declaration: applyPlayAgain above calls it (Arrows' finished
  // match), and the React compiler rejects the forward reference to a const.
  async function applyNewMatch() {
    const starter = nextStarter(game)
    const fresh = freshGameState(game.gameType)
    // A new match still starts with a fresh word. Preserve prior indexes as a
    // room-level deck history, matching Word Race's non-repeat promise.
    if (game.gameType === 'wordrace' && game.round?.used) fresh.round = { used: game.round.used }
    // Anagrams and Word Co-op keep their room-level no-repeat history across
    // matches too (a New Match used to reset it and replay recent racks/words).
    if (game.gameType === 'anagrams' && game.round?.usedRacks) {
      fresh.round = { phase: 'ready', roundNum: 1, usedRacks: game.round.usedRacks }
    }
    if (game.gameType === 'wordcoop') {
      // Lazy, as in applyPlayAgain: the answer list is ~100 KB.
      let words
      try {
        words = await Promise.all([
          importWithRetry(() => import('../lib/dictionary')),
          importWithRetry(() => import('../lib/wordcoopLogic')),
        ])
      } catch { toast.error('NEW MATCH FAILED — CHECK CONNECTION'); return }
      const [{ getAnswerList }, { buildWordCoopRoundStart }] = words
      fresh.round = buildWordCoopRoundStart({
        answerList: getAnswerList(),
        previousRound: game.round,
        seed: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        starter,
      })
      fresh.currentTurn = starter
    }
    // Pong: a new match keeps the host's lobby picks (mode, match length).
    if (game.gameType === 'pong') Object.assign(fresh, { matchLength: game.matchLength ?? 3, pongMode: game.pongMode ?? 'classic' })
    // Arrows: a new match keeps the host's difficulty.
    if (game.gameType === 'arrows') fresh.arrowsDifficulty = game.arrowsDifficulty ?? null
    try {
      await update(ref(db, `games/${gameId}`), {
        ...withFirstMover(fresh, game.gameType, starter),
        status: 'playing',
        winner: null,
        winningLine: null,
        'scores/X': 0,
        'scores/O': 0,
        proposal: null,
        starter,
        // Game night: winner stays — the loser swaps out for the next player
        // in the room's queue (no-op when nobody is waiting).
        ...rotateWinnerStays(game, Date.now()),
        lastActivityAt: Date.now(),
      })
    } catch { toast.error('NEW MATCH FAILED — CHECK CONNECTION') }
  }

  const applySwitchGame = async (newType) => {
    sessionStorage.removeItem(`hangwoman-word-${gameId}`)
    // Per-game secrets are keyed by gameId: leaving them behind lets a stale
    // word/lie grade (or false-cheat) a later round after switching back.
    // wordduel secrets live in localStorage, one key per seat.
    sessionStorage.removeItem(`twotruths-${gameId}`)
    try {
      localStorage.removeItem(`wordduel-word-${gameId}-X`)
      localStorage.removeItem(`wordduel-word-${gameId}-O`)
    } catch { /* private mode — ignore */ }
    // Suppresses the lobby-liveliness "opponent switched" toast for a switch
    // this client itself initiated (see the liveliness effect above).
    mySwitchedTo.current = newType
    // Game night: party <-> 2P switches reseat the room (winner stays).
    const updates = nightSwitchUpdates(game, newType, buildSwitchUpdates(game, newType))
    try {
      await update(ref(db, `games/${gameId}`), game.status === 'waiting' ? lobbySwitchOverrides(updates) : updates)
      recordPlay(newType, 'multi')
    } catch { toast.error('SWITCH FAILED — CHECK CONNECTION') }
  }

  const { propose, acceptProposal, declineProposal, cancelProposal } = useProposal({
    game, gameId, mySymbol, opponentOnline, applyPlayAgain, applyNewMatch, applySwitchGame,
  })

  // --- N-player (party game) actions ---
  // START for party games with a registry `startRound`. A transaction that
  // only starts a room that isn't already playing, so two clients who both
  // believe they're the host during a handover can't double-start (the round
  // is built from the server's copy of the room). startRound gets the room
  // too, for its timer scale and presence, and the server clock for rounds
  // that start together on a shared countdown.
  const handleNStart = async () => {
    const cfg = getGameConfig(game.gameType)
    if (!cfg.startRound) return // spyfair & co. drive their own start
    try {
      await runTransaction(ref(db, `games/${gameId}`), cur => {
        if (!cur || cur.status === 'playing' || cur.gameType !== game.gameType) return
        const sr = cfg.startRound(cur.players || {}, cur, { now: getServerNow() })
        if (!sr) return
        return { ...cur, status: 'playing', winner: null, ...sr, proposal: null, lastActivityAt: Date.now() }
      })
    } catch { toast.error('START FAILED — CHECK CONNECTION') }
  }

  const applyNNewMatch = async () => {
    try {
      await update(ref(db, `games/${gameId}`), {
        ...freshGameState(game.gameType, game),
        status: 'waiting', winner: null, scores: {}, proposal: null, lastActivityAt: Date.now(),
      })
    } catch { toast.error('NEW MATCH FAILED — CHECK CONNECTION') }
  }

  // Create a fresh room of the given type (used by dead-end error screens and
  // the spectator "start your own room" CTA) — a trimmed replica of Home.jsx's
  // createGame, since Home.jsx is off-limits to import from here.
  // PARTY FULL / removed: start a party of your own instead.
  const startOwnParty = () => createNewRoom(PARTY_LOBBY.type)
  const createNewRoom = async (gameType) => {
    const playerName = localStorage.getItem('playerName')
    if (!playerName) { navigate('/'); return }
    const playerAvatar = localStorage.getItem('playerAvatar') || defaultAvatarForId(getPlayerId())
    setCreatingRoom(true)
    try {
      const newId = generateGameId()
      const myId = getPlayerId()
      const cfg = getGameConfig(gameType)
      const now = Date.now()
      const gameData = gameType === PARTY_LOBBY.type
        ? buildPartyRoom({ name: playerName, avatar: playerAvatar, playerId: myId, now })
        : cfg.nPlayer
        ? {
          gameType,
          status: 'waiting',
          scores: {},
          createdAt: now,
          lastActivityAt: now,
          players: { [myId]: { name: playerName, joinedAt: now, playerId: myId, online: true, avatar: playerAvatar } },
          ...freshGameState(gameType),
        }
        : {
          gameType,
          status: 'waiting',
          scores: { X: 0, O: 0 },
          createdAt: now,
          lastActivityAt: now,
          players: { X: { name: playerName, joinedAt: now, playerId: myId, avatar: playerAvatar } },
          ...freshGameState(gameType),
        }
      await dbSet(ref(db, `games/${newId}`), gameData)
      recordPlay(gameType, 'multi')
      if (!cfg.nPlayer) {
        sessionStorage.setItem(`game-${newId}`, JSON.stringify({ symbol: 'X', name: playerName }))
      }
      recordRoom({ id: newId, gameType })
      navigate(`/game/${newId}`)
    } catch {
      toast.error('CONNECTION ERROR. TRY AGAIN.')
      setCreatingRoom(false)
    }
  }

  // Invite screen — useRoomSession decides when (an unseated visitor still
  // on a placeholder name). The full first-run flow (name, then look) shows
  // the game, host and places left, saves both to the profile, and then
  // re-runs the join; the name is already in localStorage/profile by then,
  // so joinWithName('') just keeps it instead of writing it twice.
  if (needName) {
    return (
      <Onboarding
        invite={{ gameId, ...invite }}
        onDone={() => joinWithName('')}
      />
    )
  }

  if (loading) return <LoadingScreen />

  if (error === UPDATE_NEEDED_ERROR || (game && !isKnownGameType(game.gameType))) {
    return <UpdateNeeded />
  }

  if (error) {
    const errorCfg = errorGameType ? getGameConfig(errorGameType) : null
    const notFound = /NOT FOUND/.test(error)
    return (
      <DeadEnd
        title={notFound ? 'ROOM NOT FOUND' : 'CAN\'T OPEN THIS ROOM'}
        message={notFound ? `No room with code ${gameId}. The code may be mistyped, or the room has expired.` : error}
        primary={errorCfg ? (
          <button onClick={() => createNewRoom(errorGameType)} disabled={creatingRoom} className={deadEndPrimaryClass}>
            {creatingRoom ? 'CREATING…' : `START A NEW ${errorCfg.label} ROOM`}
          </button>
        ) : (
          <Link to="/games?intent=friend" className={deadEndPrimaryClass}>START A NEW ROOM</Link>
        )}
      />
    )
  }

  if (!game) return <LoadingScreen />

  const cfg = getGameConfig(game.gameType)
  const isCustom = !!cfg.custom
  const quietRoom = isQuietRoom(cfg, game)
  // Party voice lives above both render branches (keyed only by gameId), so a
  // game switch, BACK TO PARTY or a 2P reseat never drops the call.
  const withVoice = (node) => <VoiceProvider gameId={gameId} game={game}>{node}</VoiceProvider>
  // The party shell (faces on top, chat and reactions below) sits outside the
  // gameType-keyed tree and above both render branches, so a game switch or
  // the picker never remounts it.
  const shellOn = shellActive(game)
  const withShell = (node, { inLobby = false } = {}) => (
    <VoiceShell
      gameId={gameId}
      active={shellOn}
      game={game}
      myUid={getPlayerId()}
      hostUid={shellOn ? hostUidOf(game) : null}
      inLobby={inLobby}
      fast={isFastGame(cfg)}
      onInvite={shellOn && !!game.players && Object.values(game.players).some(p => p?.playerId === getPlayerId()) ? () => setShowInvite(true) : null}
      footer={{
        onSend: sendEmote,
        cooldown: emoteCooldown,
        onSendText: quietRoom ? undefined : sendChat,
        textCooldown: chatCooldown,
        quiet: quietRoom,
        chatLog: game.chatLog,
        myUid: getPlayerId(),
        chatLock: chatLockFor(game, getPlayerId()),
      }}
    >
      {node}
    </VoiceShell>
  )

  // Family-mismatch guard — a cross-family switch (party ⇄ 2P) reshapes the
  // players node (uid keys vs 'X'/'O'), leaving every client seatless. The
  // in-room picker filters those switches out, but stale clients or rooms
  // switched before that fix can still land here — show a clear error instead
  // of a silently dead board. (uids are long random strings, never 'X'/'O'.)
  const seatKeys = Object.keys(game.players || {})
  const familyMismatch = cfg.nPlayer
    ? !!(game.players?.X || game.players?.O)
    : seatKeys.length > 0 && !game.players.X && !game.players.O
  if (familyMismatch) {
    return (
      <div className="min-h-screen bg-retro-bg flex flex-col items-center justify-center gap-5 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <p className="font-pixel text-[10px] text-retro-p2 text-center max-w-xs leading-relaxed">
          THIS ROOM&apos;S GAME MODE CHANGED AND NO LONGER MATCHES ITS PLAYERS. START A FRESH GAME FROM HOME.
        </p>
        <Link to="/" className="font-pixel text-[10px] text-retro-p1 text-glow-p1 hover:opacity-80 transition-opacity inline-block p-3 -m-3">
          ← BACK TO HOME
        </Link>
      </div>
    )
  }

  if (cfg.nPlayer) {
    const myUid = getPlayerId()
    const nplayers = game.players || {}
    // Game night: the host override (`hostUid`, TRANSFER HOST) wins while that
    // player is here and online; otherwise the first online seat in join order.
    const isHost = hostUidOf(game) === myUid
    const amSeated = !!nplayers[myUid]
    const watching = spectatorCount(game.spectators, seatedIds(nplayers))
    const chatLock = chatLockFor(game, myUid)
    const nProps = {
      gameId, game, mySeat: myUid, players: nplayers, isHost,
      onStart: handleNStart,
      onSwitchGame: (t) => applySwitchGame(t),
      onNewMatch: applyNNewMatch,
      onInvite: amSeated ? () => setShowInvite(true) : null,
      proposal: null,
      // registry `midJoin`: a watcher's JOIN offer mid-match ({ state, join }), else null
      midJoin,
    }
    const inLobby = game.gameType === PARTY_LOBBY.type
    const pageFocusable = !inLobby && canFocusPage(cfg)
    return withVoice(
      <RoomSwitchContext.Provider value={true}>
      {withShell(
      <VideoCallShell><div className={roomFrameClass(shellOn)}>
        {showLeaveConfirm && (
          <LeaveMatchConfirm party={leaveKind === 'party'} onConfirm={confirmLeaveMatch} onCancel={cancelLeaveMatch} />
        )}
        {showRules && (
          <RulesModal gameType={game.gameType} onClose={() => setShowRules(false)} />
        )}
        <ReactionFloats floats={floats} />
        <LiveAnnouncer message={announcement} />
        <LiveAnnouncer message={chatAnnouncement} />
        <div className={cn('w-full', shellOn ? 'space-y-3' : 'space-y-4', cfg.maxWidth)} key={game.gameType}>
          <div data-typing-hide="" className={cn('game-header flex justify-between gap-2', shellOn ? 'items-center' : 'items-start')}>
            <HomeLink compact={shellOn} onClick={handleHomeLinkClick} />
            {shellOn && <RoomMeta label={cfg.label} gameId={gameId} inline />}
            <div className="game-header-actions flex items-center justify-end gap-3">
              {pageFocusable && <FocusButton onClick={focusMode.enter} />}
              <SettingsButton />
              {!inLobby && <RulesButton onClick={() => setShowRules(true)} />}
              {amSeated && game.status !== 'waiting' && !inLobby && (!game.partyRoom || isHost) && (
                <GameSwitcher variant="icon" currentType={game.gameType} onSwitch={(t) => applySwitchGame(t)} />
              )}
              {amSeated && (
                <button
                  onClick={() => setShowInvite(true)}
                  title="Invite a friend"
                  aria-label="Invite a friend"
                  className="text-retro-dim hover:text-retro-text transition-colors p-3 -m-2 rounded"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="16" y1="11" x2="22" y2="11"/>
                  </svg>
                </button>
              )}

              {cfg.badge && !shellOn && (
                <span className="game-header-meta font-pixel text-[8px] text-retro-dim border border-retro-border px-2 py-0.5 rounded">{cfg.badge}</span>
              )}
              <WatchingChip count={watching} />
            </div>
          </div>
          {!shellOn && <div data-typing-hide=""><RoomMeta label={cfg.label} gameId={gameId} /></div>}

          <PartyAccessNotice game={game} cfg={cfg} onStartOwn={startOwnParty} busy={creatingRoom} />

          <FocusFrame label={cfg.label} mode={pageFocusable ? focusMode : null}>
            <Suspense fallback={<GameAreaFallback />}>
              <cfg.Page {...nProps} />
            </Suspense>
          </FocusFrame>

          {!shellOn && game.partyRoom && !inLobby && amSeated && <VoicePanel game={game} gameId={gameId} compact />}

          {/* Game night: kicked notice, lobby timers, tonight's scoreboard, host controls */}
          <NightPanel game={game} gameId={gameId} nPlayer onBackToParty={game.partyRoom && !inLobby ? () => applySwitchGame(PARTY_LOBBY.type) : null} />

          {/* Seated players and spectators alike can react and chat once a
              round is on — and in the lobby as soon as two players are in. */}
          {!shellOn && (game.status !== 'waiting' || seatedIds(nplayers).length >= 2) && (
            <VideoCallReactionDock><Suspense fallback={null}><EmoteBar onSend={sendEmote} cooldown={emoteCooldown} onSendText={quietRoom ? undefined : sendChat} textCooldown={chatCooldown} quiet={quietRoom} chatLog={game.chatLog} myUid={myUid} chatLock={chatLock} /></Suspense></VideoCallReactionDock>
          )}
        </div>
        {showInvite && (
          <InviteFriendModal gameId={gameId} gameType={game.gameType} excludeUids={partyMembers(game, true).map(m => m.uid)} party={partyInviteInfo(game, cfg)} onClose={() => setShowInvite(false)} />
        )}
      </div></VideoCallShell>, { inLobby })}
      </RoomSwitchContext.Provider>
    )
  }

  const board = isCustom ? [] : normalizeBoard(game.board, cfg.boardSize)
  const winningLine = toArray(game.winningLine)
  const isSpectator = !mySeat
  const watching = spectatorCount(game.spectators, seatedIds(game.players))
  const opSym = mySeat === 'X' ? 'O' : 'X'
  const canMove = !isSpectator && game.status === 'playing' && game.currentTurn === mySeat
  // M-05/M-24: physics-driven arenas with their own dedicated page and a
  // score that keeps changing even while a modal covers the board.
  const isRealtimeCustom = REALTIME_CUSTOM_GAMES.has(game.gameType)
  const matchStillRunning = isRealtimeCustom && game.status === 'playing' && (showRules || showInvite)

  // Someone has the invite open on the join screen (the host's open seat says so).
  const arrivingN = mySeat === 'X' && !game.players?.O
    ? arrivingCount(game.arriving, { now: clockNow, selfUid: getPlayerId(), seatedUids: seatedIds(game.players) })
    : 0

  const scoreX = game.scores?.X || 0
  const scoreO = game.scores?.O || 0
  const matchTarget = matchTargetFor(game)
  const matchWinner = scoreX >= matchTarget ? 'X' : scoreO >= matchTarget ? 'O' : null

  // Presence: show dot for players — green for me, live status for opponent
  const getPresence = (sym) => {
    if (isSpectator) return undefined
    if (sym === mySeat) return true
    return opponentOnline
  }

  // Proposal: hide action buttons while a proposal is pending (not declined by me)
  const activeProposal = game.proposal && !game.proposal.declined ? game.proposal : null

  // M-43: GameStatus renders round-end CTAs as a sticky bottom bar for
  // standard (non-custom) games once the round/match is over — reserve
  // matching space at the bottom of the page so it never covers content.
  const reservesStickyBar = !isCustom && game.status === 'finished'

  // Party rooms (party-first, or a party that dropped into this 2P game): the
  // host decides what is next, with no proposal handshake — SWITCH and NEW
  // MATCH (winner stays) are theirs, even from the line. The two players can
  // still run the next round of the match themselves (PLAY AGAIN).
  const partyMode = !!game.partyRoom
  const amPartyHost = partyMode && hostUidOf(game) === getPlayerId()
  const canDecide = partyMode ? amPartyHost : !isSpectator
  const doSwitch = partyMode ? (t) => applySwitchGame(t) : (t) => propose('switch', t)
  const doPlayAgain = partyMode ? () => applyPlayAgain() : () => propose('playAgain')
  const doNewMatch = partyMode ? () => applyNewMatch() : () => propose('newMatch')

  const focusable = canFocus(cfg, { custom: isCustom, status: game.status })
  const focusOn = focusMode.on && focusable
  // A custom page (arena, table) goes full screen in place, via FocusFrame.
  const pageFocusable = isCustom && canFocusPage(cfg) && game.status !== 'waiting'

  // The opponent's offline / abandoned notices: in the page, or under the
  // board in focus mode.
  const opponentNotices = (
    <>
      {/* Disconnect warning (non-custom — hangwoman handles this inline) */}
      {!isCustom && !isSpectator && !opponentOnline && game.status === 'playing' && !showAbandonBanner && (
        <OfflineNotice away={opponentAway} />
      )}

      {/* Abandoned-opponent recovery (F-23) — after 120s continuously offline
          (60s for custom real-time games, where a vanished peer hard-freezes
          the round and forfeit would be the only other exit) */}
      {!isSpectator && game.status === 'playing' && game.players?.[opSym] && showAbandonBanner && (
        <div className="border-2 border-retro-p2/50 bg-retro-card rounded p-3 text-center space-y-2">
          <p className="font-pixel text-[10px] text-retro-p2 leading-relaxed">
            {opponentLeft ? 'OPPONENT LEFT THE MATCH' : 'OPPONENT\'S BEEN GONE A WHILE'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              onClick={claimAbandonedWin}
              disabled={claimingWin}
              className="px-4 py-2 bg-retro-cta text-retro-bg font-pixel text-[10px] rounded hover:shadow-neon-cta transition press disabled:opacity-50"
            >
              {claimingWin ? 'CLAIMING…' : 'CLAIM WIN'}
            </button>
            <button
              onClick={() => setShowInvite(true)}
              className="border border-retro-border text-retro-text font-pixel text-[10px] px-4 py-2 rounded hover:border-retro-p1/50 transition press"
            >
              INVITE A FRIEND
            </button>
            <button
              onClick={() => navigate('/')}
              className="border border-retro-border text-retro-dim font-pixel text-[10px] px-4 py-2 rounded hover:text-retro-text transition press"
            >
              SAVE & GO HOME
            </button>
          </div>
        </div>
      )}
    </>
  )

  // The standard board and its status line: in the page, or split between the
  // focus stage (board) and its footer (status, round-end actions).
  const boardEl = !isCustom && (
    <cfg.BoardComponent
      board={board}
      onMove={handleMove}
      disabled={!canMove || movePending || !!arrival || (!!cfg.rollFace && (!game.diceSeed || !!pendingRoll(game)))}
      winningLine={winningLine}
      currentTurn={game.currentTurn}
      lastMove={game.lastMove ?? null}
      mySymbol={mySeat}
      {...(cfg.boardProps ? cfg.boardProps(game) : {})}
      {...(cfg.rollFace ? { diceSeedPending: !game.diceSeed, rollPending: !!pendingRoll(game) } : {})}
    />
  )
  const statusEl = !isCustom && (
    <>
      <GameStatus
        status={game.status}
        winner={game.winner}
        currentTurn={game.currentTurn}
        mySymbol={mySeat}
        scores={game.scores}
        players={game.players}
        gameType={game.gameType}
        extraTurn={!!game.extraTurn}
        passNote={game.passNote ?? null}
        onPlayAgain={game.status === 'finished' && (!isSpectator || amPartyHost) && !matchWinner && !activeProposal && !movePending ? doPlayAgain : null}
        onNewMatch={matchWinner && canDecide && !activeProposal && !movePending ? doNewMatch : null}
        onSwitchGame={canDecide && !activeProposal && !movePending ? doSwitch : null}
        onGG={!isSpectator ? () => sendEmote(GG_GLYPH) : null}
        gameId={gameId}
        margin={game.status === 'finished' && !isSpectator ? resultMarginFor(game, mySeat) : null}
      />
      {/* F-48: an unacknowledged move, once it's taking a while. */}
      {movePending && (moveSlow || connected === false) && (
        <p role="status" className="text-center font-pixel text-[9px] text-retro-dim tracking-wider">
          {connected === false ? 'MOVE PENDING — WAITING FOR CONNECTION' : 'SAVING MOVE…'}
        </p>
      )}
      {game.status === 'finished' && matchWinner && !isSpectator && <div className="mx-auto w-full max-w-sm empty:hidden"><SaveCard surface="match-end" compact /></div>}
      {LEADERBOARD_ENABLED && game.status === 'finished' && (
        <Link
          to="/leaderboard"
          className="mx-auto flex min-h-11 w-fit items-center justify-center px-3 font-pixel text-[9px] tracking-widest text-retro-p1 hover:text-retro-text transition-colors"
        >
          SEE WHERE YOU RANK →
        </Link>
      )}
    </>
  )
  const showDock = (!isSpectator && !!game.players?.O) || (isSpectator && (game.status === 'playing' || game.status === 'finished'))
  const dock = <Suspense fallback={null}><EmoteBar onSend={sendEmote} cooldown={emoteCooldown} onSendText={quietRoom ? undefined : sendChat} textCooldown={chatCooldown} quiet={quietRoom} chatLog={game.chatLog} myUid={getPlayerId()} chatLock={chatLockFor(game, getPlayerId())} /></Suspense>

  const boardArea = !isCustom && (
    <Suspense fallback={<GameAreaFallback />}>
      {boardEl}
      {statusEl}
    </Suspense>
  )

  return withVoice(
    // Game night: a 2P game a party room switched into may switch back to party games.
    <RoomSwitchContext.Provider value={!!game.partyRoom}>
    {withShell(
    <VideoCallShell><div className={cn(
      roomFrameClass(shellOn),
      // M-05: on short/landscape viewports, real-time arenas need every
      // pixel of height back from the outer shell chrome.
      isRealtimeCustom && '[@media(max-height:420px)]:p-1.5 [@media(max-height:420px)]:pt-[max(0.375rem,env(safe-area-inset-top))] [@media(max-height:420px)]:pb-[max(0.375rem,env(safe-area-inset-bottom))]',
      reservesStickyBar && 'pb-24',
    )}>
      {showLeaveConfirm && (
        <LeaveMatchConfirm party={leaveKind === 'party'} onConfirm={confirmLeaveMatch} onCancel={cancelLeaveMatch} />
      )}

      {/* M-24: modals hide a still-simulating real-time match — surface the
          live score so an invisible point swing isn't a surprise. */}
      {matchStillRunning && (
        <div className="fixed top-[max(0.75rem,env(safe-area-inset-top))] inset-x-0 z-[60] flex justify-center px-4 pointer-events-none">
          <div className="flex items-center gap-2 bg-retro-danger/90 border border-retro-danger text-retro-bg font-pixel text-[9px] tracking-widest px-3 py-2 rounded shadow-neon-danger">
            <span className="w-1.5 h-1.5 rounded-full bg-retro-bg animate-pulse" aria-hidden="true" />
            MATCH STILL RUNNING · {game.gameType === 'pong' ? `${game.pongScoreX ?? 0}–${game.pongScoreO ?? 0}` : `${scoreX}–${scoreO}`}
          </div>
        </div>
      )}

      {!isSpectator && <ArrivalMoment state={arrival} mySeat={mySeat} players={game.players} currentTurn={game.currentTurn} />}

      {showWinEffect && (
        <WinEffect winner={winEffectWinner} intensity={winEffectIntensity} onDone={() => setShowWinEffect(false)} />
      )}

      {showRules && (
        <RulesModal gameType={game.gameType} onClose={() => setShowRules(false)} />
      )}

      <ReactionFloats floats={floats} />
      <LiveAnnouncer message={announcement} />
      <LiveAnnouncer message={chatAnnouncement} />

      {focusOn && (
        <FocusStage
          label={cfg.label}
          onExit={focusMode.exit}
          hud={(
            <div className="flex items-center gap-1.5">
              {['X', 'O'].map(sym => (
                <FocusSeat
                  key={sym}
                  symbol={sym}
                  name={game.players?.[sym]?.name}
                  score={sym === 'X' ? scoreX : scoreO}
                  active={game.status === 'playing' && game.currentTurn === sym}
                  isMe={mySeat === sym}
                />
              ))}
              {showDock && (
                <button
                  type="button"
                  onClick={() => setFocusChat(v => !v)}
                  aria-pressed={focusChat}
                  aria-label={focusChat ? 'Hide chat and reactions' : 'Show chat and reactions'}
                  className={cn('shrink-0 min-h-11 min-w-11 inline-flex items-center justify-center rounded transition-colors press', focusChat ? 'text-retro-cta' : 'text-retro-dim hover:text-retro-text')}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </svg>
                </button>
              )}
            </div>
          )}
          footer={(
            <>
              {opponentNotices}
              <Suspense fallback={null}>{statusEl}</Suspense>
              {showDock && focusChat && dock}
            </>
          )}
        >
          <Suspense fallback={<GameAreaFallback />}>{boardEl}</Suspense>
        </FocusStage>
      )}

      <div className={cn(
        'w-full',
        // M-46: Chain Reaction's 8-row board is the tallest non-realtime
        // board — tighten the vertical rhythm so board+status still fit a
        // 667px viewport (iPhone SE) without pushing status off-screen.
        cfg.compactLayout ? 'space-y-2' : shellOn ? 'space-y-3' : 'space-y-4',
        cfg.maxWidth,
        isRealtimeCustom && '[@media(max-height:420px)]:space-y-1.5',
      )} key={game.gameType}>
        {/* Header */}
        <div className={cn('game-header flex justify-between gap-2', shellOn ? 'items-center' : 'items-start')}>
          <HomeLink compact={shellOn} onClick={handleHomeLinkClick} />
          {shellOn && <RoomMeta label={cfg.label} gameId={gameId} inline />}
          <div className={cn('game-header-actions flex items-center justify-end gap-3', isRealtimeCustom && '[@media(max-height:420px)]:gap-1.5')}>
            {(focusable || pageFocusable) && <FocusButton onClick={focusMode.enter} />}
            {/* Music lives in SETTINGS; the room header keeps only room actions. */}
            <SettingsButton />
            <RulesButton onClick={() => setShowRules(true)} />
            {/* M-24: GameSwitcher opens its own full-screen sheet whose open
                state never surfaces to this component, so a live-score
                banner can't cover it — gate the trigger itself instead so a
                real-time match's physics/score can never keep changing
                invisibly behind an opened switcher. */}
            {canDecide && !activeProposal && !(isRealtimeCustom && game.status === 'playing') && (
              <GameSwitcher
                variant="icon"
                currentType={game.gameType}
                onSwitch={(t) => (game.status === 'waiting' ? applySwitchGame(t) : doSwitch(t))}
              />
            )}
            {/* The waiting room has its own FRIENDS invite right under SHARE. */}
            {!isSpectator && game.status !== 'waiting' && (
              <button
                onClick={() => setShowInvite(true)}
                title="Invite a friend"
                aria-label="Invite a friend"
                className="text-retro-dim hover:text-retro-text transition-colors p-3 -m-2 rounded"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="16" y1="11" x2="22" y2="11"/>
                </svg>
              </button>
            )}

            {cfg.badge && !shellOn && (
              <span className="game-header-meta font-pixel text-[8px] text-retro-dim border border-retro-border px-2 py-0.5 rounded">{cfg.badge}</span>
            )}
            <WatchingChip count={watching} />
          </div>
        </div>
        {/* The game name and room code get their own quiet line at every
            width — you always know what you're playing and which room you're
            in, and the code is never printed twice in the header. In the
            fitted party room they share the header row instead. */}
        {!shellOn && <RoomMeta label={cfg.label} gameId={gameId} />}

        {partyMode && isSpectator && <PartyAccessNotice game={game} cfg={cfg} onStartOwn={startOwnParty} busy={creatingRoom} />}

        {/* Players — hidden on short/landscape real-time viewports (M-05):
            every real-time arena page already renders its own compact
            name/score readout above the court. Also hidden for custom games
            that render their own name/score UI (M-26, e.g. MathGame's
            ScoreBar) so the two readouts don't duplicate. */}
        {/* The party shell's faces carry seat, score and turn, so a party
            room does not draw the players a second time. */}
        {!cfg.hidePlayerCards && !focusOn && !shellOn && (
          <div className={cn('grid grid-cols-2 gap-2', isRealtimeCustom && '[@media(max-height:420px)]:hidden')}>
            <PlayerCard
              name={game.players?.X?.name}
              symbol="X"
              avatar={game.players?.X?.avatar}
              isActive={game.status === 'playing' && game.currentTurn === 'X'}
              isMe={mySeat === 'X'}
              score={scoreX}
              online={getPresence('X')}
              away={!isSpectator && mySeat !== 'X' && opponentAway}
            />
            <PlayerCard
              name={game.players?.O?.name}
              symbol="O"
              avatar={game.players?.O?.avatar}
              popIn={!!arrival}
              arriving={arrivingN > 0}
              isActive={game.status === 'playing' && game.currentTurn === 'O'}
              isMe={mySeat === 'O'}
              score={scoreO}
              online={getPresence('O')}
              away={!isSpectator && mySeat !== 'O' && opponentAway}
            />
          </div>
        )}

        {!focusOn && opponentNotices}

        {/* Proposal banner — shown for both standard and custom branches.
            M-45: rendered as a fixed overlay (mirroring WinEffect's pattern
            in this file) instead of an in-flow block, so a proposal landing
            mid-turn never reflows/shifts the board under a mid-tap finger. */}
        {activeProposal && game.status !== 'waiting' && (
          // Docked at the bottom (above the round-end action bar when it's
          // showing) so it never covers the scoreboard/header at the top.
          <div className={cn(
            'fixed inset-x-0 z-50 flex justify-center px-4 pointer-events-none',
            shellOn
              ? (reservesStickyBar ? 'bottom-[calc(var(--shell-bottom,0px)_+_4.5rem)]' : 'bottom-[calc(var(--shell-bottom,0px)_+_0.75rem)]')
              : (reservesStickyBar ? 'bottom-[calc(4.5rem+env(safe-area-inset-bottom))]' : 'bottom-[max(0.75rem,env(safe-area-inset-bottom))]'),
          )}>
            <div className={cn('w-full pointer-events-auto', cfg.maxWidth)}>
              <ProposalBanner
                proposal={activeProposal}
                mySymbol={mySeat}
                players={game.players}
                opponentOnline={opponentOnline}
                onAccept={acceptProposal}
                onDecline={declineProposal}
                onCancel={cancelProposal}
              />
            </div>
          </div>
        )}

        {/* A 2P seat freed up in the lobby — offer it to a spectator. */}
        {seatOffer && <SeatOffer onTakeSeat={takeSeat} />}

        {/* Game area */}
        {game.status === 'waiting' ? (
          <WaitingRoom gameId={gameId} gameType={game.gameType} game={game} mySymbol={mySeat} onSwitch={applySwitchGame} opponentOnline={opponentOnline} />
        ) : isCustom ? (
          <FocusFrame label={cfg.label} mode={pageFocusable ? focusMode : null}>
          <Suspense fallback={<GameAreaFallback />}>
            <cfg.Page
              gameId={gameId}
              game={game}
              mySymbol={mySeat}
              opponentOnline={opponentOnline}
              onSwitchGame={activeProposal || (partyMode && !amPartyHost) ? null : doSwitch}
              onPlayAgain={activeProposal || (partyMode && isSpectator && !amPartyHost) ? null : doPlayAgain}
              onNewMatch={activeProposal || (partyMode && !amPartyHost) ? null : doNewMatch}
              proposal={activeProposal}
            />
          </Suspense>
          </FocusFrame>
        ) : (
          !focusOn && boardArea
        )}

        {!shellOn && partyMode && (!isSpectator || !!game.queue?.[getPlayerId()]) && <VoicePanel game={game} gameId={gameId} compact />}

        {/* Game night: winner-stays line, kicked notice, tonight's scoreboard between games, host controls */}
        <NightPanel game={game} gameId={gameId} nPlayer={false} pinBack={game.status !== 'waiting'} liftBack={game.status === 'finished' && !isSpectator} onBackToParty={partyMode ? () => applySwitchGame(PARTY_LOBBY.type) : null} />

        {!isCustom && isSpectator && (game.status === 'playing' || game.status === 'finished') && (
          <div className="flex flex-col items-center gap-2">
            {/* Spectators can react and chat (the rules allow it), so say so
                instead of a faint SPECTATING that left the dock unexplained. */}
            <p className="text-center font-pixel text-[10px] text-retro-dim tracking-wider">SPECTATING</p>
            <p className="text-center font-mono text-xs text-retro-dim">Reactions and chat below reach both players.</p>
            <button
              onClick={() => createNewRoom(game.gameType)}
              disabled={creatingRoom}
              className="px-4 py-2 border-2 border-retro-border text-retro-text font-pixel text-[9px] rounded hover:border-retro-p1/50 hover:text-retro-p1 transition press disabled:opacity-50"
            >
              {creatingRoom ? 'CREATING…' : `START YOUR OWN ${cfg.label} ROOM`}
            </button>
          </div>
        )}

        {/* Emote / reaction bar — hidden while waiting for an opponent (M-XX:
            nobody to react to yet). Shown to a seated player once an
            opponent has joined, or to a spectator watching a live game. */}
        {showDock && !focusOn && !shellOn && <VideoCallReactionDock>{dock}</VideoCallReactionDock>}
      </div>
      {showInvite && (
        <InviteFriendModal gameId={gameId} gameType={game.gameType} excludeUids={partyMode ? partyMembers(game, false).map(m => m.uid) : seatedIds(game.players)} party={partyInviteInfo(game, cfg)} onClose={() => setShowInvite(false)} />
      )}
    </div></VideoCallShell>)}
    </RoomSwitchContext.Provider>
  )
}
