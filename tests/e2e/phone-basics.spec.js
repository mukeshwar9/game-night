// Phone basics (Android and iPhone review, December 2026): Back in a party
// lobby asks first, the Sketch drawing stays on screen over the keyboard, the
// open chat drawer is all text box, a scrolled page never prints under the
// status bar, the offline message has its own row in a party, JOIN ROOM opens
// ready to type, and a tab tapped just as a sheet closes opens and stays.
import { test, expect } from '@playwright/test'
import { completeOnboarding, expectNoPageErrors, newPlayer, onboard, ROOM_URL } from './helpers.js'

const PHONE = { viewport: { width: 412, height: 870 }, hasTouch: true, isMobile: true }

async function joinParty(page, url, name) {
  await onboard(page, name)
  await page.goto(url)
  const invited = page.getByRole('heading', { name: /YOU.RE INVITED/ })
  const lobby = page.getByTestId('party-lobby')
  await expect(invited.or(lobby)).toBeVisible()
  if (await invited.isVisible()) await completeOnboarding(page, name, 'JOIN GAME')
  await expect(lobby).toBeVisible()
}

async function openParty(browser) {
  const host = await newPlayer(browser, PHONE)
  const guest = await newPlayer(browser, PHONE)
  await onboard(host.page, 'Asha')
  await host.page.getByTestId('start-party').click()
  await host.page.waitForURL(ROOM_URL)
  await joinParty(guest.page, host.page.url(), 'Ben')
  await expect(host.page.getByTestId('party-count')).toHaveText('2 / 4')
  return { host, guest, url: host.page.url() }
}

const close = async (...players) => {
  expectNoPageErrors(...players)
  for (const { context } of players) await context.close()
}

const box = (locator) => locator.evaluate(el => {
  const r = el.getBoundingClientRect()
  return { top: r.top, bottom: r.bottom, width: r.width, height: r.height }
})

test('Back in a party lobby asks first, and the friend left behind is told', async ({ browser }) => {
  test.setTimeout(180_000)
  const { host, guest, url } = await openParty(browser)

  await test.step('Back asks, STAY keeps the player in the party', async () => {
    await guest.page.goBack()
    const ask = guest.page.getByRole('dialog', { name: 'Leave the party?' })
    await expect(ask).toBeVisible()
    await ask.getByRole('button', { name: 'STAY' }).click()
    await expect(ask).toBeHidden()
    expect(guest.page.url()).toBe(url)
    await expect(host.page.getByTestId('party-away')).toHaveCount(0)
  })

  await test.step('Back again, LEAVE: the other player reads who went', async () => {
    await guest.page.goBack()
    await guest.page.getByRole('dialog', { name: 'Leave the party?' }).getByRole('button', { name: 'LEAVE' }).click()
    await expect(guest.page.getByTestId('start-party')).toBeVisible()
    await expect(host.page.getByTestId('party-away')).toHaveText('BEN STEPPED AWAY')
  })

  await test.step('Home offers the way back first', async () => {
    const back = guest.page.getByTestId('back-to-your-party')
    await expect(back).toContainText('Asha')
    expect((await box(back)).top).toBeLessThan((await box(guest.page.getByTestId('start-party'))).top)
    await back.click()
    await expect(guest.page.getByTestId('party-lobby')).toBeVisible()
    await expect(host.page.getByTestId('party-away')).toHaveCount(0)
  })

  await close(host, guest)
})

test('open chat drawer: one tap to type, the row is the text box, quick replies all fit', async ({ browser }) => {
  test.setTimeout(180_000)
  const { host, guest } = await openParty(browser)
  const page = guest.page

  await page.getByTestId('chat-ticker').click()
  const input = page.getByRole('textbox', { name: 'Chat message' })
  await expect(input).toBeFocused()
  await expect(page.getByTestId('shell-footer-row').getByRole('button', { name: /reaction/ })).toHaveCount(0)
  expect((await box(input)).width).toBeGreaterThan(250)
  const chips = await page.getByTestId('chat-quick-chips').evaluate(el => [...el.children].map(c => c.getBoundingClientRect().right))
  expect(Math.max(...chips)).toBeLessThanOrEqual(PHONE.viewport.width)

  await input.fill('good luck')
  await input.press('Enter')
  await expect(host.page.getByTestId('chat-ticker')).toContainText('good luck')

  await close(host, guest)
})

test('offline in a party: the message sits in its own row under the faces', async ({ browser }) => {
  test.setTimeout(180_000)
  const { host, guest } = await openParty(browser)
  const page = guest.page

  await page.context().setOffline(true)
  const banner = page.getByTestId('shell-connection-slot').getByRole('status')
  await expect(banner).toBeVisible()
  // Once it has dropped into place.
  const header = () => box(page.getByTestId('shell-header'))
  await expect.poll(async () => (await box(banner)).top - (await header()).bottom).toBeGreaterThanOrEqual(0)
  expect((await box(page.getByTestId('shell-stage'))).top).toBeGreaterThanOrEqual((await box(banner)).bottom)
  await page.context().setOffline(false)
  await expect(banner).toBeHidden()

  await close(host, guest)
})

