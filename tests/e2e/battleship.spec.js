// Online Battleship, two phones: a whole match, then a rematch in the same
// room. The ask: two people can play to the end, see the right winner and play
// again, hearing their own hits, misses and sinks. Both read whose turn it is
// and the winner's name, and the revealed ships have one even outline.
import { test, expect } from '@playwright/test'
import { createRoom, expectNoPageErrors, joinViaInvite, newPlayer, onboard } from './helpers.js'

test.describe.configure({ timeout: 240_000 })

const CARRIER_TO_DESTROYER = [5, 4, 3, 3, 2]
const SHIPS = ['carrier', 'battleship', 'cruiser', 'submarine', 'destroyer']
// One ship per row, each from column 1.
const fleetCells = (rows) => [...rows].flatMap((row, i) =>
  Array.from({ length: CARRIER_TO_DESTROYER[i] }, (_, c) => `${row}${c + 1}`))

// The first note of each cue in sounds.js, which is all a browser can hear of it.
const HIT = 'square:840'
const MISS = 'sawtooth:180'
const SUNK = 'sawtooth:200'

function recordCues() {
  localStorage.setItem('music', 'off')
  window.cues = []
  const create = AudioContext.prototype.createOscillator
  AudioContext.prototype.createOscillator = function () {
    const osc = create.call(this)
    const set = osc.frequency.setValueAtTime.bind(osc.frequency)
    osc.frequency.setValueAtTime = (value, at) => {
      window.cues.push(`${osc.type}:${value}`)
      return set(value, at)
    }
    return osc
  }
}

const shotCues = (page) => page.evaluate((wanted) => window.cues.filter(c => wanted.includes(c)), [HIT, MISS, SUNK])

// The first grid is the deploy board, then the targeting grid: a miss flips a
// phone to its own waters before the result can be read.
const cell = (page, name) => page.getByTestId(`bs-cell-${name}`).first()
const dock = (page, ship) => page.getByRole('button', { name: new RegExp(`^${ship}`, 'i') })

// A route change inside the app, without loading the page again.
const routeTo = (page, path) => page.evaluate((to) => {
  history.pushState(null, '', to)
  dispatchEvent(new PopStateEvent('popstate'))
}, path)

async function deploy(page, rows) {
  for (const row of rows) await cell(page, `${row}1`).click()
  await page.getByRole('button', { name: 'READY — LOCK IN FLEET' }).click()
}

async function fire(page, target, outcome) {
  await cell(page, target).click()
  // The attribute: a grid the phone has flipped away from has no accessible name.
  await expect(cell(page, target)).toHaveAttribute('aria-label', new RegExp(`^${target}, ${outcome}\\b`))
}

// The shooter clears every cell of the rival's fleet: each hit keeps the turn.
async function sinkAll(page, rows) {
  const cells = fleetCells(rows)
  for (const [i, target] of cells.entries()) {
    await fire(page, target, '(hit|sunk)')
    if (i < cells.length - 1) await expect(page.getByText(/YOUR SHOT — HIT! GO AGAIN/)).toBeVisible()
  }
}

async function expectTurn(shooter, waiting, shooterName) {
  await expect(shooter.page.getByText('YOUR TURN', { exact: true })).toBeVisible()
  await expect(waiting.page.getByText(`${shooterName}'S TURN`, { exact: true })).toBeVisible()
}

// Holds back everything a phone sends from its fleet reveal on, as a slow
// connection would, so the verifying screen stays up until release().
async function holdReveal(page, seat) {
  const held = []
  let open = false
  let server
  await page.routeWebSocket(/\/\.ws\?/, (ws) => {
    server = ws.connectToServer()
    ws.onMessage((message) => {
      if (!open && (held.length || String(message).includes(`/round/reveal/${seat}`))) held.push(message)
      else server.send(message)
    })
  })
  return () => {
    open = true
    for (const message of held.splice(0)) server.send(message)
  }
}

// How the targeting grid draws a revealed fleet lying in these rows.
const revealedFleet = (page, rows) => page.evaluate(([names, above]) => {
  const find = (name) => document.querySelector(`[data-testid="bs-cell-${name}"]`)
  const hasShadow = (name) => getComputedStyle(find(name)).boxShadow.split(/,(?![^(]*\))/)
    .some(shadow => shadow.trim() !== 'none' && !shadow.includes('rgba(0, 0, 0, 0)'))
  const look = names.map((name) => {
    const cell = getComputedStyle(find(name))
    const join = getComputedStyle(find(name), '::after')
    const isEnd = join.content === 'none'
    const sides = ['Top', 'Bottom', name.endsWith('1') && 'Left', isEnd && 'Right'].filter(Boolean)
    return {
      name,
      edges: sides.map(side => `${cell[`border${side}Width`]} ${cell[`border${side}Color`]}`),
      join: isEnd ? null : join.backgroundColor === cell.backgroundColor,
    }
  })
  return {
    edges: [...new Set(look.flatMap(({ edges }) => edges))],
    patchyJoins: look.filter(({ join }) => join === false).map(({ name }) => name),
    joins: look.filter(({ join }) => join !== null).length,
    shadows: [...names, ...above].filter(hasShadow),
  }
}, [fleetCells(rows), ['A1', 'A2', 'A3', 'A4', 'A5']])

