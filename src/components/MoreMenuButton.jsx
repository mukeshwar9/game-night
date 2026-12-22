/** The ⋯ button that opens a header's menu. */
export default function MoreMenuButton({ label, expanded = false, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      className="-mr-2 min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center rounded text-retro-dim hover:text-retro-text press"
      {...props}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <rect x="3" y="10" width="4" height="4" rx="1" /><rect x="10" y="10" width="4" height="4" rx="1" /><rect x="17" y="10" width="4" height="4" rx="1" />
      </svg>
    </button>
  )
}
