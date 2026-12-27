import { useEffect, useMemo, useRef, useState } from 'react'
import { ref, runTransaction, update } from 'firebase/database'
import { db } from '../lib/firebase'
import { CR_SYMBOLS_4, CR_COLS, CR_ROWS, applyChainReaction4Move } from '../lib/chainReactionLogic'
import { CR4_OFFLINE_GRACE_MS, CR_MAX_CPUS, awayTurnOwner, cpuCount, cpuName, dealtSymbols, isCpuSeat, pickCpuMove, seatOfSymbol, skipAwayTurn } from '../lib/chainReaction4Logic'
import { isRoomCoordinator } from '../lib/coordinator'
import ChainReactionBoard from '../components/ChainReactionBoard'
import { crSymbolColor } from '../components/crColors'
import GameSwitcher from '../components/GameSwitcher'
import { sounds } from '../lib/sounds'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import useBusy from '@/hooks/useBusy'

// CHAIN REACTION, 2–4 players (the `chainreaction4` mode of chainreaction)
//
// Room model: uid-keyed players (party-game infra) with a lobby → host START
// flow. On start, join-order seats deal the colors X O A B and the shared
// turn pointer begins on X. Moves go through runTransaction so simultaneous
// taps from four humans can't double-fire one cell.
//
// CPU seats: the lobby's `crCpus` fills empty places at START. The coordinator's
// phone plays them, one transaction per turn, after the last chain has played out.
//
// Elimination: once EVERYONE has placed at least once, a cascade that wipes
// your last orb marks you out; turns skip you; last color standing wins.
//
// Host leaving: START / NEW MATCH go to the online-aware coordinator (lowest
// online seat), not the fixed creator. A player who drops on their own turn is
// skipped once any seated player has seen them offline for
// CR4_OFFLINE_GRACE_MS (chainReaction4Logic.skipAwayTurn, in a transaction).

// Seat labels are theme-neutral: the four orb colors come from --c-* tokens
// and change per theme (Matcha's "cyan" seat is green), so naming a hue lies.
// A swatch glyph in the seat's own color carries identity instead.
const SYMBOL_LABEL = { X: '● P1', O: '● P2', A: '● P3', B: '● P4' }

// Long enough to see whose move just landed before the CPU answers it.
const CPU_THINK_MS = 700

function playersToSeats(players) {
  return Object.values(players || {})
    .filter(p => p && p.playerId)
    .sort((a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0) || String(a.playerId).localeCompare(String(b.playerId)))
}

