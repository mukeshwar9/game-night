import { forwardRef } from 'react'
import { cn } from '@/lib/utils'
import TextBox from './ui/text-box'
import IconButton from './ui/icon-button'

// The games search box shared by the catalog/switcher picker (GamePicker) and
// the party lobby. Matching itself lives in lib/gameSearch.js. `trailing` is a
// 44 px control at the field's right edge (the catalog's filter button).
const GameSearchInput = forwardRef(function GameSearchInput({ value, onChange, placeholder, testId, trailing = null }, ref) {
  return (
    <div className="relative">
      <TextBox
        ref={ref}
        enterKeyHint="search"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label="Search games"
        data-testid={testId}
        className={cn('pl-4 font-mono text-sm', trailing ? 'pr-24' : 'pr-11')}
      />
      {value && (
        <IconButton
          onClick={() => { onChange(''); ref?.current?.focus() }}
          label="Clear search"
          className={cn('absolute inset-y-0 text-xs', trailing ? 'right-12' : 'right-0')}
        >
          ✕
        </IconButton>
      )}
      {trailing && <div className="absolute inset-y-0 right-0.5 flex items-center">{trailing}</div>}
    </div>
  )
})

export default GameSearchInput