async function expectResult(winner, loser, winnerName) {
  await expect(winner.page.getByText('YOU WIN!')).toBeVisible()
  await expect(loser.page.getByText(`${winnerName} WINS!`)).toBeVisible()
  for (const { page } of [winner, loser]) await expect(page.getByText('TRANSCRIPT VERIFIED ✓')).toBeVisible()
}

test('two players finish a Battleship match and then a rematch', async ({ browser }) => {
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)
  for (const { page } of [alice, bob]) await page.addInitScript(recordCues)
  const releaseReveal = await holdReveal(bob.page, 'O')

  await test.step('Alice and Bob open a room', async () => {
    await onboard(alice.page, 'Alice')
    const url = await createRoom(alice.page, 'BATTLESHIP')
    await joinViaInvite(bob.page, url, 'Bob')
    await expect(alice.page.getByText('DEPLOY YOUR FLEET')).toBeVisible()
  })

  await test.step('ROTATE before placing deploys nothing', async () => {
    await alice.page.getByRole('button', { name: /ROTATE/ }).click()
    await dock(alice.page, 'battleship').click()
    await expect(dock(alice.page, 'carrier')).toBeEnabled()
    await expect(alice.page.getByRole('button', { name: 'PLACE 5 MORE' })).toBeVisible()
  })

  await test.step('a ship cannot be placed over another while an earlier one is missing', async () => {
    await dock(alice.page, 'destroyer').click()
    await cell(alice.page, 'J1').click()
    await dock(alice.page, 'cruiser').click()
    await cell(alice.page, 'J1').click()
    await expect(alice.page.getByText('SHIPS OVERLAP')).toBeVisible()
    await expect(alice.page.getByRole('button', { name: 'PLACE 4 MORE' })).toBeVisible()
    await alice.page.getByRole('button', { name: /CLEAR/ }).click()
  })

  await test.step('both lock in a fleet', async () => {
    await deploy(alice.page, 'BCDEF')
    await deploy(bob.page, 'FGHIJ')
    await expect(alice.page.getByText(/^YOUR SHOT/).first()).toBeVisible()
    await expectTurn(alice, bob, 'ALICE')
  })

  await test.step('each player hears their own miss, hit and sink', async () => {
    await fire(alice.page, 'A10', 'miss')
    await expect.poll(() => shotCues(alice.page)).toEqual([MISS])
    await expectTurn(bob, alice, 'BOB')
    await fire(bob.page, 'F1', 'hit')
    await fire(bob.page, 'F2', 'sunk')
    await fire(bob.page, 'B2', 'hit')
    await fire(bob.page, 'J10', 'miss')
    await expect.poll(() => shotCues(bob.page)).toEqual([HIT, SUNK, HIT, MISS])
  })

  await test.step('coming back to the room does not play the old results again', async () => {
    // Away and back inside the app: a reload would stay silent either way,
    // since a browser gives no audio before the next tap.
    const room = new URL(bob.page.url()).pathname
    await routeTo(bob.page, '/games')
    await expect(bob.page.getByRole('heading', { name: 'CHOOSE YOUR GAME' })).toBeVisible()
    await bob.page.evaluate(() => { window.cues = [] })
    await routeTo(bob.page, room)
    await expect(bob.page.getByText('RIVAL AIMS…')).toBeVisible()
    await fire(alice.page, 'B10', 'miss')
    await expect(bob.page.getByText(/^YOUR SHOT/).first()).toBeVisible()
    expect(await shotCues(bob.page)).toEqual([])
    await fire(bob.page, 'I10', 'miss')
  })

  await test.step('Alice sinks the whole fleet and both see her win', async () => {
    await sinkAll(alice.page, 'FGHIJ')
    for (const { page } of [alice, bob]) {
      await expect(page.getByText('FLEETS REVEALED — VERIFYING…')).toBeVisible()
      await expect(page.getByText(/TURN$|YOUR SHOT|RIVAL AIMS/)).toHaveCount(0)
    }
    releaseReveal()
    await expectResult(alice, bob, 'ALICE')
  })

  await test.step('Bob sees her hit, sunk and untouched ships in one even outline', async () => {
    const { edges, joins, patchyJoins, shadows } = await revealedFleet(bob.page, 'BCDEF')
    expect(edges).toHaveLength(1)
    expect(edges[0]).toMatch(/^2px /)
    expect(joins).toBe(12)
    expect(patchyJoins).toEqual([])
    expect(shadows).toEqual([])
  })

  await test.step('PLAY AGAIN opens an empty dock for both', async () => {
    await alice.page.getByRole('button', { name: /PLAY AGAIN/ }).click()
    await expect(bob.page.getByText(/ALICE WANTS A REMATCH/)).toBeVisible()
    await bob.page.getByRole('button', { name: 'ACCEPT', exact: true }).click()
    for (const { page } of [alice, bob]) {
      await expect(page.getByRole('button', { name: 'PLACE 5 MORE' })).toBeVisible()
      for (const ship of SHIPS) await expect(dock(page, ship)).toBeEnabled()
    }
  })

  await test.step('the rematch is played to its end with new fleets and Bob wins', async () => {
    await deploy(alice.page, 'FGHIJ')
    await deploy(bob.page, 'ABCDE')
    await expect(alice.page.getByText(/^YOUR SHOT/).first()).toBeVisible()
    await fire(alice.page, 'J10', 'miss')
    await sinkAll(bob.page, 'FGHIJ')
    await expectResult(bob, alice, 'BOB')
  })

  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})
