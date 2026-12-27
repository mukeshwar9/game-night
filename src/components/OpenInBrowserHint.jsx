import { toast } from 'sonner'
import useBusy from '../hooks/useBusy'
import { inAppBrowserName, isInAppBrowser, openInBrowserUrl } from '../lib/uaLogic'
import { isNative } from '../lib/platform'
import Button from './ui/button'

// Shown in place of a feature that cannot work inside an in-app browser
// (Instagram, TikTok, Facebook, ...): Google sign-in, install, push. Play
// itself is unaffected. Renders nothing in a regular browser, so callers can
// use it as `hint || feature`.
export default function OpenInBrowserHint({ feature = 'Google sign-in', className = '' }) {
  const [busy, run] = useBusy()
  // The store app is not an in-app browser: its sign-in uses the native sheet.
  if (isNative || !isInAppBrowser()) return null
  const app = inAppBrowserName()
  const href = typeof location === 'undefined' ? '' : location.href
  const intent = openInBrowserUrl(href)

  const copy = () => run(async () => {
    await navigator.clipboard.writeText(href)
    toast.success('LINK COPIED — PASTE IT IN SAFARI OR CHROME.')
  }, () => toast.error('COULD NOT COPY — USE THE ⋯ MENU → OPEN IN BROWSER.'))

  const btn = 'px-2 text-retro-p1 underline decoration-dotted underline-offset-4'
  return (
    <div
      role="note"
      className={`border border-retro-p1/40 bg-retro-card rounded px-3 py-2.5 text-center space-y-1 ${className}`}
    >
      <p className="font-mono text-[11px] text-retro-dim leading-relaxed">
        {feature} does not work inside {app}. Open this page in your browser to use it. Playing works here.
      </p>
      {intent ? (
        <Button as="a" kind="quiet" href={intent} className={btn}>OPEN IN CHROME</Button>
      ) : (
        <Button kind="quiet" onClick={copy} busy={busy} busyLabel="COPYING…" className={btn}>
          COPY LINK
        </Button>
      )}
    </div>
  )
}
