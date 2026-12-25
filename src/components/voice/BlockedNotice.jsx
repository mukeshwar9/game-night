import { toast } from 'sonner'
import { isNative } from '../../lib/platform'
import useBusy from '../../hooks/useBusy'

const KINDS = {
  mic: { title: 'MIC IS BLOCKED', effect: 'You can still hear everyone.', want: 'To talk', device: 'microphone' },
  camera: { title: 'CAMERA IS BLOCKED', effect: 'Your face stays an avatar and everything else works.', want: 'To show it', device: 'camera' },
}

/**
 * The phone refused the microphone or the camera. The app cannot ask again, so
 * in the shell it opens its own settings page; a browser has no such door, so
 * there the words say where the switch is.
 */
export default function BlockedNotice({ kind, onClear, testId }) {
  const [opening, runOpen] = useBusy()
  const { title, effect, want, device } = KINDS[kind]
  const open = () => runOpen(async () => {
    const { openAppSettings } = await import('../../lib/native/appSettings')
    if (!(await openAppSettings())) toast.error("COULDN'T OPEN SETTINGS")
  })
  return (
    <div className="rounded border border-retro-danger/50 bg-retro-tint-danger p-3 space-y-2" role="status" data-testid={testId}>
      <p className="font-pixel text-[9px] text-retro-danger">{title}</p>
      <p className="font-mono text-[11px] text-retro-text">
        {effect} {want}, {isNative
          ? `turn on the ${device} for Game Night in your phone's settings, then tap it here again.`
          : `tap the icon beside the web address, allow the ${device}, then tap it here again.`}
      </p>
      <div className="flex gap-2">
        {isNative && (
          <button type="button" onClick={open} disabled={opening} className="min-h-11 flex-1 rounded bg-retro-cta font-pixel text-[9px] text-retro-bg transition press disabled:opacity-60">
            {opening ? 'OPENING…' : 'OPEN SETTINGS'}
          </button>
        )}
        <button type="button" onClick={onClear} className="min-h-11 flex-1 rounded border border-retro-border bg-retro-card font-pixel text-[9px] text-retro-text transition press">{isNative ? 'NOT NOW' : 'OK'}</button>
      </div>
    </div>
  )
}
