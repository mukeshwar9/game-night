import { cn } from '@/lib/utils'

/** Groups what belongs together. It is not tappable, so it has no ledge (`.ui-panel`, index.css). */
export default function Panel({ as: Tag = 'div', className, ...props }) {
  return <Tag {...props} className={cn('ui-panel rounded border border-retro-border bg-retro-card p-3', className)} />
}
