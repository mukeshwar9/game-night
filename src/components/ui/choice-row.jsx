import { cva } from 'class-variance-authority'
import { cn } from '@/lib/utils'

// The picked choice gains a fill and a second line inside its outline, so it
// still reads without colour; the ring adds that line without moving anything.
const choiceVariants = cva(
  'min-h-11 rounded border px-3 font-pixel text-[9px] transition press-card disabled:cursor-default disabled:opacity-50',
  {
    variants: {
      selected: {
        true: 'border-retro-cta bg-retro-tint-cta text-retro-cta ring-1 ring-inset ring-retro-cta',
        false: 'border-retro-edge text-retro-dim hover:border-retro-cta hover:text-retro-text',
      },
    },
    defaultVariants: { selected: false },
  },
)

// The state each role announces; a plain button is a toggle.
const STATE_ATTRIBUTE = { radio: 'aria-checked', tab: 'aria-selected' }

/** One option of a set, 44 px tall. */
export default function ChoiceRow({ selected, role, className, ref, ...props }) {
  const state = { [STATE_ATTRIBUTE[role] ?? 'aria-pressed']: selected }
  return <button ref={ref} type="button" role={role} {...state} {...props} className={cn(choiceVariants({ selected }), className)} />
}
