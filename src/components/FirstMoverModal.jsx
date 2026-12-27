import { useState } from 'react'
import useBusy from '../hooks/useBusy'
import BottomSheet from './BottomSheet'
import Button from './ui/button'
import ChoiceRow from './ui/choice-row'

export default function FirstMoverModal({ players, defaultValue = 'X', title = 'WHO GOES FIRST', onConfirm, onCancel }) {
  const [goesFirst, setGoesFirst] = useState(
    defaultValue === 'O' || defaultValue === 'random' ? defaultValue : 'X',
  )
  const [busy, run] = useBusy()

  const nameX = (players?.X?.name || 'PLAYER 1').toUpperCase()
  const nameO = (players?.O?.name || 'PLAYER 2').toUpperCase()

  return (
    <BottomSheet glass
      centered
      onClose={() => { if (!busy) onCancel() }}
      onBack={onCancel}
      ariaLabel={title}
      layerClassName="z-[70]"
      className="border-retro-cta/60 text-center space-y-4"
    >
      <p className="font-pixel text-[11px] text-retro-cta text-glow-cta tracking-widest">{title}</p>
      <div className="flex flex-col gap-2" role="radiogroup" aria-label="Who goes first">
        {[
          { id: 'X', label: nameX },
          { id: 'O', label: nameO },
          { id: 'random', label: 'RANDOM' },
        ].map(opt => (
          <ChoiceRow
            key={opt.id}
            role="radio"
            selected={goesFirst === opt.id}
            disabled={busy}
            onClick={() => setGoesFirst(opt.id)}
            className="truncate"
          >
            {opt.label}
          </ChoiceRow>
        ))}
      </div>
      <div className="flex gap-2">
        <Button kind="second" onClick={onCancel} disabled={busy} className="flex-1">
          CANCEL
        </Button>
        <Button onClick={() => run(() => onConfirm(goesFirst))} busy={busy} busyLabel="STARTING…" className="flex-1">
          START
        </Button>
      </div>
    </BottomSheet>
  )
}
