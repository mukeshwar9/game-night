import { cva } from 'class-variance-authority'
import BackChevron from '../BackChevron'
import { cn } from '@/lib/utils'

const iconButtonVariants = cva(
  'inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded font-pixel text-[11px] transition press disabled:cursor-default disabled:opacity-40',
  {
    variants: {
      kind: {
        quiet: 'text-retro-dim hover:text-retro-text',
        accent: 'text-retro-cta',
        second: 'border border-retro-edge text-retro-dim hover:border-retro-cta hover:text-retro-text',
      },
    },
    defaultVariants: { kind: 'quiet' },
  },
)

/** A 44 px square button that shows a mark; `label` is what it is called. */
export default function IconButton({ as: Tag = 'button', kind, label, className, ...props }) {
  const native = Tag === 'button' ? { type: 'button' } : {}
  return <Tag {...native} aria-label={label} {...props} className={cn(iconButtonVariants({ kind }), className)} />
}

/** The cross every sheet closes with. */
export function CloseButton({ label = 'Close', className, ...props }) {
  return <IconButton label={label} className={cn('-m-2', className)} {...props}>✕</IconButton>
}

/** Back: a button, or a link with `as={Link}` and `to`. */
export function BackButton({ label = 'Back', className, ...props }) {
  return (
    <IconButton label={label} kind="accent" className={cn('-ml-2', className)} {...props}>
      <BackChevron />
    </IconButton>
  )
}
