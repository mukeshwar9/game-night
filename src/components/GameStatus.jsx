import { useContext, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import GameSwitcher from './GameSwitcher'
import { getGameConfig } from '@/lib/games'
import { shareResult } from '@/lib/shareCard'
import { shareCurrentUrl } from '@/lib/platform'
import useBusy from '@/hooks/useBusy'
import { getHeadToHead } from '@/lib/profile'
import { overallLine, resultMood, scoreLine } from '@/lib/resultMoodLogic'
import { ResultRoomContext } from '@/lib/resultRoomContext'
import { coPlayerUid } from '@/lib/addFriendLogic'
import AddFriendButton from './AddFriendButton'
import ResultCard, { ResultAction } from './ResultCard'
import { toast } from 'sonner'

const MATCH_WINS = 3
// M-67: hold round-end CTAs briefly so an eager tap can't cut the WinEffect
// confetti short before the celebration has had a moment to register.
const CTA_LOCK_MS = 450

function PrimaryButton({ onClick, children, busy, busyLabel, locked }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy || locked}
      className={cn(
        'w-full min-h-12 px-4 bg-retro-cta text-retro-bg font-pixel text-xs',
        'rounded transition press disabled:opacity-50',
        !locked && 'hover:shadow-neon-cta',
      )}
    >
      {busy ? busyLabel : children}
    </button>
  )
}

