// Every game a list offers gets a picture, modes included
// (.claude/skills/game-thumbnail/SKILL.md). Hidden games are exempt.
import { describe, expect, it } from 'vitest'
import { GameArtOf } from '../components/GameArt'
import { DEFAULT_ART_STYLE } from './gameArtStyle'
import { LISTED_GAMES } from './games'

describe('game picture coverage', () => {
  it('has a picture for every listed game in the default style', () => {
    // GameArtOf answers null for a game it cannot draw.
    const bare = LISTED_GAMES
      .filter(g => GameArtOf({ type: g.type, base: g.variantOf, style: DEFAULT_ART_STYLE }) === null)
      .map(g => g.type)
    expect(bare).toEqual([])
  })
})
