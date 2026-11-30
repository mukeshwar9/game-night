import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import GameSwitcher from './GameSwitcher'
import { getGameConfig } from '@/lib/games'
import { shareResult } from '@/lib/shareCard'
import { shareCurrentUrl } from '@/lib/platform'
import { suggestGames } from '@/lib/gameSuggestions'
import useBusy from '@/hooks/useBusy'
import { getHeadToHead } from '@/lib/profile'
import { resultMood, seriesFor } from '@/lib/resultMoodLogic'
import { coPlayerUid } from '@/lib/addFriendLogic'
import AddFriendButton from './AddFriendButton'
import { toast } from 'sonner'

const MATCH_WINS = 3
// M-67: hold round-end CTAs briefly so an eager tap can't cut the WinEffect
// confetti short before the celebration has had a moment to register.
const CTA_LOCK_MS = 450

function RetroButton({ onClick, children, busy, busyLabel, locked }) {
  return (
    <button
      onClick={onClick}
      disabled={busy || locked}
      className={cn(
        'min-h-11 px-6 py-3 bg-retro-cta text-retro-bg font-pixel text-xs',
        'rounded transition press disabled:opacity-50',
        !locked && 'hover:shadow-neon-cta',
      )}
    >
      {busy ? busyLabel : children}
    </button>
  )
}

function ShareButton({ onClick, busy, busyLabel = 'BUILDING…', locked }) {
  return (
    <button
      onClick={onClick}
      disabled={busy || locked}
      className={cn(
        'min-h-11 px-6 py-2.5 min-w-[6.5rem] border-2 border-retro-border text-retro-text font-pixel text-xs',
        'rounded transition press disabled:opacity-50',
        !locked && 'hover:border-retro-p1/50 hover:text-retro-p1',
      )}
    >
      {busy ? busyLabel : 'SHARE'}
    </button>
  )
}