export default function GameStatus({ status, winner, currentTurn, mySymbol, scores, players, gameType, extraTurn, passNote, onPlayAgain, onNewMatch, onSwitchGame, onGG = null, gameId = null, margin = null, matchTarget = MATCH_WINS, matchOver = false, matchWinnerOverride = null }) {
  const scoreX = scores?.X || 0
  const scoreO = scores?.O || 0
  const targetWinner = scoreX >= matchTarget ? 'X' : scoreO >= matchTarget ? 'O' : null
  // Lets custom games (arrows) declare a match over on rounds played, not just
  // on the target score — e.g. 1–0 after 3 rounds, or a 3-round draw.
  const matchWinner = targetWinner ?? (matchOver ? matchWinnerOverride : null)
  const opponentUid = mySymbol && players?.[mySymbol === 'X' ? 'O' : 'X']?.playerId || null
  const headToHead = getHeadToHead(opponentUid)

  // "+ ADD AS FRIEND" for the other seat of a room, on a decided round or match.
  const renderAddFriend = () => {
    const other = gameId ? coPlayerUid(players, mySymbol) : null
    return other ? <AddFriendButton otherUid={other} gameId={gameId} className="mx-auto block" /> : null
  }

  const [startBusy, runStart] = useBusy()
  const [shareBusy, runShare] = useBusy()

  // M-67: briefly lock the primary CTAs whenever a round/match freshly ends.
  // Locking is set synchronously during render (React's documented pattern
  // for "adjusting state from props") keyed on the score so it re-arms on
  // every fresh finish; only the un-lock after CTA_LOCK_MS runs in an effect.
  const finishSignature = (status === 'finished' || matchWinner) ? `${status}-${matchWinner}-${scoreX}-${scoreO}` : null
  const [ctaLocked, setCtaLocked] = useState(false)
  const lastFinishRef = useRef(null)
  if (finishSignature !== lastFinishRef.current) {
    lastFinishRef.current = finishSignature
    if (finishSignature && !ctaLocked) setCtaLocked(true)
    if (!finishSignature && ctaLocked) setCtaLocked(false)
  }
  useEffect(() => {
    if (!ctaLocked) return
    const t = setTimeout(() => setCtaLocked(false), CTA_LOCK_MS)
    return () => clearTimeout(t)
  }, [ctaLocked])

  const [ggBusy, runGG] = useBusy()
  const [ggSentFor, setGgSentFor] = useState(null)
  const ggSent = !!finishSignature && ggSentFor === finishSignature
  const sendGG = () => runGG(async () => {
    const ok = await onGG()
    if (ok !== false) setGgSentFor(finishSignature)
  }, () => toast.error("COULDN'T SEND — CHECK CONNECTION"))
  const startAgain = (fn) => runStart(fn, () => toast.error("COULDN'T START — CHECK CONNECTION"))

  const shareScore = (headline, accentVar) => shareResult({
    gameLabel: getGameConfig(gameType)?.label || 'GAME NIGHT',
    headline,
    // A vs-CPU round has no match score to show (BotBoardDemo passes no `scores`).
    sub: scores ? `${scoreX} – ${scoreO}` : undefined,
    accentVar,
    url: shareCurrentUrl(),
  })

  const share = (headline, accentVar) => runShare(async () => {
    const ok = await shareScore(headline, accentVar)
    if (!ok) toast.error("COULDN'T BUILD SHARE CARD — TRY AGAIN")
  })

  // A party room adds the host's way back to the party, or whose pick is next.
  const room = useContext(ResultRoomContext)
  const [partyBusy, runParty] = useBusy()
  const backToParty = () => runParty(() => room.onBackToParty(), () => toast.error("COULDN'T GO BACK TO THE PARTY — TRY AGAIN"))

  // One quiet row under the primary button. In a party the full game list is
  // the party screen itself, so BACK TO PARTY takes SWITCH GAME's place.
  const renderActions = (headline, accentVar) => (
    <>
      {onGG && mySymbol && (
        <ResultAction
          onClick={sendGG}
          disabled={ggBusy || ggSent || ctaLocked}
          aria-label={ggSent ? 'Good game sent' : 'Send good game'}
          className={ggSent ? 'text-retro-win border-retro-win/50' : undefined}
        >
          {ggSent ? 'GG SENT' : ggBusy ? 'SENDING…' : '🤝 GG'}
        </ResultAction>
      )}
      <ResultAction onClick={() => share(headline, accentVar)} disabled={shareBusy || ctaLocked}>
        {shareBusy ? 'BUILDING…' : 'SHARE'}
      </ResultAction>
      {room?.onBackToParty ? (
        <ResultAction onClick={backToParty} disabled={partyBusy} data-testid="back-to-party">
          {partyBusy ? 'GOING BACK…' : 'BACK TO PARTY'}
        </ResultAction>
      ) : onSwitchGame && (
        <GameSwitcher currentType={gameType} onSwitch={onSwitchGame} variant="action" />
      )}
    </>
  )
  const renderExtra = () => (
    <>
      {renderAddFriend()}
      {room?.note && !room.onBackToParty && (
        <p className="font-pixel text-[9px] text-retro-dim tracking-wider" data-testid="host-picks-next">{room.note}</p>
      )}
    </>
  )
  const names = { X: players?.X?.name, O: players?.O?.name }
  const finishId = gameId && finishSignature ? `${gameId}-${gameType}-${finishSignature}` : null
  const seatAccent = (seat) => (seat === 'X' ? '--c-p1' : seat === 'O' ? '--c-p2' : '--c-cta')

  if (matchWinner) {
    const isMatchDraw = matchWinner === 'draw'
    const iWon = !isMatchDraw && matchWinner === mySymbol
    const headline = isMatchDraw ? 'DRAW!' : iWon ? 'YOU WIN!' : `${players?.[matchWinner]?.name || matchWinner} WINS`
    return (
      <ResultCard
        key={`match-${scoreX}-${scoreO}`}
        finishId={finishId}
        tone={iWon ? 'win' : 'calm'}
        title={headline}
        subtitle="MATCH OVER"
        score={scoreLine({ mySymbol, scores, matchOver: true, names })}
        note={overallLine(headToHead)}
        extra={renderExtra()}
        primary={onNewMatch && (
          <PrimaryButton onClick={() => startAgain(onNewMatch)} busy={startBusy} busyLabel="STARTING…" locked={ctaLocked}>
            NEW MATCH
          </PrimaryButton>
        )}
        actions={renderActions(headline, seatAccent(matchWinner))}
      />
    )
  }

  if (status === 'finished') {
    const isDraw = winner === 'draw'
    const iWon = winner === mySymbol
    const winnerLabel = (players?.[winner]?.name || winner || '').toUpperCase()
    const mood = resultMood({ winner, mySymbol, margin, headToHead })
    // Order & Chaos: both players place both letters, so "X WINS" reads as "the
    // X letters won"; name the role instead of the seat. Everyone else sees the
    // winner's name. A loser whose game can say how close it was gets that as
    // the title (resultMoodLogic.js), with the winner on the line below.
    const winnerRole = gameType === 'orderchaos' ? (winner === 'X' ? 'ORDER' : 'CHAOS') : winnerLabel
    return (
      <ResultCard
        key={`round-${scoreX}-${scoreO}`}
        finishId={finishId}
        tone={iWon ? 'win' : 'calm'}
        title={isDraw ? 'DRAW!' : iWon ? 'YOU WIN!' : mood.headline ?? `${winnerRole} WINS!`}
        subtitle={mood.headline ? `${winnerRole} WINS THIS ROUND` : null}
        score={scoreLine({ mySymbol, scores, names })}
        note={mood.positive}
        extra={renderExtra()}
        primary={onPlayAgain && (
          <PrimaryButton onClick={() => startAgain(onPlayAgain)} busy={startBusy} busyLabel="STARTING…" locked={ctaLocked}>
            PLAY AGAIN
          </PrimaryButton>
        )}
        actions={renderActions(
          isDraw ? 'DRAW!' : iWon ? 'YOU WIN!' : `${players?.[winner]?.name || winner} WINS`,
          seatAccent(winner),
        )}
      />
    )
  }

  if (status === 'playing') {
    // M-48: an extra turn (D&B box / SOS completed) gets a distinct pulse —
    // animate-bounce (Tailwind built-in) reads differently from the steady
    // arcade-blink used for a normal turn, so it can't be misread as a bug.
    if (extraTurn && (mySymbol == null || currentTurn === mySymbol)) {
      return (
        <p className="text-center font-pixel text-[10px] tracking-wider">
          <span className="inline-block text-retro-cta text-glow-cta animate-bounce">GO AGAIN!</span>
        </p>
      )
    }
    // Reversi: a player with no legal move is skipped by the rules. Without
    // this line the pass is silent and both players think a move got lost.
    if (passNote) {
      return (
        <p className="text-center font-pixel text-[10px] tracking-wider">
          <span className="inline-block text-retro-cta text-glow-cta animate-bounce">
            {passNote === mySymbol ? 'NO LEGAL MOVE — YOU PASS' : 'OPPONENT PASSED — GO AGAIN'}
          </span>
        </p>
      )
    }
    // Steady, high-contrast turn pill — never a hard on/off blink (half the
    // time at 15% opacity was unreadable and fails WCAG 2.2.2).
    const turnName = (players?.[currentTurn]?.name || currentTurn || '').toUpperCase()
    const mine = mySymbol != null && currentTurn === mySymbol
    return (
      <p className="text-center">
        <span data-lens className={cn(
          'glass glass-tx turn-pill inline-flex items-center gap-2 rounded-full border-2 px-4 py-2 font-pixel text-[10px] tracking-wider',
          mine ? 'border-retro-cta bg-retro-tint-cta text-retro-cta' : 'border-retro-border bg-retro-card text-retro-text',
        )}>
          <span aria-hidden="true" className={cn('turn-pill-dot h-2 w-2 rounded-full', currentTurn === 'X' ? 'bg-retro-p1' : 'bg-retro-p2')} />
          {mine ? 'YOUR TURN' : mySymbol == null ? `${turnName}'S TURN` : `${turnName ? turnName + "'S" : "OPPONENT'S"} TURN`}
        </span>
      </p>
    )
  }

  return null
}
