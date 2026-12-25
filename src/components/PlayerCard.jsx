import { cn } from '@/lib/utils'
import Avatar from './Avatar'
import PixelDots from './loading/PixelDots'

export default function PlayerCard({ name, symbol, isActive, isMe, score, online, away = false, avatar, popIn = false, arriving = false, compact = false }) {
  const isX = symbol === 'X'
  // Empty O seat pre-game (no name, no avatar) — an inviting open slot,
  // not an error state. X is always filled (creator), so this only ever
  // applies to O while waiting for an opponent.
  const isOpenSeat = !name && !avatar

  if (isOpenSeat) {
    return (
      <div data-seat-card={symbol} className="flex items-center gap-2.5 px-3 py-2.5 border-2 border-dashed border-retro-border rounded">
        <div className="seat-breathe w-9 h-9 flex items-center justify-center rounded flex-shrink-0 border border-dashed border-retro-border">
          <span className="font-pixel text-base text-retro-dim">?</span>
        </div>
        <div className="text-left min-w-0 flex-1">
          <p className="font-mono text-sm text-retro-dim truncate">{arriving ? 'ON THE WAY' : 'SAVING THIS SEAT'}</p>
          <p className="font-mono text-[10px] text-retro-dim mt-0.5 truncate">{arriving ? 'someone has your link' : 'for a friend'}</p>
        </div>
      </div>
    )
  }

  // data-seat-card: reactions and chat lines float from this card
  // (ReactionFloats.jsx).
  return (
    <div data-seat-card={symbol} className={cn(
      'flex items-center border-2 rounded transition duration-200',
      compact ? 'gap-2 px-2 py-1' : 'gap-2.5 px-3 py-2.5',
      popIn && 'seat-pop',
      isActive
        ? isX
          ? 'border-retro-p1 bg-retro-tint-p1/60 shadow-neon-p1'
          : 'border-retro-p2 bg-retro-tint-p2/60 shadow-neon-p2'
        : 'border-retro-border bg-retro-card',
    )}>
      {/* Avatar (or symbol fallback) with role chip + presence dot */}
      <div className="relative flex-shrink-0">
        {avatar ? (
          <Avatar id={avatar} size={compact ? 28 : 36} />
        ) : (
          <span className={cn(
            'font-pixel flex items-center justify-center rounded',
            compact ? 'text-xs w-7 h-7' : 'text-base w-9 h-9',
            isX
              ? 'text-retro-p1 bg-retro-tint-p1 text-glow-p1'
              : 'text-retro-p2 bg-retro-tint-p2 text-glow-p2',
          )}>
            {symbol}
          </span>
        )}
        {avatar && (
          <span className={cn(
            'absolute -bottom-1 -left-1 w-4 h-4 rounded-sm flex items-center justify-center font-pixel text-[8px] border border-retro-bg',
            isX ? 'bg-retro-p1 text-retro-bg' : 'bg-retro-p2 text-retro-bg',
          )}>
            {symbol}
          </span>
        )}
        {online !== undefined && (
          <div
            className={cn(
              'absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full border border-retro-bg',
              online
                ? 'bg-retro-win shadow-glow-dot'
                : away ? 'bg-retro-cta' : 'bg-retro-dim',
            )}
            title={online ? 'Online' : away ? 'Stepped away' : 'Offline'}
          />
        )}
      </div>

      <div className="text-left min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className={cn(
            'font-mono text-sm truncate',
            isActive ? 'text-retro-text' : 'text-retro-dim',
          )}>
            {name || '···'}
          </p>
          {score > 0 && (
            <span className={cn(
              'font-pixel text-xs flex-shrink-0',
              isX ? 'text-retro-p1' : 'text-retro-p2',
            )}>
              {score}
            </span>
          )}
        </div>
        {/* Thinking dots sit under the name, not beside it: on a narrow card
            they used to squeeze 'PLAYER 1' down to 'PLAY…'. */}
        {(isMe || isActive) && (
          <div className="flex items-center gap-2 mt-0.5 min-h-[15px]">
            {isMe && <p className="text-[10px] text-retro-dim font-mono">YOU</p>}
            {isActive && <PixelDots size="sm" tone={isX ? 'p1' : 'p2'} className="flex-shrink-0" />}
          </div>
        )}
      </div>
    </div>
  )
}
