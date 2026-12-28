// Account deletion, server side. The app's "Delete my data" removes the rows
// the user owns and then their Auth account (src/lib/social.js deleteMyData);
// this trigger runs when the Auth account goes away and clears what clients
// cannot write — the leaderboard row — plus anything the client did not get to
// (a closed tab, a failed write), so a deleted account leaves nothing behind.
const functionsV1 = require('firebase-functions/v1')
const logger = require('firebase-functions/logger')
const { getDatabase } = require('firebase-admin/database')
const { PADDLE_API_KEY, bindSecrets, secretValue, cancelSubscription } = require('./billing')

const DAY_MS = 24 * 60 * 60 * 1000
// No DAILY MEMORY result is dated before the feature shipped.
const DAILY_MEMORY_FIRST_DAY = Date.parse('2026-10-01')

// Every day `uid` could hold a DAILY MEMORY result (dailyMemory/{yyyy-mm-dd}/{uid}).
// The rows are keyed by day first, and the days are computed rather than listed
// so that no other player's results are downloaded. The key comes from the
// player's device clock, hence the slack at both ends.
function dailyMemoryDays(createdAt, now) {
  const created = Date.parse(createdAt)
  const first = Math.max(DAILY_MEMORY_FIRST_DAY, Number.isFinite(created) ? created - 2 * DAY_MS : 0)
  const days = []
  for (let t = first; t <= now + 2 * DAY_MS; t += DAY_MS) days.push(new Date(t).toISOString().slice(0, 10))
  return days
}

// Every path that belongs to `uid`, given the friend uids, friend code and
// DAILY MEMORY days of the account. Pure, so it is unit-tested.
function accountPaths(uid, { friendUids = [], code = null, days = [] } = {}) {
  const paths = [
    `leaderboard/${uid}`, `users/${uid}`, `profiles/${uid}`, `presence/${uid}`,
    `friends/${uid}`, `friendRequests/${uid}`, `invites/${uid}`, `blocks/${uid}`, `voiceUsers/${uid}`,
    `entitlements/${uid}`, `entitlementsPublic/${uid}`, `ageGate/${uid}`,
    // Chat moderation strikes (chatModeration.js), server-only.
    `moderation/${uid}`,
    // Cosmetic sign-up rewards (accountMerge.js). accountMerges/{guestUid} is an
    // audit row keyed by a guest uid that no longer exists; it holds no profile data.
    `unlocks/${uid}`,
  ]
  if (code) paths.push(`codes/${code}`)
  for (const friend of friendUids) paths.push(`friends/${friend}/${uid}`)
  for (const day of days) paths.push(`dailyMemory/${day}/${uid}`)
  return paths
}

exports.cleanupDeletedAccount = functionsV1.runWith({ maxInstances: 5, ...bindSecrets(PADDLE_API_KEY) }).auth.user().onDelete(async (user) => {
  const uid = user.uid
  const root = getDatabase().ref()
  const [friends, code, pass] = await Promise.all([
    root.child(`friends/${uid}`).get(),
    root.child(`users/${uid}/code`).get(),
    root.child(`entitlements/${uid}/pass`).get(),
  ])
  // A deleted account must not keep being billed: end the subscription first.
  // Without a Paddle key (payments not configured) cancelSubscription skips it.
  const subscriptionId = pass.val()?.subscriptionId
  let cancelledSubscription = false
  if (typeof subscriptionId === 'string' && subscriptionId && pass.val()?.status !== 'expired') {
    cancelledSubscription = await cancelSubscription(subscriptionId, secretValue(PADDLE_API_KEY))
  }
  const friendUids = friends.exists() ? Object.keys(friends.val() || {}) : []
  const codeValue = typeof code.val() === 'string' ? code.val() : null
  const updates = {}
  const days = dailyMemoryDays(user.metadata?.creationTime, Date.now())
  for (const path of accountPaths(uid, { friendUids, code: codeValue, days })) updates[path] = null
  await root.update(updates)
  logger.info('account data removed', { uid, friends: friendUids.length, cancelledSubscription })
})

exports._test = { accountPaths, dailyMemoryDays }
