import useBusy from '@/hooks/useBusy'
import { shareResult } from '../lib/shareCard'
import { shareCurrentUrl } from '../lib/platform'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import Button from './ui/button'
import Panel from './ui/panel'

// Shared end-of-round / end-of-match panel for party pages: an optional
// headline block, an optional scoreboard, and a row of async CTAs (NEW MATCH,
// NEXT PROMPT, SHARE…). Every CTA follows the useBusy convention
// (.claude/rules/async-busy-rules.md): busy set synchronously, disabled while
// busy, an "…ING" label, and a toast on failure.
//
// Props:
//   caption   small line above the headline ('MATCH OVER')
//   headline  big line ('YOU WIN!')
//   sub       optional node under the headline
//   scores    { title, rows: [{ id, name, score, you?, delta?, marker?, muted?, win? }] }
//   actions   [{ key, label, busyLabel, onClick, variant?: 'primary'|'next', errorMsg?, disabled? }]
//             falsy entries are skipped, so callers can write `cond && {...}`.
//   share     { gameLabel, headline, sub, accentVar? } — adds a SHARE button
//   children  extra content rendered between the scoreboard and the CTAs

const ACTION_LOOK = {
  primary: { className: 'px-6 text-xs' },
  next: { kind: 'second', className: 'w-full border-2 border-retro-p1 text-retro-p1 hover:border-retro-p1 hover:bg-retro-tint-p1 hover:shadow-neon-p1' },
}

function BusyAction({ label, busyLabel, onClick, variant = 'primary', errorMsg, disabled }) {
  const [busy, run] = useBusy()
  return (
    <Button
      onClick={() => run(
        async () => { await onClick() },
        () => toast.error(errorMsg || `${label} FAILED — CHECK CONNECTION`),
      )}
      disabled={disabled}
      busy={busy}
      busyLabel={busyLabel || 'WORKING…'}
      {...(ACTION_LOOK[variant] || ACTION_LOOK.primary)}
    >
      {label}
    </Button>
  )
}

function ShareAction({ gameLabel, headline, sub, accentVar = '--c-cta' }) {
  const [sharing, run] = useBusy()
  return (
    <Button
      kind="second"
      onClick={() => run(async () => {
        const ok = await shareResult({ gameLabel, headline, sub, accentVar, url: shareCurrentUrl() })
        if (!ok) toast.error("COULDN'T BUILD SHARE CARD — TRY AGAIN")
      }, () => toast.error("COULDN'T BUILD SHARE CARD — TRY AGAIN"))}
      busy={sharing}
      busyLabel="BUILDING…"
      className="min-w-[6.5rem] px-6 text-xs"
    >
      SHARE
    </Button>
  )
}

export function ScoreList({ title, rows }) {
  return (
    <Panel className="space-y-1">
      {title && (
        <p className="font-pixel text-[9px] text-retro-dim tracking-widest text-center">{title}</p>
      )}
      {rows.map(r => (
        <div key={r.id} className="flex items-center justify-between font-mono text-[11px]">
          <span className={cn('truncate', r.you ? 'text-retro-p1' : 'text-retro-text', r.muted && 'opacity-70')}>
            {r.marker ? `${r.marker} ` : ''}{r.name}{r.you ? ' (YOU)' : ''}
          </span>
          <span className="flex items-center gap-2 shrink-0 ml-2">
            {r.delta != null && (
              <span className={r.delta > 0 ? 'text-retro-win' : 'text-retro-dim'}>
                {r.delta > 0 ? `+${r.delta}` : '+0'}
              </span>
            )}
            <span className={r.win ? 'text-retro-win' : 'text-retro-cta'}>{r.score}</span>
          </span>
        </div>
      ))}
    </Panel>
  )
}

export default function RoundEndPanel({ caption, headline, sub, scores, actions = [], share, children }) {
  const shown = actions.filter(Boolean)
  const hasPrimaryRow = shown.some(a => (a.variant || 'primary') === 'primary') || !!share
  return (
    <div className="space-y-3">
      {(caption || headline) && (
        <div className="space-y-1 text-center">
          {caption && <p className="font-pixel text-[10px] text-retro-dim tracking-widest">{caption}</p>}
          {headline && <p className="font-pixel text-base text-retro-cta text-glow-cta">{headline}</p>}
          {sub}
        </div>
      )}
      {scores?.rows?.length > 0 && <ScoreList title={scores.title} rows={scores.rows} />}
      {children}
      {shown.filter(a => a.variant === 'next').map(({ key, ...a }) => (
        <BusyAction key={key || a.label} {...a} />
      ))}
      {hasPrimaryRow && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {shown.filter(a => (a.variant || 'primary') === 'primary').map(({ key, ...a }) => (
            <BusyAction key={key || a.label} {...a} />
          ))}
          {share && <ShareAction {...share} />}
        </div>
      )}
    </div>
  )
}
