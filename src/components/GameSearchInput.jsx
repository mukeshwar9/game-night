import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

// The games search box shared by the catalog/switcher picker (GamePicker) and
// the party lobby. Matching itself lives in lib/gameSearch.js. `trailing` is a
// 44 px control at the field's right edge (the catalog's filter button).
const GameSearchInput = forwardRef(function GameSearchInput({ value, onChange, placeholder, testId, trailing = null }, ref) {
  return (
    <div className="relative">
      <input
        ref={ref}
        type="text"
        enterKeyHint="search"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label="Search games"
        data-testid={testId}
        className={cn(
          'w-full min-h-11 bg-retro-card border-2 border-retro-border text-retro-text',
          'font-mono text-sm placeholder-retro-dim rounded pl-4 py-2.5',
          'focus:outline-none focus:border-retro-p1 transition-colors',
          trailing ? 'pr-24' : 'pr-11',
        )}
      />
      {value && (
        <button
          type="button"
          onClick={() => { onChange(''); ref?.current?.focus() }}
          aria-label="Clear search"
          className={cn(
            'absolute inset-y-0 min-w-11 flex items-center justify-center text-retro-dim hover:text-retro-text font-pixel text-xs transition-colors',
            trailing ? 'right-12' : 'right-0',
          )}
        >
          ✕
        </button>
      )}
      {trailing && <div className="absolute inset-y-0 right-0.5 flex items-center">{trailing}</div>}
    </div>
  )
})

export default GameSearchInput
