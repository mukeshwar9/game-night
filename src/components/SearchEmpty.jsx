// The "no games match" moment shared by the catalog and the party picker: say
// what was searched, offer CLEAR SEARCH, and suggest terms that do find games.

import Button from './ui/button'

export default function SearchEmpty({ query, terms, onClear, onSuggest, testId }) {
  return (
    <div data-testid={testId} className="bg-retro-card border border-retro-border rounded p-4 text-center space-y-3">
      <p className="font-mono text-sm text-retro-text break-words">
        No games match &ldquo;{query.trim()}&rdquo;.
      </p>
      <Button onClick={onClear}>
        CLEAR SEARCH
      </Button>
      {terms.length > 0 && <div className="space-y-2">
        <p className="font-mono text-xs text-retro-dim">Try one of these:</p>
        <div className="flex flex-wrap justify-center gap-2">
          {terms.map(term => (
            <Button
              key={term}
              kind="second"
              onClick={() => onSuggest(term)}
              className="px-3 font-mono text-xs tracking-normal"
            >
              {term}
            </Button>
          ))}
        </div>
      </div>}
    </div>
  )
}
