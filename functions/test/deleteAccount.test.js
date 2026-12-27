const { test, describe } = require('node:test')
const assert = require('node:assert/strict')
const { _test } = require('../deleteAccount')

describe('accountPaths', () => {
  test('covers every node keyed by the uid, including the server-only leaderboard row', () => {
    const paths = _test.accountPaths('u1')
    for (const node of ['leaderboard', 'users', 'profiles', 'presence', 'friends', 'friendRequests', 'invites', 'blocks']) {
      assert.ok(paths.includes(`${node}/u1`), node)
    }
  })

  test('clears the server-only entitlements, so a deleted account leaves no purchase record', () => {
    const paths = _test.accountPaths('u1')
    assert.ok(paths.includes('entitlements/u1'))
    assert.ok(paths.includes('entitlementsPublic/u1'))
  })

  test('clears the server-only chat moderation strikes', () => {
    assert.ok(_test.accountPaths('u1').includes('moderation/u1'))
  })

  // Intent: deleting an account also removes its DAILY MEMORY results (audit
  // finding B28-03).
  test('covers a DAILY MEMORY result on any day since the account was made', () => {
    const days = _test.dailyMemoryDays('Fri, 20 Nov 2026 08:00:00 GMT', Date.parse('2026-12-28T12:00:00Z'))
    const paths = _test.accountPaths('u1', { days })
    for (const day of ['2026-11-20', '2026-12-01', '2026-12-28', '2026-12-29']) assert.ok(paths.includes(`dailyMemory/${day}/u1`), day)
    assert.ok(!paths.includes('dailyMemory/2026-11-01/u1'))
  })

  test('starts at the launch of DAILY MEMORY for an older or undated account', () => {
    const now = Date.parse('2026-10-05T12:00:00Z')
    for (const createdAt of ['Thu, 01 Jan 2026 00:00:00 GMT', undefined]) {
      const days = _test.dailyMemoryDays(createdAt, now)
      assert.equal(days[0], '2026-10-01')
      assert.ok(days.includes('2026-10-02'))
    }
  })

  test('adds the friend code and the reverse friend rows when known', () => {
    const paths = _test.accountPaths('u1', { friendUids: ['a', 'b'], code: 'ABC234' })
    assert.ok(paths.includes('codes/ABC234'))
    assert.ok(paths.includes('friends/a/u1'))
    assert.ok(paths.includes('friends/b/u1'))
  })
})
