// Bug: PLAY PUBLIC was offered for peer-to-peer and invite-only party games,
// whose public room the lobby then refused to create ("COULDN'T CREATE ROOM").
// The first release line-up asks the same of a hidden or folded game, whose link
// still opens this sheet.
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { getGameConfig } from '../lib/games'
import GameOptionsSheet from './GameOptionsSheet'

// Hoisted: the game modules read localStorage while they are imported.
vi.hoisted(() => { globalThis.localStorage = { getItem: () => null, setItem: () => {} } })

// Neither draws outside a browser: the sheet opens in a portal on document.body,
// and the picture's style store has no server snapshot.
vi.mock('./BottomSheet', () => ({ default: ({ children }) => children }))
vi.mock('./GameArt', () => ({ GameArt: () => null }))

const noop = () => {}

it.each([
  ['a two-player game', 'tictactoe', true],
  ['a race', 'typing', true],
  ['a peer-to-peer game', 'pong', false],
  ['a party game', 'herd', false],
  ['a hidden game, opened by its link', 'sim', false],
  ['a mode of another card', 'gomoku', false],
])('offers PLAY PUBLIC only where the public lobby can open a room: %s', (_, type, offered) => {
  const html = renderToStaticMarkup(
    <GameOptionsSheet game={getGameConfig(type)} onInvite={noop} onPublic={noop} onSolo={noop} onLocal={noop} onModes={noop} onRules={noop} onClose={noop} />,
  )
  expect(html).toContain('INVITE FRIEND')
  expect(html.includes('PLAY PUBLIC')).toBe(offered)
})
