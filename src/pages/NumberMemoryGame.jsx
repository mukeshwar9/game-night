import { useEffect, useRef, useState } from 'react'
import { ref, update, runTransaction, onValue } from 'firebase/database'
import { db } from '../lib/firebase'
import GameStatus from '../components/GameStatus'
import SpectatorCard from '../components/SpectatorCard'
import OfflineNotice from '../components/loading/OfflineNotice'
import { sounds } from '../lib/sounds'
import { toast } from 'sonner'
import useBusy from '../hooks/useBusy'
import { LEVEL_COUNTDOWN_MS } from '../lib/levelRaceLogic'
import { cn } from '../lib/utils'
import {
  resolveNumberMemoryRound, buildNextNumberRound, normalizeNumberRound, showMsForLevel,
} from '../lib/numberMemoryLogic'
import { BigNumber, MarkedAnswer } from '../components/NumberMemoryParts'

// Opponent-idle claim: presence only catches real disconnects, so an opponent
// who is online but walked away would leave me waiting forever. After I submit
// my answer, if their state hasn't changed for this long I may claim the round.
const CLAIM_IDLE_MS = 45000
const CLAIM_HINT_MS = 30000  // show the countdown hint this far in

export default function NumberMemoryGame({
  gameId, game, mySymbol, opponentOnline,
  onSwitchGame, onPlayAgain, onNewMatch, proposal,
}) {
  const round = normalizeNumberRound(game.numRound)
  const myKey = mySymbol === 'X' ? 'X' : 'O'
  const opKey = myKey === 'X' ? 'O' : 'X'
  const myAnswer = round[`answer${myKey}`]
  const opAnswer = round[`answer${opKey}`]

  const [guessInput, setGuessInput] = useState('')
  const [inputError, setInputError] = useState('')
  const [countdown, setCountdown] = useState(null)
  const [leadIn, setLeadIn] = useState(0) // seconds of the shared 3-2-1 still to go
  const [localSubmitted, setLocalSubmitted] = useState(false)
  const [submitting, runSubmit] = useBusy()
  const [clockOffset, setClockOffset] = useState(0)
  const timerRef = useRef(null)
  const prevLevel = useRef(round.level)
  const prevAnswerX = useRef(round.answerX)
  const prevAnswerO = useRef(round.answerO)
  const [claimBusy, runClaim] = useBusy()
  const [readyBusy, runReady] = useBusy()
  const iAmReady = !!round[`ready${myKey}`]
  const opReady = !!round[`ready${opKey}`]
  // GOT IT: end my reveal early. Writes only my own flag; the round moves on once
  // both players are ready (the effect below) or the shared showUntil passes.
  const markReady = () => runReady(async () => {
    await update(ref(db, `games/${gameId}/numRound`), { [`ready${myKey}`]: true })
  }, () => toast.error("COULDN'T SEND — CHECK CONNECTION"))
  const inputRef = useRef(null)

  const hasSubmitted = localSubmitted || myAnswer != null

  // Corrected clock — the memorize window is anchored to a shared `showUntil`
  // server-ish timestamp (see below) so both players get equal time regardless
  // of when their own client happened to render the phase change.
  useEffect(() => {
    const offRef = ref(db, '.info/serverTimeOffset')
    const unsub = onValue(offRef, snap => setClockOffset(snap.val() ?? 0))
    return () => unsub()
  }, [])
  const serverNow = () => Date.now() + clockOffset

  // Every new number opens with a reveal, a tie's replay of the same level
  // included, so the answer box resets on the reveal rather than on the level.
  const [prevPhase, setPrevPhase] = useState(round.phase)
  if (prevPhase !== round.phase) {
    setPrevPhase(round.phase)
    if (round.phase === 'showing') {
      setLocalSubmitted(false)
      setGuessInput('')
      setInputError('')
    }
  }

  // Arm the shared reveal deadline once, via CAS — whichever client gets here
  // first wins, so both players see the same absolute end time.
  useEffect(() => {
    if (round.phase !== 'showing' || round.showUntil != null) return
    const showMs = showMsForLevel(round.level)
    // A shared 3-2-1 first, so both players are looking when the number appears.
    runTransaction(ref(db, `games/${gameId}/numRound/showUntil`), cur => cur ?? (serverNow() + LEVEL_COUNTDOWN_MS + showMs)).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps -- serverNow reads clockOffset via closure; re-running on every offset tick would fight the CAS unnecessarily
  }, [round.phase, round.level, round.showUntil, gameId])

  // Both players tapped GOT IT: skip the rest of the reveal.
  useEffect(() => {
    if (round.phase !== 'showing' || !round.readyX || !round.readyO) return
    update(ref(db, `games/${gameId}/numRound`), { phase: 'recall' }).catch(() => {})
  }, [round.phase, round.readyX, round.readyO, gameId])

  // Both clients drive showing→recall transition off the shared `showUntil`
  // deadline (idempotent — same value written twice).
  useEffect(() => {
    if (round.phase !== 'showing') {
      if (timerRef.current) clearInterval(timerRef.current)
      // eslint-disable-next-line react-hooks/set-state-in-effect -- seeds the countdown display for this phase transition; deferring would flash a stale value on this timing-critical memorize countdown
      setCountdown(null)
      setLeadIn(0)
      return
    }
    const showMs = showMsForLevel(round.level)
    const showUntil = round.showUntil ?? (serverNow() + LEVEL_COUNTDOWN_MS + showMs) // fallback until the CAS above lands
    let interval = null
    const tick = () => {
      const remaining = showUntil - serverNow()
      setLeadIn(Math.max(0, Math.ceil((remaining - showMs) / 1000)))
      setCountdown(Math.max(0, Math.ceil(Math.min(remaining, showMs) / 1000)))
      if (remaining <= 0) {
        clearInterval(interval)
        setCountdown(null)
        update(ref(db, `games/${gameId}/numRound`), { phase: 'recall' }).catch(() => {})
      }
    }
    // The interval exists before the first tick: a reveal already over clears it.
    interval = setInterval(tick, 100)
    timerRef.current = interval
    tick()
    return () => clearInterval(interval)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- serverNow reads clockOffset via closure; recreating the ticker on every offset update would jitter the visible countdown
  }, [round.phase, round.level, round.showUntil, gameId])

  // Avoids spreading ...current through a root transaction (would re-write
  // players.O.playerId under the wrong auth.uid and fail the security rule).
  // Uses narrow CAS transactions + targeted update() calls instead, matching
  // the handleCellClick pattern already established in the codebase.
  // NOTE: reads game state from the component closure, so calls from handleSubmit
  // may bail early (stale local state); the watcher effect (below) always has
  // fresh state and handles the actual resolution in that case.
  const tryFinishRound = async () => {
    const r = game.numRound
    if (!r || r.answerX == null || r.answerO == null) return  // bail — not both submitted yet
    if (game.status === 'finished') return                    // bail — already resolved

    const outcome = resolveNumberMemoryRound({ answerX: r.answerX, answerO: r.answerO, number: r.number })

    if (outcome.type === 'advance' || outcome.type === 'replay') {
      // Both correct (next level) or a fair tie (both wrong, same correct prefix —
      // replay the level). The whole next round replaces numRound in ONE transaction,
      // which also dedupes the two clients racing here: the loser sees the round has
      // moved on and aborts. showUntil is left absent and re-armed by the CAS effect
      // once phase 'showing' lands.
      const expectedLevel = r.level ?? 1
      try {
        await runTransaction(ref(db, `games/${gameId}/numRound`), cur =>
          buildNextNumberRound(cur, outcome, expectedLevel) ?? undefined)
      } catch { toast.error('ROUND ADVANCE FAILED — CHECK CONNECTION') }
    } else {
      // Exactly one correct, or both wrong with a clearly longer correct prefix.
      // CAS on winner deduplicates concurrent resolution attempts.
      const { winner } = outcome
      let claimed = false
      try {
        await runTransaction(ref(db, `games/${gameId}/winner`), currentWinner => {
          if (currentWinner != null) return  // abort — already resolved
          claimed = true
          return winner
        })
      } catch { return }
      if (!claimed) return
      try {
        await update(ref(db, `games/${gameId}`), {
          status: 'finished',
          [`scores/${winner}`]: (game.scores?.[winner] || 0) + 1,
        })
      } catch { /* winner was already set; ignore */ }
    }
  }

  // Watcher: opponent just submitted — if I already submitted, trigger resolution
  useEffect(() => {
    const ax = game.numRound?.answerX
    const ao = game.numRound?.answerO
    if (ax != null && ao != null && (prevAnswerX.current == null || prevAnswerO.current == null)) {
      tryFinishRound()
    }
    prevAnswerX.current = ax
    prevAnswerO.current = ao
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tryFinishRound is recreated every render and intentionally reads fresh state from the closure (see NOTE above); the prevAnswerX/prevAnswerO refs already dedupe repeat calls
  }, [game.numRound?.answerX, game.numRound?.answerO])

  // --- Opponent-idle claim ---
  // opIdleSinceRef is set to Date.now() in the effect body (safe — not during
  // render). Never initialized with Date.now() here to satisfy react-hooks/purity.
  const opIdleSinceRef = useRef(null)
  const [opIdleMs, setOpIdleMs] = useState(0)
  // Only offered once MY answer is durably in Firebase (not just localSubmitted)
  const claimEligible = game.status === 'playing' && !!mySymbol
    && round.phase === 'recall' && myAnswer != null && opAnswer == null

  // Single combined effect: restarts on any relevant state change, recording the
  // new session start time via a ref and resetting the display state via a
  // setTimeout callback (async — avoids react-hooks/set-state-in-effect).
  useEffect(() => {
    if (!claimEligible) return
    opIdleSinceRef.current = Date.now()
    // Reset display asynchronously so we don't call setState synchronously in the
    // effect body — the timeout fires on the next event-loop tick before any paint.
    const reset = setTimeout(() => setOpIdleMs(0), 0)
    const interval = setInterval(() => {
      if (opIdleSinceRef.current != null) {
        setOpIdleMs(Date.now() - opIdleSinceRef.current)
      }
    }, 1000)
    return () => { clearTimeout(reset); clearInterval(interval) }
  }, [claimEligible, opAnswer, round.phase, round.level, myAnswer, game.status])

  const claimReady     = claimEligible && opIdleMs >= CLAIM_IDLE_MS
  const showClaimHint  = claimEligible && !claimReady && opIdleMs >= CLAIM_HINT_MS
  const claimCountdown = Math.max(1, Math.ceil((CLAIM_IDLE_MS - opIdleMs) / 1000))

  // Resolve the round in my favor.
  // Two-step write to avoid spreading ...current through a root transaction (which
  // would write players.O.playerId under X's auth.uid and fail the security rule):
  //   1. Narrow CAS on `winner` only — `players` is never in scope of this ref.
  //   2. Targeted update() for status + scores (same pattern as handleCellClick).
  // claimingRef prevents a second in-flight call while the first is pending.
  const claimIdleRound = () => runClaim(async () => {
    // Local pre-condition re-check before any network call
    const r = game.numRound ?? {}
    if (game.status !== 'playing' || r[`answer${myKey}`] == null || r[`answer${opKey}`] != null) return
    // Atomic CAS: only write winner if the slot is still empty
    let claimed = false
    await runTransaction(ref(db, `games/${gameId}/winner`), currentWinner => {
      if (currentWinner != null) return  // abort — already resolved
      claimed = true
      return myKey
    })
    if (!claimed) return  // opponent answered at the same instant — no-op
    await update(ref(db, `games/${gameId}`), {
      status: 'finished',
      [`scores/${myKey}`]: (game.scores?.[myKey] || 0) + 1,
    })
  }, () => toast.error('CLAIM FAILED — CHECK CONNECTION'))

  // Put the cursor in the answer box as soon as recall starts, so phones open the
  // number pad without an extra tap.
  useEffect(() => {
    if (round.phase === 'recall' && mySymbol && !hasSubmitted) inputRef.current?.focus()
  }, [round.phase, round.level, mySymbol, hasSubmitted])

  const handleSubmit = () => runSubmit(async () => {
    if (!mySymbol || hasSubmitted) return
    const guess = guessInput.trim()
    if (!guess) { setInputError('TYPE YOUR ANSWER'); return }
    if (!/^\d+$/.test(guess)) { setInputError('DIGITS ONLY'); return }
    setInputError('')
    setLocalSubmitted(true)
    sounds.move(mySymbol)
    try {
      await update(ref(db, `games/${gameId}/numRound`), { [`answer${myKey}`]: guess })
      await tryFinishRound()
    } catch {
      setLocalSubmitted(false)
      toast.error('SUBMIT FAILED — CHECK CONNECTION')
    }
  })

  const matchWinner = (game.scores?.X || 0) >= 3 ? 'X' : (game.scores?.O || 0) >= 3 ? 'O' : null

  if (game.status === 'finished') {
    return (
      <div className="space-y-4">
        {round.number && (
          <div className="bg-retro-card border border-retro-border rounded p-4 space-y-3 text-center">
            <p className="font-pixel text-[8px] text-retro-dim">THE NUMBER WAS</p>
            <BigNumber number={round.number} className="text-retro-p1 text-glow-p1" />
            {(round.answerX != null || round.answerO != null) && (
              <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-left font-pixel text-[10px] leading-relaxed">
                <span className="text-retro-p1">X</span><MarkedAnswer answer={round.answerX} number={round.number} />
                <span className="text-retro-p2">O</span><MarkedAnswer answer={round.answerO} number={round.number} />
              </div>
            )}
          </div>
        )}
        <GameStatus
          status={game.status}
          winner={game.winner}
          mySymbol={mySymbol}
          scores={game.scores}
          players={game.players}
          gameType={game.gameType}
          onPlayAgain={!matchWinner && !proposal ? onPlayAgain : null}
          onNewMatch={matchWinner && !proposal ? onNewMatch : null}
          onSwitchGame={!proposal ? onSwitchGame : null}
        />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {!mySymbol && <SpectatorCard game={game} />}
      <div className="flex items-center justify-between font-pixel text-[9px]">
        <span className="text-retro-cta text-glow-cta">
          {round.level} DIGIT{round.level > 1 ? 'S' : ''}
        </span>
        <span className="text-retro-dim">LEVEL {round.level}</span>
      </div>

      {round.phase === 'showing' && (
        <div className="bg-retro-card border border-retro-border rounded p-4 sm:p-6 text-center space-y-3">
          {round.tie && (
            <p className="font-pixel text-[8px] text-retro-p2">TIE — SAME CORRECT DIGITS. NEW NUMBER, SAME LENGTH</p>
          )}
          {leadIn > 0 ? (
            <div className="py-3 space-y-2" role="status">
              <p className="font-pixel text-[9px] text-retro-dim tracking-widest">{round.level} DIGIT{round.level > 1 ? 'S' : ''} · GET READY</p>
              <p className="font-pixel text-3xl text-retro-cta text-glow-cta">{leadIn}</p>
            </div>
          ) : (
            <>
              <p className="font-pixel text-[8px] text-retro-dim">MEMORIZE THIS NUMBER</p>
              <BigNumber number={round.number} className="text-retro-cta text-glow-cta" />
            </>
          )}
          {leadIn === 0 && countdown != null && (
            <p className="font-pixel text-[9px] text-retro-p2 arcade-blink">{countdown}s</p>
          )}
          {mySymbol && leadIn === 0 && (
            iAmReady ? (
              <p className="font-pixel text-[8px] text-retro-dim">{opReady ? 'BOTH READY' : 'READY — WAITING FOR OPPONENT…'}</p>
            ) : (
              <button
                type="button"
                onClick={markReady}
                disabled={readyBusy}
                className="w-full py-2.5 min-h-11 bg-retro-surface border-2 border-retro-edge text-retro-cta font-pixel text-[9px] rounded hover:border-retro-cta press disabled:opacity-50"
              >
                {readyBusy ? 'SENDING…' : `GOT IT${opReady ? ' · OPPONENT IS READY' : ''}`}
              </button>
            )
          )}
        </div>
      )}

      {round.phase === 'recall' && (
        <div className="bg-retro-card border border-retro-border rounded p-4 space-y-3 relative">
          {hasSubmitted && (
            <div className="absolute inset-0 bg-retro-bg/70 flex items-center justify-center rounded z-10">
              <p className="font-pixel text-[9px] text-retro-win text-glow-win text-center leading-relaxed arcade-blink">
                SUBMITTED ✓{'\n'}WAITING FOR{'\n'}OPPONENT...
              </p>
            </div>
          )}
          <p className="font-pixel text-[9px] text-retro-cta text-center">
            WHAT WAS THE NUMBER?
          </p>
          <div className="flex items-center justify-center gap-6 font-pixel text-[8px] min-w-0">
            <span className={myAnswer != null ? 'text-retro-win' : 'text-retro-dim'}>
              YOU — {myAnswer != null ? 'IN ✓' : 'THINKING…'}
            </span>
            <span className={cn('flex min-w-0', opAnswer != null ? 'text-retro-win' : 'text-retro-dim')}>
              <span className="truncate max-w-[8rem]">{(game.players?.[opKey]?.name || 'OPPONENT').toUpperCase()}</span>
              <span className="shrink-0">&nbsp;— {opAnswer != null ? 'IN ✓' : 'THINKING…'}</span>
            </span>
          </div>
          <input
            ref={inputRef}
            type="text"
            inputMode="numeric"
            enterKeyHint="go"
            autoComplete="off"
            aria-label="Your answer"
            maxLength={round.level + 2}
            value={guessInput}
            disabled={hasSubmitted || !mySymbol}
            onChange={e => { setGuessInput(e.target.value.replace(/\D/g, '')); setInputError('') }}
            onKeyDown={e => e.key === 'Enter' && handleSubmit()}
            className="w-full bg-retro-surface border-2 border-retro-edge text-retro-text font-pixel text-sm tracking-[0.3em] text-center rounded px-3 py-2 focus:outline-none focus:border-retro-p1 disabled:opacity-40"
            placeholder={'?'.repeat(round.level)}
          />
          {inputError && <p className="font-pixel text-[8px] text-retro-p2 text-center">{inputError}</p>}
          <button
            onClick={handleSubmit}
            disabled={hasSubmitted || !mySymbol || submitting}
            className="w-full py-3 min-h-11 bg-retro-cta text-retro-bg font-pixel text-[9px] rounded hover:shadow-neon-cta press disabled:opacity-40 disabled:cursor-default"
          >
            {submitting ? 'SUBMITTING…' : 'SUBMIT'}
          </button>
        </div>
      )}

      {!opponentOnline && mySymbol && <OfflineNotice label="OPPONENT" />}
      {showClaimHint && (
        <p className="font-pixel text-[9px] text-retro-dim text-center arcade-blink">
          OPPONENT IDLE — CLAIM UNLOCKS IN {claimCountdown}s
        </p>
      )}
      {claimReady && (
        <button
          onClick={claimIdleRound}
          disabled={claimBusy}
          className="w-full py-2 bg-retro-cta text-retro-bg font-pixel text-[9px] rounded hover:shadow-neon-cta press disabled:opacity-50 disabled:cursor-default"
        >
          {claimBusy ? 'CLAIMING…' : 'CLAIM ROUND — OPPONENT IDLE'}
        </button>
      )}
      {/* No in-play SWITCH GAME: the room header's switch icon covers it
          mid-match, and the end screen (GameStatus) keeps the full button. */}
    </div>
  )
}
