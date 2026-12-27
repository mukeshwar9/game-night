import { cn } from '@/lib/utils'
import BottomSheet from './BottomSheet'
import { cardName, isNewGame } from '../lib/games'
import { CloseButton } from './ui/icon-button'
import Button from './ui/button'

// Pre-start "choose a mode" step for games that have variants (e.g. Tic Tac Toe
// → Classic / Ultimate, Connect Four → Classic / Pop Out). `base` is the base
// registry entry; `variants` are its variant entries (those with `variantOf`).
// Runs on the shared BottomSheet primitive (M-73).
export default function VariantChooser({ base, variants, onPick, onClose }) {
  const Icon = base.Icon
  const options = [
            { type: base.type, name: base.classicLabel || 'CLASSIC', blurb: base.classicBlurb || `The original ${base.label}.` },
    ...variants.map(v => ({ type: v.type, name: v.variantLabel || v.label, blurb: v.variantBlurb || v.desc, isNew: isNewGame(v) })),
  ]

  return (
    <BottomSheet glass onClose={onClose} ariaLabel={`${cardName(base)} — pick a mode`} className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 text-retro-cta flex items-center justify-center">{Icon && <Icon />}</span>
          <p className="font-pixel text-[10px] text-retro-text tracking-widest">{cardName(base)} — PICK A MODE</p>
        </div>
        <CloseButton onClick={onClose} />
      </div>

      <div className="space-y-2">
        {options.map((o, i) => (
          <Button
            key={o.type}
            kind="second"
            onClick={() => onPick(o.type)}
            className={cn('w-full flex-col items-stretch gap-0 p-3 text-left', i > 0 && 'border-retro-cta')}
          >
            <div className="flex items-center justify-between">
              <span className={cn('font-pixel text-[11px]', i === 0 ? 'text-retro-text' : 'text-retro-cta text-glow-cta')}>
                {o.name}
              </span>
              {o.isNew && <span className="font-pixel text-[8px] text-retro-cta/70 tracking-wider">NEW</span>}
            </div>
            <p className="font-mono text-[11px] tracking-normal text-retro-dim mt-1 leading-snug">{o.blurb}</p>
          </Button>
        ))}
      </div>
    </BottomSheet>
  )
}
