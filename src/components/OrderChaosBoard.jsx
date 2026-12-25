import { useState } from 'react'
import { cn } from '@/lib/utils'
import { OC_SIZE } from '../lib/orderChaosLogic'
import { cellLabel } from '../lib/a11yLabels'
import './winMark.css'

export default function OrderChaosBoard({ board, onMove, disabled, winningLine = [], currentTurn, lastMove = null }) {
  const [selectedLetter, setSelectedLetter] = useState('X')

  const cells = []
  for (let i = 0; i < board.length; i++) {
    const row = Math.floor(i / OC_SIZE)
    const col = i % OC_SIZE
    const letter = board[i]
    const isOccupied = letter !== ''
    const isClickable = !disabled && !isOccupied
    const isWin = winningLine.includes(i)

    cells.push(
      <button
        key={i}
        data-testid={`oc-cell-${row}-${col}`}
        aria-label={cellLabel({
          row, col, occupant: letter,
          extra: [isWin && 'winning line', !isWin && i === lastMove && 'last move'],
        })}
        disabled={!isClickable}
        onClick={() => isClickable && onMove({ index: i, letter: selectedLetter })}
        className={cn(
          'aspect-square flex items-center justify-center',
          'border border-retro-border/60 rounded-sm',
          'transition duration-100',
          isOccupied && 'bg-retro-structure/10',
          isWin && 'bg-retro-text',
          // M-47: persistent marker on the most recently placed letter
          !isWin && i === lastMove && 'ring-2 ring-inset ring-retro-cta/70',
          isClickable
            ? currentTurn === 'X'
              ? 'hover:bg-retro-p1/10 hover:border-retro-p1/40 cursor-pointer'
              : 'hover:bg-retro-p2/10 hover:border-retro-p2/40 cursor-pointer'
            : 'cursor-default',
        )}
      >
        {isOccupied && (
          <span
            className={cn(
              'font-pixel text-[11px] leading-none',
              isWin ? 'text-retro-bg' : 'text-retro-text',
              !isWin && winningLine.length > 0 && 'win-faded',
            )}
          >
            {letter}
          </span>
        )}
      </button>
    )
  }

  return (
    <div className="w-full max-w-sm mx-auto">
      <div className="relative">
        <div
          className={cn(
            'bg-retro-surface border-2 border-retro-border rounded p-3 transition duration-200',
            disabled && 'board-idle',
          )}
        >
          <div
            className="w-full"
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${OC_SIZE}, minmax(0, 1fr))`,
              gap: '3px',
            }}
          >
            {cells}
          </div>
        </div>

        {/* Persistent armed-letter badge, anchored to the board's corner */}
        <div
          className={cn(
            'absolute -top-3 right-2 w-7 h-7 flex items-center justify-center rounded-full border-2 bg-retro-card font-pixel text-[11px]',
            selectedLetter === 'X'
              ? 'border-retro-p1 text-retro-p1 shadow-neon-p1'
              : 'border-retro-p2 text-retro-p2 shadow-neon-p2',
          )}
          role="img"
          aria-label={`Armed letter ${selectedLetter}`}
        >
          {selectedLetter}
        </div>
      </div>

      {/* Letter picker — both seats may place either X or O; anchored tight against the board edge */}
      <div className="mt-1.5 flex items-center justify-center gap-3">
        {['X', 'O'].map(l => (
          <button
            key={l}
            data-testid={`pick-letter-${l}`}
            aria-label={`Place ${l}`}
            aria-pressed={selectedLetter === l}
            disabled={disabled}
            onClick={() => !disabled && setSelectedLetter(l)}
            className={cn(
              'w-11 h-11 flex items-center justify-center',
              'font-pixel text-[11px] rounded border-2',
              'transition duration-100',
              !disabled && 'press',
              selectedLetter === l
                ? l === 'X'
                  ? 'border-retro-p1 text-retro-p1 shadow-neon-p1'
                  : 'border-retro-p2 text-retro-p2 shadow-neon-p2'
                : 'border-retro-border text-retro-dim hover:border-retro-cta/50',
              disabled && 'opacity-50 cursor-default',
            )}
          >
            {l}
          </button>
        ))}
      </div>

      {/* Role hint */}
      <div className="mt-2 flex items-center justify-center gap-3 font-pixel text-[9px]">
        <span className="text-retro-p1 text-glow-p1">X = ORDER</span>
        <span className="text-retro-dim">vs</span>
        <span className="text-retro-p2 text-glow-p2">CHAOS = O</span>
      </div>
    </div>
  )
}
