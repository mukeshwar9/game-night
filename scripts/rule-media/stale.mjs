import { sourceHash } from './sourceHash.mjs'

// The sets whose pictures may no longer match the game, by the rule the
// freshness test in src/lib/ruleMediaLogic.test.js applies. `boardSources` holds
// the source lists of the original five, which the manifest does not repeat.
export function staleTypes(manifest, boardSources) {
  return Object.entries(manifest.types)
    .filter(([type, { sources, sourceHash: captured }]) => {
      try {
        return sourceHash(sources ?? boardSources[type]) !== captured
      } catch {
        return true // a source was renamed or removed
      }
    })
    .map(([type]) => type)
}
