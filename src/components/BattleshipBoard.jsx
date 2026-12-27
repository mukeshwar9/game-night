import { cn } from '@/lib/utils'
import { useEffect, useState } from 'react'
import { joinLabel } from '../lib/a11yLabels'
import ZoomViewport from './ZoomViewport'

// One 10×10 grid, reused for both views:
//  - YOUR WATERS: fleetCells set → ships visible; incoming shots land here.
//  - TARGETING: fleetCells null → pure fog; your outgoing shots land here.
// Purely presentational — the page computes every cell's meaning.

const ROWS = Array.from({ length: 10 }, (_, i) => i)

// Miss marker fades in on the cell that just became the last shot; hits/sinks
// get the shared `place-pop` keyframe instead (applied via inline style below).
// FadeIn mounts fresh each time it becomes the last miss (React remounts on
// the isLast->false->true edge below), so its "hidden" state is the initial
// render, not a setState call inside the effect.
function FadeIn({ children }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setVisible(true))
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <span className={cn('transition-opacity duration-300', visible ? 'opacity-100' : 'opacity-0')}>
      {children}
    </span>
  )
}

function ShotGlyph({ result, isLast }) {
  const isMiss = result === 'miss'
  const isSunk = result && result.startsWith('sunk:')
  const glyph = isSunk ? '★' : result === 'hit' ? '✕' : isMiss ? '·' : ''
  return isLast && isMiss ? <FadeIn key="fade">{glyph}</FadeIn> : <span>{glyph}</span>
}

// seg -> one stretch of the hull's edge: the cap's rounding and a border on
// every side the hull does not continue past.
const HULL_CLASS = {
  'start-h': 'rounded-l-full border-y-2 border-l-2',
  'mid-h': 'rounded-none border-y-2',
  'end-h': 'rounded-r-full border-y-2 border-r-2',
  'start-v': 'rounded-t-full border-x-2 border-t-2',
  'mid-v': 'rounded-none border-x-2',
  'end-v': 'rounded-b-full border-x-2 border-b-2',
}

// Carries fill and edge over the 2px grid gap to the next cell, so the hull
// reads as one shape. The fill is inherited: a hull cell is plain, hit or sunk.
// Offsets count from inside the border.
const BRIDGE_H = 'relative after:absolute after:pointer-events-none after:bg-inherit after:border-retro-structure after:border-y-2 after:-inset-y-[2px] after:-right-[2px] after:w-[2px]'
const BRIDGE_V = 'relative after:absolute after:pointer-events-none after:bg-inherit after:border-retro-structure after:border-x-2 after:-inset-x-[2px] after:-bottom-[2px] after:h-[2px]'
const BRIDGE_CLASS = {
  'start-h': BRIDGE_H,
  'mid-h': BRIDGE_H,
  'end-h': '',
  'start-v': BRIDGE_V,
  'mid-v': BRIDGE_V,
  'end-v': '',
}

