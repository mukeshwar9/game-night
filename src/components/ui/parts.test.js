// Intent (approved design-system plan, shared parts): a button has a busy state
// driven by useBusy, and the picked choice is announced as well as drawn.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import Button from './button'
import ChoiceRow from './choice-row'

const draw = (part, props) => renderToStaticMarkup(createElement(part, props, 'SAVE'))

test('a busy button is off, says so and shows its busy words', () => {
  const html = draw(Button, { busy: true, busyLabel: 'SAVING…' })
  expect(html).toMatch(/<button type="button" disabled="" aria-busy="true"[^>]*>SAVING…<\/button>/)
})

test('each role announces the picked choice with its own state', () => {
  expect(draw(ChoiceRow, { selected: true })).toContain('aria-pressed="true"')
  expect(draw(ChoiceRow, { selected: false, role: 'radio' })).toContain('aria-checked="false"')
  expect(draw(ChoiceRow, { selected: true, role: 'tab' })).toContain('aria-selected="true"')
})
