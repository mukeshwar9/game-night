import { cva } from 'class-variance-authority'

// `bg-retro-cta` stays on the main kind: the theme material rules (index.css,
// phone.css) and the press tick (lib/pressFeedback.js) key on it.
export const buttonVariants = cva(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded px-4 text-center font-pixel tracking-wider transition press disabled:cursor-default disabled:opacity-50',
  {
    variants: {
      kind: {
        main: 'ui-btn-main bg-retro-cta text-retro-bg [&:where(:not(:disabled))]:hover:shadow-neon-cta',
        second: 'border border-retro-edge bg-retro-card text-retro-text hover:border-retro-cta',
        quiet: 'text-retro-dim hover:text-retro-text',
        danger: 'border-2 border-retro-danger bg-retro-tint-danger text-retro-danger',
      },
      // The only action of its view is taller and takes the whole row.
      only: { true: 'min-h-[52px] w-full text-xs', false: 'text-[10px]' },
    },
    defaultVariants: { kind: 'main', only: false },
  },
)

// For a dead end's own link or button (components/DeadEnd.jsx `primary`).
export const deadEndPrimaryClass = buttonVariants({ only: true })
