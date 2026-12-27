import { cn } from '@/lib/utils'

/** The shared text box, 44 px tall; `aria-invalid` draws it in the danger colour. */
export default function TextBox({ className, ref, ...props }) {
  return (
    <input
      ref={ref}
      type="text"
      {...props}
      className={cn(
        'min-h-11 w-full rounded border-2 border-retro-edge bg-retro-card px-3 font-pixel text-xs text-retro-text placeholder-retro-dim transition-colors focus:border-retro-p1 focus:outline-none disabled:opacity-50 aria-[invalid=true]:border-retro-danger',
        className,
      )}
    />
  )
}