export default function ChainReaction4Game({
  gameId, game, mySeat, players,
  onStart, onSwitchGame, onNewMatch,
}) {
  const [busy, run] = useBusy()
  const seats = useMemo(() => playersToSeats(players), [players])
  const seatSymbols = game.crSeatSymbols || {}
  const mySymbol = seatSymbols[mySeat] ?? null
  const status = game.status ?? 'waiting'
  const winner = game.winner ?? null
  const eliminated = game.crEliminated || {}
  const currentTurn = game.currentTurn
  const myTurn = status === 'playing' && !!mySymbol && currentTurn === mySymbol && !eliminated[mySymbol]
  const amSeated = !!mySeat && !!players?.[mySeat]
  // Online-aware host: a creator who closed the tab hands START / NEW MATCH to
  // the next online seat instead of leaving everyone on "WAITING FOR HOST".
  const amCoordinator = isRoomCoordinator(mySeat, players, game.hostUid)

  // The player to move has dropped (offline or left the room).
  const away = awayTurnOwner(game, players)
  const awayKey = away ? `${game.crMoves ?? 0}:${away.symbol}` : null
  const [awayClock, setAwayClock] = useState({ key: null, since: 0, now: 0 })

  const cellCounts = useMemo(() => {
    const board = game.board || []
    const counts = {}
    for (const sym of CR_SYMBOLS_4) counts[sym] = board.filter(c => c && c[0] === sym).length
    return counts
  }, [game.board])

  const cpus = cpuCount(game.crCpus, seats.length)
  const setCpus = (n) => run(async () => {
    try { await update(ref(db, `games/${gameId}`), { crCpus: n || null, lastActivityAt: Date.now() }) }
    catch { toast.error('CPU SEAT NOT CHANGED — CHECK CONNECTION') }
  })

  const start = () => run(async () => { await onStart() })

  // One turn inside a transaction, or the room unchanged when the move is stale
  // or illegal. A tap and a CPU seat both play through it.
  const playTurn = (g, symbol, index) => {
    if (!g || g.status !== 'playing' || g.currentTurn !== symbol) return g
    if ((g.crEliminated || {})[symbol]) return g
    const res = applyChainReaction4Move({
      board: g.board || [], game: g, index, symbol,
      // Only the dealt colours rotate — a 2–3 player match would
      // otherwise hand the turn to an unowned colour and freeze.
      symbols: dealtSymbols(g.crSeatSymbols), cols: CR_COLS, rows: CR_ROWS,
    })
    if (!res) return g
    return { ...g, ...res.updates, ...(res.result ? { winner: res.result.winner, status: 'finished' } : {}) }
  }

  // The turn-transactional move. The transaction body re-validates: my color,
  // my turn, not eliminated, legal cell. A loser's stale tap just no-ops.
  const place = (index) => {
    if (!mySymbol || !myTurn) return
    run(async () => {
      await runTransaction(ref(db, `games/${gameId}`), (g) => {
        const symbol = g?.crSeatSymbols?.[mySeat]
        return symbol ? playTurn(g, symbol, index) : g
      })
    })
  }

  const [replaying, setReplaying] = useState(false)
  const cpuToMove = status === 'playing' && isCpuSeat(seatOfSymbol(seatSymbols, currentTurn))
  const turnKey = `${game.crMoves ?? 0}:${currentTurn}`
  useEffect(() => {
    if (!cpuToMove || !amCoordinator || replaying) return
    const id = setTimeout(() => {
      runTransaction(ref(db, `games/${gameId}`), (g) => {
        // A retry or a second coordinator sees another turn and writes nothing.
        if (!g || `${g.crMoves ?? 0}:${g.currentTurn}` !== turnKey) return g
        const index = pickCpuMove(g, g.currentTurn)
        return index == null ? g : { ...playTurn(g, g.currentTurn, index), lastActivityAt: Date.now() }
      }).catch(() => toast.error('CPU MOVE FAILED — CHECK CONNECTION'))
    }, CPU_THINK_MS)
    return () => clearTimeout(id)
  }, [cpuToMove, amCoordinator, replaying, turnKey, gameId])

  // Away skip: every seated client times how long it has seen the player to
  // move as away (local durations only, so clock skew can't matter). Past the
  // grace period any of them may pass the turn on; the transaction re-checks
  // presence and the expected turn, so racing clients skip at most once.
  useEffect(() => {
    if (!awayKey || !amSeated) return
    const expected = awayKey.split(':')[1]
    const since = Date.now()
    const tick = () => {
      const t = Date.now()
      setAwayClock({ key: awayKey, since, now: t })
      if (t - since < CR4_OFFLINE_GRACE_MS) return
      runTransaction(ref(db, `games/${gameId}`), (g) => {
        if (!g) return g
        const res = skipAwayTurn(g, g.players, expected)
        if (!res) return // nothing to skip any more — abort, no write
        return { ...g, ...res.updates, lastActivityAt: Date.now() }
      }).catch(() => {})
    }
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [awayKey, amSeated, gameId])
  const awaySecsLeft = awayClock.key === awayKey
    ? Math.max(0, Math.ceil((CR4_OFFLINE_GRACE_MS - (awayClock.now - awayClock.since)) / 1000))
    : Math.ceil(CR4_OFFLINE_GRACE_MS / 1000)

  // Sound reactions: my placement drops, my elimination loses, my win
  // celebrates. All derived from state transitions inside one effect — never
  // during render.
  const prevRef = useRef({ board: null, winner: null })
  useEffect(() => {
    const prev = prevRef.current
    if (prev.board !== game.board) {
      if (prev.board != null) {
        if (game.crLastMove?.by === mySymbol) sounds.drop()
        const count = (b) => (b || []).filter((c) => c && c[0] === mySymbol).length
        if (mySymbol && prev.board && count(prev.board) > 0 && count(game.board) === 0 && !winner) sounds.lose()
      }
      prevRef.current = { board: game.board, winner }
    }
    if (winner && winner === mySymbol && prev.winner !== winner) sounds.win()
  }, [game.board, game.crLastMove, mySymbol, winner])

  // ─── Lobby ─────────────────────────────────────────────────────────────────
  // A finished match keeps its board up: the winner and NEW MATCH sit under it.
  if (status === 'waiting' || !game.board) {
    const enough = seats.length + cpus >= 2
    return (
      <div className="w-full max-w-sm mx-auto space-y-3 text-center">
        <div className="space-y-1.5">
          <p className="font-pixel text-sm text-retro-p1 text-glow-p1">CHAIN REACTION</p>
          <p className="font-mono text-[11px] text-retro-dim leading-relaxed">
            2–4 players. One grid, four colors.<br />Wipe every rival orb — last color standing wins.
          </p>
        </div>

        <div className="bg-retro-card border border-retro-border rounded p-3 space-y-1.5">
          <p className="font-pixel text-[9px] text-retro-dim tracking-widest">
            PLAYERS ({seats.length + cpus}/4)
          </p>
          {seats.length + cpus === 0 && <p className="font-mono text-[11px] text-retro-dim arcade-blink">WAITING…</p>}
          {seats.map((p, i) => (
            <div key={p.playerId} className="flex items-center justify-between font-mono text-[11px]">
              <span className={cn('truncate', p.playerId === mySeat ? 'text-retro-p1' : 'text-retro-text', p.online === false && 'opacity-40')}>
                {p.name}{p.playerId === mySeat ? ' (YOU)' : ''}
              </span>
              <span className={crSymbolColor(CR_SYMBOLS_4[i]).legend}>{SYMBOL_LABEL[CR_SYMBOLS_4[i]]}</span>
            </div>
          ))}
          {Array.from({ length: cpus }, (_, i) => (
            <div key={i} className="flex items-center justify-between font-mono text-[11px]">
              <span className="text-retro-text">{cpuName(`cpu${i + 1}`)}</span>
              <span className={crSymbolColor(CR_SYMBOLS_4[seats.length + i]).legend}>{SYMBOL_LABEL[CR_SYMBOLS_4[seats.length + i]]}</span>
            </div>
          ))}
        </div>

        {amCoordinator && (
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={() => setCpus(cpus + 1)}
              disabled={busy || cpus >= CR_MAX_CPUS || seats.length + cpus >= CR_SYMBOLS_4.length}
              className="min-h-11 px-3 font-pixel text-[10px] border border-retro-p1 text-retro-p1 rounded transition press disabled:opacity-40"
            >
              ADD CPU
            </button>
            <button
              type="button"
              onClick={() => setCpus(cpus - 1)}
              disabled={busy || cpus === 0}
              className="min-h-11 px-3 font-pixel text-[10px] border border-retro-border text-retro-dim rounded transition press disabled:opacity-40"
            >
              REMOVE CPU
            </button>
          </div>
        )}

        {amCoordinator && enough && (
          <button
            onClick={start}
            disabled={busy}
            className="px-6 py-2.5 bg-retro-cta text-retro-bg font-pixel text-xs rounded hover:shadow-neon-cta transition press disabled:opacity-50"
          >
            {busy ? 'STARTING…' : 'START MATCH'}
          </button>
        )}
        {amCoordinator && !enough && (
          <p className="font-pixel text-[10px] text-retro-p2 arcade-blink">
            NEED 2+ PLAYERS — SHARE THE ROOM CODE OR ADD A CPU
          </p>
        )}
        {!amCoordinator && (
          <p className="font-pixel text-[10px] text-retro-dim arcade-blink">
            {amSeated ? 'WAITING TO START…' : 'SPECTATING — WAITING TO START…'}
          </p>
        )}

        <GameSwitcher currentType="chainreaction4" onSwitch={onSwitchGame} />
      </div>
    )
  }

  // ─── Playing / finished ────────────────────────────────────────────────────
  // One entry per dealt colour: a CPU has no player, and a player may have left.
  const roster = dealtSymbols(game.crSeatSymbols).map(sym => {
    const id = seatOfSymbol(game.crSeatSymbols, sym)
    return { id, sym, name: isCpuSeat(id) ? cpuName(id) : players?.[id]?.name ?? SYMBOL_LABEL[sym] }
  })
  const nameOf = (sym) => (roster.find(r => r.sym === sym)?.name ?? sym).toUpperCase()

  return (
    <div className="w-full max-w-sm mx-auto space-y-2">
      {/* Roster strip: color · name · status; mine highlighted */}
      <div className="grid grid-cols-2 gap-1.5">
        {roster.map(({ id, sym, name }) => {
          const col = crSymbolColor(sym)
          const isMe = id === mySeat
          const out = !!eliminated[sym]
          return (
            <div
              key={id}
              className={cn(
                'flex items-center gap-1.5 rounded border px-2 py-1.5 transition',
                out ? 'opacity-35 border-retro-border/40' : currentTurn === sym ? col.cell : 'border-retro-border/40',
              )}
            >
              <span className={cn('w-2.5 h-2.5 rounded-full shrink-0', col.orb)} />
              <span className={cn('font-mono text-[10px] truncate flex-1', isMe ? 'text-retro-p1' : 'text-retro-text')}>
                {name}{isMe ? ' (YOU)' : ''}
              </span>
              <span className={cn('font-pixel text-[8px]', out ? 'text-retro-danger' : col.text)}>
                {out ? 'OUT' : cellCounts[sym]}
              </span>
            </div>
          )
        })}
      </div>

      <ChainReactionBoard
        board={game.board || []}
        onMove={place}
        disabled={!myTurn || busy}
        currentTurn={currentTurn}
        crLastMove={game.crLastMove ?? null}
        cols={CR_COLS}
        rows={CR_ROWS}
        symbols={CR_SYMBOLS_4}
        onReplayingChange={setReplaying}
      />

      {/* Turn banner */}
      {status === 'playing' && (
        <p className={cn('text-center font-pixel text-[10px]', myTurn ? crSymbolColor(mySymbol).legend : 'text-retro-dim')}>
          {myTurn
            ? `YOUR TURN — PLACE ${SYMBOL_LABEL[mySymbol]}`
            : eliminated[mySymbol]
              ? 'YOU ARE OUT — SPECTATING'
              : `${nameOf(currentTurn)}'S TURN…`}
        </p>
      )}
      {status === 'playing' && away && !myTurn && (
        <p className="text-center font-pixel text-[9px] text-retro-p2" role="status">
          {`${nameOf(away.symbol)} IS OFFLINE — `}
          {amSeated ? `SKIPPING IN ${awaySecsLeft}s` : 'THEIR TURN WILL BE SKIPPED'}
        </p>
      )}

      {status === 'finished' && winner && (
        <div className="text-center space-y-2 py-2">
          <p className={cn('font-pixel text-sm', crSymbolColor(winner).legend)}>
            {winner === mySymbol ? 'YOU WIN!' : `${nameOf(winner)} WINS`}
          </p>
          {amCoordinator && (
            <button
            onClick={() => run(async () => {
              try { await onNewMatch() } catch { toast.error('NEW MATCH FAILED — CHECK CONNECTION') }
            })}
              disabled={busy}
              className="px-6 py-2.5 bg-retro-cta text-retro-bg font-pixel text-xs rounded hover:shadow-neon-cta transition press disabled:opacity-50"
            >
              {busy ? 'RESETTING…' : 'NEW MATCH'}
            </button>
          )}
        </div>
      )}

      <GameSwitcher currentType="chainreaction4" onSwitch={onSwitchGame} />
    </div>
  )
}
