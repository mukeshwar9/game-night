// Every game gets a picture (.claude/skills/game-thumbnail/SKILL.md). The list
// below holds the games that shipped without one and may only shrink.
import { describe, expect, it } from 'vitest'
import { GameArtOf } from '../components/GameArt'
import { DEFAULT_ART_STYLE } from './gameArtStyle'
import { GAME_TYPES } from './games'

const WITHOUT_PICTURE = [
  'dustkick', 'pulprush', 'pulpharvest', 'archery', 'archery4', 'minigolf', 'verbalmemory', 'nback',
  'cupshuffle', 'whatchanged', 'kimsgame', 'nametags', 'splitsignal',
]

// GameArtOf answers null for a type it cannot draw. A variant's card shows its
// base game's picture.
const draws = (type) => GameArtOf({ type, style: DEFAULT_ART_STYLE }) !== null
const bare = GAME_TYPES.filter(g => !draws(g.variantOf || g.type)).map(g => g.type)

describe('game picture coverage', () => {
  it('has a picture for every game outside the known gaps', () => {
    expect(bare.filter(t => !WITHOUT_PICTURE.includes(t))).toEqual([])
  })

  it('drops a game from the known gaps once it has a picture or leaves the registry', () => {
    expect(WITHOUT_PICTURE.filter(t => !bare.includes(t))).toEqual([])
  })
})
