import { useState, useRef, useEffect } from 'react'
import useFocusArena from '../../hooks/useFocusArena'
import DifficultySlider from '../../components/DifficultySlider'
import GameStatus from '../../components/GameStatus'
import PlayerCard from '../../components/PlayerCard'
import { sounds } from '../../lib/sounds'
import { playLanded } from '../../lib/moveFeedback'
import { normalizeBoard } from '../../lib/gameLogic'
import { getGameConfig, freshGameState } from '../../lib/games'
import { pickBotMove, botDifficulties, observeDemoMove, DEFAULT_BOT_DIFFICULTY } from '../../lib/demoBots'
import { createDemoBotClient } from '../../lib/botClient'
import { usesBotWorker } from '../../lib/botWorkerLogic'
import { recordRoundEnd } from '../../lib/analytics'
import { trackGameFinished } from '../../lib/track'
import { readBotRecord, recordBotResult, easierLevel, formatLevelRecord, describeLevelRecord } from '../../lib/botRecordLogic'
import { canFocus } from '../../lib/focusLogic'
import useFocusMode from '../../hooks/useFocusMode'
import FocusStage, { HeaderFocusButton, FocusSeat } from '../../components/FocusStage'

// ─── Bot difficulty (remembered per game) ─────────────────────────────────────

const difficultyKey = type => `bot-difficulty-${type}`

function readDifficulty(type, levels) {
  try {
    const stored = localStorage.getItem(difficultyKey(type))
    return levels.includes(stored) ? stored : DEFAULT_BOT_DIFFICULTY
  } catch {
    return DEFAULT_BOT_DIFFICULTY
  }
}

// ─── Generic bot harness ──────────────────────────────────────────────────────

// The player's own display name (mirrored to localStorage from the profile),
// so the card reads "NOVA · YOU" rather than the doubled "You / YOU".
function localName() {
  try { return localStorage.getItem('playerName') || 'YOU' } catch { return 'YOU' }
}

// Boards plus their controls that run taller than a phone screen once the app
// header is counted: bring them to the top of the screen on mount.
const TALL_BOARDS = new Set(['onitama', 'blockade'])

// Games whose every move is heard here, as it is in a room.
const MOVE_SOUND = new Set(['tictactoe', 'tictactoe4', 'connectfour', 'connectfour5', 'connectfourpop', 'reversi', 'hex'])

// Pass-and-play for games that reveal something to the player whose turn it is
// (registry `handoffGate`: Simon's flash, Visual Memory's lit tiles). Without a gate
// the reveal started the instant the last move landed — while the phone was still in
// the previous player's hands. The board stays hidden until the new player taps.
function HandoffGate({ name, onReady }) {
  return (
    <div className="min-h-[20rem] flex flex-col items-center justify-center gap-5 rounded border-2 border-dashed border-retro-border bg-retro-surface p-6 text-center" role="status">
      <p className="font-pixel text-[9px] text-retro-dim tracking-widest">PASS THE DEVICE</p>
      <p className="font-pixel text-base text-retro-cta text-glow-cta">{name}</p>
      <p className="font-pixel text-[8px] text-retro-dim leading-relaxed max-w-[16rem]">THE PATTERN SHOWS AS SOON AS YOU TAP, SO MAKE SURE IT IS YOUR TURN.</p>
      <button
        type="button"
        onClick={onReady}
        className="px-6 py-3 min-h-11 bg-retro-cta text-retro-bg font-pixel text-[10px] rounded hover:shadow-neon-cta press"
      >
        I'M READY
      </button>
    </div>
  )
}

