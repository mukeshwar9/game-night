import { toast } from 'sonner'
import useBusy from '../hooks/useBusy'
import { cn } from '@/lib/utils'
import BottomSheet from './BottomSheet'
import Button from './ui/button'

// Full-screen confirm for a host action (kick, lock, transfer host, new
// night) — same danger-toned vocabulary as Game.jsx's LEAVE MATCH? confirm.
// The confirm button follows the useBusy convention: busy set synchronously,
// disabled while busy, an "…ING" label, a toast on failure; the dialog closes
// once the action resolves. A centred BottomSheet: it animates in and out,
// traps focus, and Escape or a backdrop tap close it unless busy. No history
// marker: the confirm stays out of the back stack, as before.
export default function ConfirmDialog({ title, message, confirmLabel, busyLabel, errorMsg, onConfirm, onClose, danger = true }) {
  const [busy, run] = useBusy()
  const confirm = () => run(async () => {
    await onConfirm()
    onClose()
  }, () => toast.error(errorMsg || `${confirmLabel} FAILED — CHECK CONNECTION`))

  return (
    <BottomSheet glass
      centered
      onClose={() => { if (!busy) onClose() }}
      history={false}
      ariaLabel={title}
      layerClassName="z-[70]"
      className={cn('text-center space-y-4', danger ? 'border-retro-danger/60' : 'border-retro-cta/60')}
    >
      <p className={cn(
        'font-pixel text-[11px] tracking-widest',
        danger ? 'text-retro-danger text-glow-danger' : 'text-retro-cta text-glow-cta',
      )}>{title}</p>
      {message && <p className="font-mono text-[11px] text-retro-dim leading-relaxed">{message}</p>}
      <div className="flex gap-2">
        <Button kind="second" onClick={onClose} disabled={busy} className="flex-1">
          CANCEL
        </Button>
        <Button
          onClick={confirm}
          busy={busy}
          busyLabel={busyLabel}
          className={cn('flex-1', danger && 'bg-retro-danger enabled:hover:shadow-neon-danger')}
        >
          {confirmLabel}
        </Button>
      </div>
    </BottomSheet>
  )
}