test('Sketch with the keyboard up: blanks, timer, drawing and guess box share the screen', async ({ browser }) => {
  test.setTimeout(180_000)
  const { host, guest } = await openParty(browser)
  await host.page.getByRole('button', { name: /^Play SKETCH$/i }).click()
  await host.page.getByRole('button', { name: 'START ROUND' }).click()

  const word = host.page.getByTestId('sketch-stage').getByRole('button', { name: /EASY|MEDIUM|HARD/ }).first()
  const otherWord = guest.page.getByTestId('sketch-stage').getByRole('button', { name: /EASY|MEDIUM|HARD/ }).first()
  await expect.poll(async () => await word.isVisible() || await otherWord.isVisible()).toBe(true)
  const hostDraws = await word.isVisible()
  await (hostDraws ? word : otherWord).click()
  const page = hostDraws ? guest.page : host.page

  const guess = page.getByRole('textbox', { name: 'Your guess' })
  await guess.tap()
  // The keyboard takes the bottom of the screen.
  const visible = 540
  await page.setViewportSize({ width: PHONE.viewport.width, height: visible })

  await expect(page.getByTestId('shell-footer')).toBeHidden()
  await expect(page.getByTestId('shell-header')).toBeVisible()
  await expect.poll(async () => (await box(page.getByTestId('shell-header'))).height).toBeLessThan(48)
  await expect.poll(async () => (await box(guess)).bottom).toBeLessThanOrEqual(visible)
  const head = await box(page.getByTestId('sketch-head'))
  expect(head.top).toBeGreaterThanOrEqual((await box(page.getByTestId('shell-header'))).bottom - 1)
  const canvas = await box(page.getByTestId('sketch-canvas'))
  expect(canvas.top).toBeGreaterThanOrEqual(head.bottom - 1)
  expect(canvas.height).toBeGreaterThanOrEqual(200)

  // Keyboard closed: everything comes back.
  await guess.blur()
  await page.setViewportSize(PHONE.viewport)
  await expect(page.getByTestId('shell-footer')).toBeVisible()

  await close(host, guest)
})

test('a scrolled page keeps the status bar area covered', async ({ browser }) => {
  const player = await newPlayer(browser, PHONE)
  const { page } = player
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47 } })
  await onboard(page, 'Asha')
  await page.goto('/games')
  const search = page.getByRole('searchbox').or(page.getByPlaceholder(/search/i)).first()
  // The route loads lazily: until the list is drawn there is nothing to scroll.
  await expect(search).toBeVisible()
  const strip = page.getByTestId('safe-top-strip')
  await expect(strip).toBeHidden()
  await page.mouse.wheel(0, 1200)
  await page.evaluate(() => window.scrollTo(0, 1200))
  await expect(strip).toBeVisible()
  expect((await box(strip)).height).toBe(47)
  // The sticky search parks under the strip, not under the clock.
  await expect.poll(async () => (await box(search)).top).toBeGreaterThanOrEqual(47)
  await close(player)
})

test('JOIN ROOM opens with the code box focused', async ({ browser }) => {
  const player = await newPlayer(browser, PHONE)
  const { page } = player
  await onboard(page, 'Asha')
  await page.getByRole('button', { name: 'JOIN ROOM' }).tap()
  const code = page.getByRole('dialog', { name: 'Join a game room' }).getByRole('textbox')
  await expect(code).toBeVisible()
  // The sheet's own effects have run by the time it has animated in.
  await page.waitForTimeout(400)
  await expect(code).toBeFocused()
  await close(player)
})

// Closing a sheet asks the browser for one step back, which lands a few
// milliseconds later (useModalHistory.js). A tab tapped before it landed opened
// its page and was then stepped back to Home.
test('a tab tapped while a closed sheet is still stepping back opens and stays', async ({ browser }) => {
  const player = await newPlayer(browser, PHONE)
  const { page } = player
  await onboard(page, 'Asha')
  await page.getByRole('button', { name: 'Settings', exact: true }).tap()
  const sheet = page.getByRole('dialog', { name: 'Settings', exact: true })
  await expect(sheet).toBeVisible()
  // The moment is too short to hit from outside, so the page itself taps
  // PROFILE as soon as the step is asked for.
  await page.evaluate(() => {
    const back = window.history.back.bind(window.history)
    window.addEventListener('popstate', () => { window.steppedBack = true }, { once: true })
    window.history.back = () => {
      back()
      document.querySelector('nav[aria-label="Primary"] a[href="/profile"]').click()
    }
  })
  await sheet.getByRole('button', { name: 'CLOSE', exact: true }).tap()
  // Before the step lands PROFILE may be showing either way.
  await page.waitForFunction(() => window.steppedBack)
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByRole('heading', { name: 'PROFILE' })).toBeVisible()
  await close(player)
})
