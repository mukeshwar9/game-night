import Avatar from './Avatar'
import useOwnAvatar from '../hooks/useOwnAvatar'

// Offered in the room to a guest who has just joined from an invite: the invite
// screen asks only for a name, so the look is picked here, or later in Settings.
export default function LookOffer({ onPick, onDismiss }) {
  const avatar = useOwnAvatar()
  return (
    <div data-testid="look-offer" className="w-full max-w-sm mx-auto flex items-center gap-2 border-2 border-retro-border bg-retro-card rounded p-2">
      <Avatar id={avatar} size={32} />
      <button
        type="button"
        onClick={onPick}
        className="min-w-0 flex-1 min-h-11 rounded bg-retro-cta text-retro-bg font-pixel text-[10px] tracking-widest hover:shadow-neon-cta transition press"
      >
        PICK YOUR LOOK
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Keep this look"
        className="shrink-0 min-h-11 min-w-11 rounded font-mono text-base text-retro-dim hover:text-retro-text transition press"
      >
        ×
      </button>
    </div>
  )
}