export default function BotBoardDemo({ type, mode = 'bot' }) {
  const rootRef = useRef(null)
  useFocusArena(rootRef, TALL_BOARDS.has(type))
  const isLocal = mode === 'local'
  const cfg = getGameConfig(type)
  const makeInit = () => ({
    ...freshGameState(type),
    status: 'playing', winner: null, winningLine: [], currentTurn: 'X',
  })
  const [game, setGame] = useState(makeInit)
  // Which seat has tapped I'M READY for the current turn (pass-and-play gate only).
  const [readyFor, setReadyFor] = useState(null)
  // Focus mode (registry `focus`): the board alone, full screen.
  const focusMode = useFocusMode()
  const timerRef = useRef(null)
  // The Hard-bot worker client, created on the first Hard search and torn down on unmount.
  const botClientRef = useRef(null)
  useEffect(() => () => { botClientRef.current?.dispose(); botClientRef.current = null }, [])
  // Only the levels this game's bot actually distinguishes (demoBots.js).
  const levels = isLocal ? [] : botDifficulties(type)
  const [difficulty, setDifficulty] = useState(() => readDifficulty(type, levels))
  // The player's W–L–D against each level, shown under the picker.
  const [record, setRecord] = useState(() => readBotRecord(type))
  // The level this game counts under: the easiest one picked since its first
  // move, so switching to HARD just before winning doesn't log a HARD win.
  const countedLevelRef = useRef(difficulty)
  // The human always moves first, so a tap on the board starts the game.
  const startedRef = useRef(false)
  const chooseDifficulty = (level) => {
    setDifficulty(level)
    countedLevelRef.current = startedRef.current ? easierLevel(countedLevelRef.current, level, levels) : level
    try { localStorage.setItem(difficultyKey(type), level) } catch { /* private mode */ }
  }

  // Apply a move the same way Game.jsx handleMove does; returns next game or null if illegal.
  const applyOne = (g, payload, symbol) => {
    const board = cfg.boardSize ? normalizeBoard(g.board, cfg.boardSize) : (g.board || [])
    const index = cfg.getMoveIndex ? cfg.getMoveIndex(board, payload) : 0
    if (cfg.boardSize && index === -1) return null
    let updates, result
    if (cfg.applyMove) {
      const applied = cfg.applyMove({ board, game: g, index, move: payload, symbol })
      if (!applied) return null
      updates = applied.updates
      result = applied.result
    } else {
      const nb = [...board]
      nb[index] = symbol
      result = cfg.getWinner(nb)
      updates = { board: nb, currentTurn: symbol === 'X' ? 'O' : 'X' }
    }
    // Mirror Game.jsx's handleMove: mark the cell/edge just played so boards
    // render the same lasting last-move ring in the demo as in the live game.
    // A hook that already set its own lastMove wins.
    if (cfg.boardSize > 0 && updates.lastMove === undefined) updates.lastMove = index
    const next = { ...g, ...updates, moveSeq: (g.moveSeq || 0) + 1, movedBy: symbol }
    // Bots that learn from what is turned up (Pairs) note this move. Local only.
    if (!isLocal) Object.assign(next, observeDemoMove(type, g, cfg.boardSize ? index : null, difficulty))
    if (result) {
      next.winner = result.winner
      next.status = 'finished'
      next.winningLine = result.line || []
    }
    return next
  }

  const handleHumanMove = (payload) => {
    if (game.status === 'playing') startedRef.current = true
    setGame(g => {
      if (g.status !== 'playing') return g
      const symbol = isLocal ? g.currentTurn : 'X'
      if (!isLocal && g.currentTurn !== 'X') return g
      return applyOne(g, payload, symbol) || g
    })
  }

  // applyOne runs inside state updaters, so the move is sounded from here.
  useEffect(() => {
    if (!game.moveSeq || !MOVE_SOUND.has(type)) return
    playLanded(cfg, game.movedBy, { touch: isLocal || game.movedBy === 'X' })
  }, [game.moveSeq]) // eslint-disable-line react-hooks/exhaustive-deps

  const prevPig = useRef({ idx: 0, turnScore: 0, rolls: 0 })
  const prevStatus = useRef(game.status)
  useEffect(() => {
    if (type !== 'dice' && type !== 'dice-big') return
    const rolled = (game.diceRollIndex ?? 0) > prevPig.current.idx
    const bankedOrBust = (game.diceTurnScore ?? 0) === 0 && prevPig.current.turnScore > 0
    if (rolled || bankedOrBust) {
      if (game.diceLast === 1) sounds.pigBust(prevPig.current.rolls)
      else if (rolled) sounds.pigRoll((game.diceRolls || []).length)
      else sounds.pigBank()
    }
    prevPig.current = {
      idx: game.diceRollIndex ?? 0,
      turnScore: game.diceTurnScore ?? 0,
      rolls: Array.isArray(game.diceRolls) ? game.diceRolls.length : 0,
    }
  }, [game, type])

  useEffect(() => {
    if (prevStatus.current === 'playing' && game.status === 'finished') {
      if (game.winner === 'draw') sounds.draw()
      else if (isLocal || game.winner === 'X') sounds.win()
      else sounds.lose()
      // Once per finished game: this only fires on the playing → finished edge.
      recordRoundEnd(type, isLocal ? 'local' : 'solo', 'finished')
      trackGameFinished(type, isLocal ? 'local' : 'solo', isLocal ? 'finished' : game.winner === 'draw' ? 'draw' : game.winner === 'X' ? 'win' : 'loss')
      if (!isLocal) {
        const outcome = game.winner === 'draw' ? 'draw' : game.winner === 'X' ? 'win' : 'loss'
        setRecord(recordBotResult(type, countedLevelRef.current, outcome))
      }
    }
    prevStatus.current = game.status
  }, [game.status, game.winner, isLocal, type])

  // Bot turn driver — re-runs whenever game changes; handles extra-turns/passes/dice streaks
  // because it simply fires again while it's still O's turn. Skipped entirely
  // in local mode — both seats are human, no timer needed.
  useEffect(() => {
    if (isLocal) return
    if (game.status !== 'playing' || game.currentTurn !== 'O') return
    // Hard searches run in a Web Worker (main-thread fallback inside the
    // client) so the screen keeps animating while the bot thinks. The search
    // overlaps the usual 600 ms pause; a result for a position that has since
    // changed is dropped.
    if (usesBotWorker(type, difficulty)) {
      const snapshot = game
      const client = (botClientRef.current ??= createDemoBotClient())
      let live = true
      const pause = new Promise(resolve => { timerRef.current = setTimeout(resolve, 600) })
      Promise.all([client.request({ type, game: snapshot, botSymbol: 'O', difficulty }), pause])
        .then(([res]) => {
          if (!live || res.stale || res.move === null || res.move === undefined) return
          setGame(g => (g === snapshot ? applyOne(g, res.move, 'O') || g : g))
        })
        .catch(err => console.error('Bot search failed', err))
      return () => { live = false; clearTimeout(timerRef.current); client.cancel() }
    }
    timerRef.current = setTimeout(() => {
      setGame(g => {
        if (g.status !== 'playing' || g.currentTurn !== 'O') return g
        const move = pickBotMove(type, g, 'O', difficulty)
        if (move === null || move === undefined) return g
        return applyOne(g, move, 'O') || g
      })
    }, 600)
    return () => clearTimeout(timerRef.current)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, type, difficulty])

  const reset = () => {
    clearTimeout(timerRef.current); setGame(makeInit()); setReadyFor(null)
    countedLevelRef.current = difficulty
    startedRef.current = false
  }
  const gated = isLocal && !!cfg.handoffGate && game.status === 'playing' && readyFor !== game.currentTurn
  const seatName = game.currentTurn === 'O' ? 'PLAYER 2' : 'PLAYER 1'

  const board = cfg.boardSize ? normalizeBoard(game.board, cfg.boardSize) : []
  const canMove = game.status === 'playing' && (isLocal || game.currentTurn === 'X')
  const focusable = canFocus(cfg)
  const focusOn = focusMode.on && focusable
  const seats = isLocal
    ? { X: { name: 'PLAYER 1' }, O: { name: 'PLAYER 2' } }
    : { X: { name: localName() }, O: { name: 'CPU' } }

  // The board and its status line: in the card, or split between the focus
  // stage (board) and its footer (status, PLAY AGAIN).
  const boardEl = gated ? (
    <HandoffGate name={seatName} onReady={() => setReadyFor(game.currentTurn)} />
  ) : (
    <cfg.BoardComponent
      board={board}
      onMove={handleHumanMove}
      disabled={!canMove}
      winningLine={game.winningLine || []}
      currentTurn={game.currentTurn}
      lastMove={game.lastMove ?? null}
      {...(isLocal && type === 'mancala' ? { mySymbol: game.currentTurn, accent: game.currentTurn === 'X' ? 'p1' : 'p2', hotseat: true, players: seats } : {})}
      {...(cfg.boardProps ? cfg.boardProps(game) : {})}
    />
  )
  const statusEl = (
    <GameStatus
      status={game.status}
      winner={game.winner}
      currentTurn={game.currentTurn}
      mySymbol={isLocal ? null : 'X'}
      players={seats}
      extraTurn={!!game.extraTurn}
      onPlayAgain={game.status === 'finished' ? reset : null}
    />
  )

  return (
    <div ref={rootRef} className="scroll-mt-3 space-y-3">
      {levels.length > 1 && (
        <DifficultySlider
          levels={levels}
          value={difficulty}
          onChange={chooseDifficulty}
          note={formatLevelRecord(record[difficulty])
            ? <span aria-label={`your record ${describeLevelRecord(record[difficulty])}`}>YOU VS CPU · <span data-testid={`bot-record-${difficulty}`}>{formatLevelRecord(record[difficulty])}</span></span>
            : null}
        />
      )}
      {levels.length === 1 && formatLevelRecord(record[levels[0]]) && (
        <p data-testid={`bot-record-${levels[0]}`} className="font-pixel text-[8px] text-retro-dim text-center tracking-widest">
          YOU VS CPU · {formatLevelRecord(record[levels[0]])}
        </p>
      )}
      {focusOn ? (
        <FocusStage
          label={cfg.label}
          onExit={focusMode.exit}
          hud={(
            <div className="flex items-center gap-1.5">
              <FocusSeat symbol="X" name={seats.X.name} active={game.status === 'playing' && game.currentTurn === 'X'} isMe={!isLocal} />
              <FocusSeat symbol="O" name={seats.O.name} active={game.status === 'playing' && game.currentTurn === 'O'} />
            </div>
          )}
          footer={statusEl}
        >
          {boardEl}
        </FocusStage>
      ) : (
        <>
          <div className="flex items-center gap-2 [&>[data-seat-card]]:flex-1 [&>[data-seat-card]]:min-w-0">
            {isLocal ? (
              <>
                <PlayerCard compact name="PLAYER 1" symbol="X" isActive={game.status === 'playing' && game.currentTurn === 'X'} isMe={false} />
                <PlayerCard compact name="PLAYER 2" symbol="O" isActive={game.status === 'playing' && game.currentTurn === 'O'} isMe={false} />
              </>
            ) : (
              <>
                <PlayerCard compact name={localName()} symbol="X" isActive={canMove} isMe />
                <PlayerCard compact name="CPU" symbol="O" isActive={game.status === 'playing' && game.currentTurn === 'O'} isMe={false} />
              </>
            )}
            {focusable && <HeaderFocusButton onClick={focusMode.enter} />}
          </div>
          {boardEl}
          {statusEl}
        </>
      )}
    </div>
  )
}
