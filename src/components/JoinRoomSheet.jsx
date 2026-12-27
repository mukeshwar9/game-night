import BottomSheet from './BottomSheet'
import Button from './ui/button'
import TextBox from './ui/text-box'

export default function JoinRoomSheet({ code, onChange, onJoin, onClose, error = null, busy = false }) {
  return (
    <BottomSheet glass keyboardSafe onClose={onClose} ariaLabel="Join a game room" className="space-y-4">
      <div>
        <p className="font-pixel text-[11px] text-retro-cta tracking-widest">JOIN A ROOM</p>
        <p className="font-mono text-xs text-retro-dim mt-1">Enter the six-character code your friend shared.</p>
      </div>
      <label className="block">
        <span className="font-pixel text-[9px] text-retro-dim tracking-wider">ROOM CODE</span>
        <TextBox
          autoFocus
          value={code}
          onChange={e => onChange(e.target.value.toUpperCase())}
          onKeyDown={e => e.key === 'Enter' && onJoin()}
          maxLength={6}
          placeholder="ABC123"
          aria-invalid={!!error}
          aria-describedby={error ? 'join-code-error' : undefined}
          autoCapitalize="characters"
          autoComplete="off"
          className="mt-1 font-mono text-base tracking-[0.3em] text-retro-p1"
        />
      </label>
      {error && <p id="join-code-error" role="alert" className="font-pixel text-[9px] text-retro-danger tracking-wider leading-relaxed -mt-2">{error}</p>}
      <Button only onClick={onJoin} busy={busy} busyLabel="CHECKING…">
        JOIN ROOM
      </Button>
    </BottomSheet>
  )
}