// M-43: primary round-end actions (PLAY AGAIN/NEW MATCH + SHARE) render as a
// sticky bottom bar independent of board height, so they're always reachable
// without scrolling. Game.jsx adds matching bottom padding to the page.
function StickyActionBar({ children }) {
  // The bar is fixed, so it covers the bottom of the page. The in-flow spacer
  // reserves its height (solo and pass & play pages have no matching page
  // padding), and scrolling it into view keeps the result line above the bar.
  const spacerRef = useRef(null)
  useEffect(() => {
    spacerRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [])
  return (
    <>
      <div ref={spacerRef} aria-hidden="true" className="h-[calc(4.5rem+env(safe-area-inset-bottom))]" />
      <div
        className="glass glass-tx fixed bottom-[var(--shell-bottom,0px)] inset-x-0 z-40 flex justify-center gap-2 flex-wrap
          bg-retro-bg/95 border-t border-retro-border backdrop-blur-sm
          px-4 pt-3 pb-[max(0.75rem,calc(env(safe-area-inset-bottom)_-_var(--shell-bottom,0px)))]"
      >
        {children}
      </div>
    </>
  )
}

// One-tap sportsmanship on the result screen: sends a reaction through the
// room's emote channel (it floats on the other player's screen).
function GGButton({ onClick, busy, sent, locked }) {
  return (
    <button
      onClick={onClick}
      disabled={busy || sent || locked}
      aria-label={sent ? 'Good game sent' : 'Send good game'}
      className={cn(
        'min-h-11 px-4 py-2.5 border-2 border-retro-border text-retro-text font-pixel text-xs',
        'rounded transition press disabled:opacity-50',
        !sent && !locked && 'hover:border-retro-win/60 hover:text-retro-win',
        sent && 'text-retro-win border-retro-win/50',
      )}
    >
      {sent ? 'GG SENT' : busy ? 'SENDING…' : '🤝 GG'}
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

  // The series score is shown to both players on every result: the head-to-
  // head record once a match is decided, the room's round wins until then.
  const renderSeries = (isMatchOver) => {
    const line = seriesFor({ mySymbol, scores, headToHead, matchOver: isMatchOver })
    if (!line) return null
    return (
      <p data-testid="series-line" className="font-pixel text-[9px] text-retro-dim tracking-widest">
        {line}
      </p>
    )
  }

  // "+ ADD AS FRIEND" for the other seat of a room, on a decided round or match.
  const renderAddFriend = () => {
    const other = gameId ? coPlayerUid(players, mySymbol) : null
    return other ? <AddFriendButton otherUid={other} gameId={gameId} /> : null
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
  const renderGG = () => (onGG && mySymbol
    ? <GGButton onClick={sendGG} busy={ggBusy} sent={ggSent} locked={ctaLocked} />
    : null)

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

  // One "play something else" row: the suggested games as chips, then SWITCH
  // GAME (the full picker) as the last chip — they used to be two competing
  // blocks. Both go through onSwitchGame, same as before.
  const renderPlayElse = () => {
    if (!onSwitchGame) return null
    const suggestions = suggestGames(gameType)
    return (
      // One row: three suggestions, then the full switcher — no caption;
      // the chips say what they do.
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-center gap-2 [&>div]:mt-0 [&>div>button]:min-h-11">
          {suggestions.map(g => {
            const Icon = g.Icon
            return (
              <button
                key={g.type}
                onClick={() => onSwitchGame(g.type)}
                className="min-h-11 flex items-center gap-1.5 px-3 py-2 border border-retro-border rounded
                  text-retro-dim hover:border-retro-cta/50 hover:text-retro-text transition press"
              >
                <div className="w-4 h-4 flex items-center justify-center shrink-0">
                  {Icon && <Icon />}
                </div>
                <span className="font-pixel text-[9px] whitespace-nowrap">{g.variantOf ? (g.variantLabel || g.label) : g.label}</span>
              </button>
            )
          })}
          <GameSwitcher currentType={gameType} onSwitch={onSwitchGame} />
        </div>
      </div>
    )
  }

  if (matchWinner) {
    const isMatchDraw = matchWinner === 'draw'
    const iWon = !isMatchDraw && matchWinner === mySymbol
    const winnerName = isMatchDraw ? null : (players?.[matchWinner]?.name || matchWinner)
    return (
      <div className="text-center space-y-4">
        <div className="space-y-2">
          <p className="font-pixel text-[10px] text-retro-dim tracking-widest">MATCH OVER</p>
          {/* M-67: entrance animation on the outcome text — keyed by score so
               it replays on every fresh finish (prefers-reduced-motion neuters
               it globally via the animation-duration override in index.css). */}
          <p
            key={`out-${scoreX}-${scoreO}`}
            className={cn(
              'modal-pop font-pixel text-base',
              isMatchDraw ? 'text-retro-text' : iWon ? 'text-retro-cta text-glow-cta' : 'text-retro-dim',
            )}
          >
            {isMatchDraw ? 'DRAW!' : iWon ? 'YOU WIN!' : `${winnerName} WINS`}
          </p>
          <p className="font-mono text-sm text-retro-dim">{scoreX} – {scoreO}</p>
          {renderSeries(true)}
          {renderAddFriend()}
        </div>
        {renderPlayElse()}
        <StickyActionBar>
          {onNewMatch && (
            <RetroButton
              onClick={() => startAgain(onNewMatch)}
              busy={startBusy}
              busyLabel="STARTING…"
              locked={ctaLocked}
            >
              NEW MATCH
            </RetroButton>
          )}
          {renderGG()}
          <ShareButton
            onClick={() => share(isMatchDraw ? 'DRAW!' : iWon ? 'YOU WIN!' : `${winnerName} WINS`, matchWinner === 'X' ? '--c-p1' : matchWinner === 'O' ? '--c-p2' : '--c-cta')}
            busy={shareBusy}
            locked={ctaLocked}
          />
        </StickyActionBar>
      </div>
    )
  }

  if (status === 'finished') {
    const isDraw = winner === 'draw'
    const iWon = winner === mySymbol
    const winnerLabel = (players?.[winner]?.name || winner || '').toUpperCase()
    const mood = resultMood({ winner, mySymbol, margin, headToHead })
    return (
      <div className="text-center space-y-4">
        <p
          key={`out-${scoreX}-${scoreO}`}
          className={cn(
            'modal-pop font-pixel text-base',
            isDraw
              ? 'text-retro-text'
              : iWon
                ? 'text-retro-cta text-glow-cta'
                : mood.headline ? 'text-retro-text'
                  : winner === 'X' ? 'text-retro-p1' : 'text-retro-p2',
          )}
        >
          {/* Order & Chaos: both players place both letters, so "X WINS" reads
              as "the X letters won" — name the role instead of the seat.
              Everyone else sees the winner's name, never a bare "GAME OVER".
              A loser whose game can say how close it was gets that instead
              (resultMoodLogic.js); no known margin keeps this copy. */}
          {isDraw ? 'DRAW!' : iWon ? 'YOU WIN!'
            : mood.headline ? mood.headline
              : gameType === 'orderchaos' ? (winner === 'X' ? 'ORDER WINS!' : 'CHAOS WINS!')
                : `${winnerLabel} WINS!`}
        </p>
        {!isDraw && !iWon && mySymbol && (
          <p className="font-pixel text-[9px] text-retro-dim tracking-widest -mt-2">
            {mood.headline
              ? `${gameType === 'orderchaos' ? (winner === 'X' ? 'ORDER' : 'CHAOS') : winnerLabel} WINS THIS ROUND${scores ? ` · ${scoreX}–${scoreO}` : ''}`
              : `YOU LOSE THIS ROUND${scores ? ` · ${scoreX}–${scoreO}` : ''}`}
          </p>
        )}
        {mood.positive && (
          <p data-testid="result-positive" className="font-mono text-xs text-retro-dim">{mood.positive}</p>
        )}
        {renderSeries(false)}
        {renderAddFriend()}
        {renderPlayElse()}
        <StickyActionBar>
          {onPlayAgain && (
            <RetroButton
              onClick={() => startAgain(onPlayAgain)}
              busy={startBusy}
              busyLabel="STARTING…"
              locked={ctaLocked}
            >
              PLAY AGAIN
            </RetroButton>
          )}
          {renderGG()}
          <ShareButton
            onClick={() => share(
              isDraw ? 'DRAW!' : iWon ? 'YOU WIN!' : `${players?.[winner]?.name || winner} WINS`,
              winner === 'X' ? '--c-p1' : winner === 'O' ? '--c-p2' : '--c-cta',
            )}
            busy={shareBusy}
            locked={ctaLocked}
          />
        </StickyActionBar>
      </div>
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
