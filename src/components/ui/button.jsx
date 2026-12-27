import { cn } from '@/lib/utils'
import { buttonVariants } from './button-variants'

/**
 * The shared button. `busy` comes from the caller's useBusy() flag: the button
 * turns off and shows `busyLabel`. `as` renders a link with the same look.
 */
export default function Button({ as: Tag = 'button', kind, only, busy = false, busyLabel, disabled, className, children, ...props }) {
  const native = Tag === 'button' ? { type: 'button', disabled: disabled || busy, 'aria-busy': busy || undefined } : {}
  return (
    <Tag {...native} {...props} className={cn(buttonVariants({ kind, only }), className)}>
      {busy && busyLabel ? busyLabel : children}
    </Tag>
  )
}