export default function BattleshipBoard({
  shots = {},          // { [cell]: 'miss' | 'hit' | 'sunk:<ship>' }
  fleetCells = null,   // Map<cellIndex, { shipIdx, seg }> for hull rendering, or null for fog view
  lastCell = null,
  onCell,
  disabled = false,
  accent = 'p1',       // hit-marker accent: shooter's color
  preview = null,      // { cells: number[], valid: boolean } | null — hover placement preview
  onHoverCell,         // (cellOrNull) => void — placement-phase hover only
  zoomable = false,    // drag / pinch / + zoom (the firing grid)
}) {
  const accentText = accent === 'p1' ? 'text-retro-p1' : 'text-retro-p2'
  const accentBg = accent === 'p1' ? 'bg-retro-tint-p1' : 'bg-retro-tint-p2'
  const previewCells = preview?.cells ?? null
  const previewValid = preview?.valid ?? false

  return (
    <ZoomViewport enabled={zoomable} label="Targeting grid">
    <div
      className="w-full"
      onMouseLeave={() => onHoverCell?.(null)}
    >
      {/* Column labels */}
      <div className="grid grid-cols-[16px_repeat(10,minmax(0,1fr))] sm:grid-cols-[20px_repeat(10,minmax(0,1fr))] gap-[2px] mb-0.5">
        <span />
        {ROWS.map(c => (
          <span key={`c${c}`} className="font-pixel text-[9px] sm:text-[10px] text-retro-dim text-center">{c + 1}</span>
        ))}
      </div>
      {ROWS.map(r => (
        <div key={r} className="grid grid-cols-[16px_repeat(10,minmax(0,1fr))] sm:grid-cols-[20px_repeat(10,minmax(0,1fr))] gap-[2px] mb-[2px] items-center">
          <span className="font-pixel text-[9px] sm:text-[10px] text-retro-dim text-center">
            {'ABCDEFGHIJ'[r]}
          </span>
          {ROWS.map(c => {
            const cell = r * 10 + c
            const result = shots[cell]
            const isHit = result === 'hit' || (result && result.startsWith('sunk:'))
            const isSunk = result && result.startsWith('sunk:')
            const seg = fleetCells?.get ? fleetCells.get(cell) : undefined
            const shipIdx = seg?.shipIdx
            const isShip = shipIdx != null
            const isLast = cell === lastCell
            const inPreview = !!previewCells && previewCells.includes(cell)

            const hullShapeClass = isShip ? cn('border-retro-structure', HULL_CLASS[seg.seg], BRIDGE_CLASS[seg.seg]) : ''
            // Some themes put a ledge under every bg-retro-surface. A hull's hit
            // cells would stand out by it, and one right above a hull would
            // double its top edge.
            const noLedge = isShip || !!fleetCells?.has(cell + 10)
            const hullColorClass = shipIdx % 2 === 0 ? 'bg-retro-structure' : 'bg-retro-structure/70'

            return (
              <button
                key={cell}
                onClick={() => !disabled && onCell?.(cell)}
                onMouseEnter={() => onHoverCell?.(cell)}
                disabled={disabled}
                data-testid={`bs-cell-${'ABCDEFGHIJ'[r]}${c + 1}`}
                aria-label={joinLabel(
                  // Battleship's own convention: row letter + column number.
                  `${'ABCDEFGHIJ'[r]}${c + 1}`,
                  isSunk ? 'sunk' : isHit ? 'hit' : result === 'miss' ? 'miss' : isShip ? 'your ship' : 'open',
                  isHit && isShip && 'your ship',
                  inPreview && !result && (previewValid ? 'placement fits' : 'placement blocked'),
                  isLast && 'last shot',
                )}
                style={isLast && isHit ? { animation: 'place-pop 0.2s ease-out' } : undefined}
                className={cn(
                  'aspect-square flex items-center justify-center font-pixel text-[10px] sm:text-xs select-none transition-colors',
                  isShip ? hullShapeClass : 'rounded-[2px]',
                  noLedge && '!shadow-none',
                  isSunk
                    ? cn(accentBg, accentText)
                    : isHit
                      ? cn('bg-retro-surface', accentText)
                      : result === 'miss'
                        ? 'bg-retro-deep text-retro-dim'
                        : isShip
                          ? hullColorClass
                          : cn('bg-retro-surface', !inPreview && 'hover:bg-retro-border/40'),
                  inPreview && !result && (
                    previewValid
                      ? 'bg-retro-win/30 ring-1 ring-inset ring-retro-win'
                      : 'bg-retro-danger/30 ring-1 ring-inset ring-retro-danger'
                  ),
                  isLast && 'ring-1 ring-retro-cta',
                  // Outside the cell, the bridge would cover one side of the ring.
                  isLast && isShip && 'ring-inset',
                  !disabled && onCell && !result && !isShip && 'cursor-crosshair',
                )}
              >
                <ShotGlyph result={result} isLast={isLast} />
              </button>
            )
          })}
        </div>
      ))}
    </div>
    </ZoomViewport>
  )
}
