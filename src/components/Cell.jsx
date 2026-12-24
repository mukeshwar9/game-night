import { cn } from '@/lib/utils'
import { cellLabel } from '../lib/a11yLabels'
import './winMark.css'

export default function Cell({ value, index, onClick, isWinning, isFaded, disabled, isLastMove, row, col }) {
  const isEmpty = !value
  const ariaLabel = cellLabel({
    row, col, index, occupant: value,
    extra: [isWinning && 'winning line', !isWinning && isLastMove && 'last move'],
  })

  return (
    <button
      onClick={() => isEmpty && !disabled && onClick(index)}
      disabled={!isEmpty || disabled}
      aria-label={ariaLabel}
      className={cn(
        'aspect-square flex items-center justify-center font-pixel text-2xl sm:text-3xl',
        'border-2 rounded transition duration-100 select-none outline-none',
        'focus-visible:ring-2 focus-visible:ring-retro-p1 focus-visible:ring-offset-2 focus-visible:ring-offset-retro-bg',
        isWinning
          ? 'bg-retro-win/20 border-retro-text border-[6px] scale-105'
          : 'bg-retro-card border-retro-border',
        // M-47: persistent marker on the most recently played cell, so a
        // returning player can re-orient without re-scanning the whole board.
        !isWinning && isLastMove && 'ring-2 ring-inset ring-retro-cta/70',
        isEmpty && !disabled
          ? 'hover:bg-retro-surface hover:border-retro-p1/40 cursor-pointer press'
          : 'cursor-default',
        disabled && 'board-idle',
        value === 'X' && 'text-retro-p1 text-glow-p1',
        value === 'O' && 'text-retro-p2 text-glow-p2',
      )}
    >
      {/* span mounts only when filled, so the pop plays once on placement */}
      {value && <span className={cn(isFaded && 'win-faded')} style={{ animation: 'place-pop 0.2s ease-out', display: 'inline-block' }}>{value}</span>}
    </button>
  )
}
