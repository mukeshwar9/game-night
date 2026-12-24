import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { ResultRoomContext } from '@/lib/resultRoomContext'
import { setResultCardHeight } from '@/lib/shellBridge'

const SEEN_KEY = 'gn.result-seen'

/** True once per finish: a reload of a finished room shows the card at rest. */
function firstSight(id) {
  if (!id) return true
  try { return sessionStorage.getItem(SEEN_KEY) !== id } catch { return true }
}

// The end of a round or match, as one card docked at the bottom of the screen
// (above the party footer): who won, one score from the reader's side, the next
// round, then everything else in one quiet row. It is always in reach without
// scrolling, whatever the game's page looks like. Presentation only; GameStatus
// decides the copy and the actions, and the room supplies the line in waiting.
//
// Motion: the card rises, then the score lands. The winner's burst is
// WinEffect's, once, over the top. `finishId` marks a finish as seen.
export default function ResultCard({ tone, title, subtitle, score, note, extra, primary, actions, finishId = null }) {
  const cardRef = useRef(null)
  const spacerRef = useRef(null)
  const [height, setHeight] = useState(0)
  const [enter] = useState(() => firstSight(finishId))
  // The card docks over the winner-stays line under the game, so it names it.
  const upNext = useContext(ResultRoomContext)?.upNext

  useEffect(() => {
    if (!finishId) return
    try { sessionStorage.setItem(SEEN_KEY, finishId) } catch { /* private mode: the card just rises again */ }
  }, [finishId])

  // The card is fixed, so it covers the bottom of the page. The in-flow spacer
  // takes its height, and Game.jsx and NightPanel read the published value.
  // Published before paint, so the lines NightPanel hands to the card never show twice.
  useLayoutEffect(() => {
    const card = cardRef.current
    if (!card) return undefined
    const measure = () => {
      setHeight(card.offsetHeight)
      setResultCardHeight(card.offsetHeight)
    }
    measure()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(card)
    return () => {
      ro?.disconnect()
      setResultCardHeight(0)
    }
  }, [])
  // Keep the end of the board in view above the card.
  useEffect(() => {
    if (height) spacerRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [height])

  return (
    <>
      <div ref={spacerRef} aria-hidden="true" style={{ height }} />
      <div
        className="fixed inset-x-0 bottom-[var(--shell-bottom,0px)] z-40 flex justify-center pointer-events-none
          px-2 pt-2 pb-[max(0.5rem,calc(env(safe-area-inset-bottom)_-_var(--shell-bottom,0px)))]"
        ref={cardRef}
      >
        <section
          aria-label="Result"
          data-testid="result-card"
          className={cn(
            'result-card pointer-events-auto w-full max-w-md rounded-lg border-2 bg-retro-card p-3 text-center shadow-lg',
            tone === 'win' ? 'border-retro-win' : 'border-retro-border',
            enter && 'result-card-in',
          )}
        >
          <div className="result-card-copy space-y-1.5">
            <p className={cn('font-pixel text-base leading-snug [overflow-wrap:anywhere]', tone === 'win' ? 'text-retro-win' : 'text-retro-text')}>
              {title}
            </p>
            {subtitle && <p className="font-pixel text-[9px] tracking-widest text-retro-dim">{subtitle}</p>}
            {score && (
              <p data-testid="series-line" className={cn('font-pixel text-[10px] tracking-wider text-retro-text', enter && 'result-score-in')}>
                {score}
              </p>
            )}
            {note && <p data-testid="result-positive" className="font-mono text-xs text-retro-dim">{note}</p>}
            {upNext && (
              <p data-testid="up-next" className="font-mono text-xs text-retro-text">
                <span className="block font-pixel text-[9px] text-retro-dim tracking-wider">WINNER STAYS · UP NEXT</span>
                {upNext}
              </p>
            )}
            {extra}
          </div>
          <div className="result-card-actions mt-3 space-y-2">
            {primary}
            <div className="flex gap-2 [&>*]:flex-1 [&>*]:min-w-0 empty:hidden">{actions}</div>
          </div>
        </section>
      </div>
    </>
  )
}

/** One button of the card's quiet row. */
export function ResultAction({ className, children, ...props }) {
  return (
    <button
      type="button"
      className={cn(
        'min-h-11 px-1.5 py-2 border-2 border-retro-border rounded font-pixel text-[9px] leading-tight text-retro-text',
        'transition press disabled:opacity-50 hover:border-retro-cta/50',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}
