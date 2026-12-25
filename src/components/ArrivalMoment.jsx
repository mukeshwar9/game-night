import { toast } from 'sonner'
import { arrivalCopy } from '../lib/arrivalLogic'
import useBusy from '../hooks/useBusy'
import Avatar from './Avatar'

// "SLEEPY PICKLE IS HERE!" and the 3·2·1 before a duel's first move. Driven by
// the room's `startsAt` server timestamp (useArrival), so both players see the
// same number. Taps pass through it: moves wait for the countdown in Game.jsx,
// and this announces why. In a party the pair came straight from picking the
// game, so the card shows both faces and `onSwapStarter` offers CHANGE WHO
// STARTS, the one choice the old set-up screen held. A fixed layer, so the board does not shift and
// the focus stage is covered too; reduced motion shows the numbers without the
// pop (the app-wide freeze).
export default function ArrivalMoment({ state, mySeat, players, currentTurn, party = false, onSwapStarter = null }) {
  const [busy, run] = useBusy()
  if (!state) return null
  const { title, sub } = arrivalCopy({ mySeat, players, currentTurn, party })
  const swap = () => run(onSwapStarter, () => toast.error("COULDN'T CHANGE WHO STARTS — TRY AGAIN"))
  return (
    <div
      data-testid="arrival-moment"
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[55] flex flex-col items-center justify-center gap-3 px-6 pointer-events-none bg-retro-bg/70"
    >
      {(state.showBanner || party) && (
        <div className="seat-pop max-w-full rounded border-2 border-retro-cta bg-retro-card px-4 py-3 text-center shadow-neon-cta">
          {party && (
            <div className="mb-2 flex items-center justify-center gap-3" aria-hidden="true">
              <Avatar id={players?.X?.avatar} size={44} />
              <span className="font-pixel text-[10px] text-retro-dim">VS</span>
              <Avatar id={players?.O?.avatar} size={44} />
            </div>
          )}
          <p data-testid="arrival-title" className="font-pixel text-[12px] text-retro-cta text-glow-cta tracking-wider break-words">{title}</p>
          <p className="mt-1.5 font-pixel text-[8px] tracking-wider text-retro-dim">{sub}</p>
        </div>
      )}
      <span
        key={state.count}
        data-testid="arrival-count"
        aria-label={`Starting in ${state.count}`}
        className="arrival-count font-pixel text-[56px] leading-none text-retro-text text-glow-cta"
      >
        {state.count}
      </span>
      {onSwapStarter && (
        <button
          type="button"
          onClick={swap}
          disabled={busy}
          className="pointer-events-auto min-h-11 px-4 rounded border-2 border-retro-border bg-retro-card font-pixel text-[9px] tracking-wider text-retro-text press disabled:opacity-50"
        >
          {busy ? 'CHANGING…' : 'CHANGE WHO STARTS'}
        </button>
      )}
    </div>
  )
}
