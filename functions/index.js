const { setGlobalOptions } = require('firebase-functions/v2');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const logger = require('firebase-functions/logger');
const { initializeApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');

initializeApp();

// Caps concurrent instances of every function, so an abusive burst of room or
// invite writes cannot run up the bill. Each function also sets its own cap.
setGlobalOptions({ maxInstances: 10 });

// Server-authoritative match results -> leaderboard (see results.js, README.md).
exports.creditMatchResults = require('./results').creditMatchResults;
exports.sendInvitePush = require('./push').sendInvitePush;
exports.sendFriendRequestPush = require('./push').sendFriendRequestPush;
exports.sendJoinedPush = require('./push').sendJoinedPush;
// The chat preview of a shared /game/ link; Hosting rewrites that path to it.
exports.linkPreview = require('./linkPreview').linkPreview;
// Clears a deleted account's rows, including the server-only leaderboard row.
exports.cleanupDeletedAccount = require('./deleteAccount').cleanupDeletedAccount;
// Daily summary of yesterday's error reports, with an alert when it looks bad.
// Payments (Paddle, sandbox until configured): checkout + portal links, the
// signature-verified webhook that writes entitlements/{uid}, and the admin
// allowlist sync. See billing.js and README.md.
const billing = require('./billing')
exports.createCheckout = billing.createCheckout
exports.createPortalSession = billing.createPortalSession
exports.paddleWebhook = billing.paddleWebhook
exports.syncAdminAccess = billing.syncAdminAccess
// Indian buyers pay in rupees through Razorpay (test mode until configured;
// answers 503 without its keys). See razorpay.js.
const razorpay = require('./razorpay')
exports.createRazorpayOrder = razorpay.createRazorpayOrder
exports.verifyRazorpayPayment = razorpay.verifyRazorpayPayment
exports.razorpayWebhook = razorpay.razorpayWebhook
// Guest -> Google account merge and the cosmetic sign-up badge (accountMerge.js).
const accountMerge = require('./accountMerge')
exports.mergeGuestAccount = accountMerge.mergeGuestAccount
exports.claimSavedBadge = accountMerge.claimSavedBadge
exports.errorDigest = require('./errorDigest').errorDigest;
// Party voice chat through the Cloudflare Realtime SFU (off until VOICE_ENABLED=1
// and the Cloudflare secrets are bound). See voice.js.
const voice = require('./voice')
exports.voiceSfu = voice.voiceSfu
exports.voiceOnBlock = voice.voiceOnBlock
exports.voiceOnRemove = voice.voiceOnRemove
exports.voiceOnLeave = voice.voiceOnLeave
// Room chat: keeps each log bounded and, once a TypeSafe key is configured,
// moderates new lines and triages player reports with Jev (chatModeration.js).
const chatModeration = require('./chatModeration')
exports.moderateChatMessage = chatModeration.moderateChatMessage
exports.triageReport = chatModeration.triageReport
const { errorsCutoffKey, isExpiredErrorDay } = require('./lib/core.cjs');

const DAY_MS = 24 * 60 * 60 * 1000;
// Query page size and a per-run ceiling, so a backlog (e.g. the first run after
// this is deployed) is worked off over a few days instead of timing out.
const PAGE = 500;
const MAX_PAGES = 40;
// Keys per multi-path delete, well under RTDB's per-write limits.
const DELETE_CHUNK = 500;

// Pages through `ref` ordered by `child`, from the first numeric value (or from
// the very start, where children lacking `child` sort first, when
// `includeMissing`) up to `endAt`, and returns the keys `pick` accepts. Paging
// uses a (value, key) cursor so rows `pick` rejects can't stall the loop.
async function collectKeys(ref, child, endAt, { includeMissing = false, pick }) {
  const keys = [];
  let cursor = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    let q = ref.orderByChild(child);
    if (cursor) q = q.startAfter(cursor.value, cursor.key);
    else if (!includeMissing) q = q.startAt(0);
    const snap = await q.endAt(endAt).limitToFirst(PAGE).get();
    let rows = 0;
    snap.forEach(row => {
      rows++;
      cursor = { value: row.child(child).val(), key: row.key };
      if (pick(row.val() || {})) keys.push(row.key);
    });
    if (rows < PAGE) break;
  }
  return keys;
}

async function deleteKeys(ref, keys) {
  for (let i = 0; i < keys.length; i += DELETE_CHUNK) {
    const updates = {};
    for (const key of keys.slice(i, i + DELETE_CHUNK)) updates[key] = null;
    await ref.update(updates);
  }
}

// Requires Blaze (pay-as-you-go) plan. Runs hourly and deletes:
//  - games with no activity in the last 24 hours. Keying off lastActivityAt
//    (falling back to createdAt for older rooms that never got one) lets a
//    recurring "crew room" survive as long as it gets played at least once a
//    day; only truly abandoned rooms are removed. Both are indexed queries
//    (games/.indexOn: createdAt, lastActivityAt), so only stale rooms are read,
//    not the whole games tree.
//  - public matchmaking listings that expired or whose room is gone/started.
//  - game invites older than 24 hours, or pointing at a room deleted this run.
//  - the results/ record (match epochs, see results.js) of every room deleted
//    this run.
//  - error-telemetry buckets (errors/{UTC day}) older than the last 14 days.
// Hourly, so it keeps up with ad-scale room creation (each run handles at most
// MAX_PAGES x PAGE rooms per query).
exports.cleanupStaleGames = onSchedule({ schedule: 'every 1 hours', timeoutSeconds: 540, maxInstances: 1 }, async () => {
  const db = getDatabase();
  const now = Date.now();
  const cutoff = now - DAY_MS;
  const gamesRef = db.ref('games');

  // What a room owns outside games/ goes first and the room itself last: if the
  // run crashes part way, the room is still there for the next run to find, so
  // no record is orphaned. (Party voice: the client directory and the server's
  // session records.)
  const deleteRooms = async ids => {
    await deleteKeys(db.ref('results'), ids);
    await deleteKeys(db.ref('voice'), ids);
    await deleteKeys(db.ref('voiceSessions'), ids);
    await deleteKeys(gamesRef, ids);
  };

  // Rooms with a numeric lastActivityAt at or before the cutoff: all stale.
  // They are deleted before the next query, which would download them again.
  const idle = await collectKeys(gamesRef, 'lastActivityAt', cutoff, { pick: () => true });
  await deleteRooms(idle);
  // Legacy rooms without lastActivityAt: stale by createdAt. Rooms lacking both
  // sort first here and are removed too (as before). Crew rooms created long ago
  // but still active are read and skipped.
  const legacy = await collectKeys(gamesRef, 'createdAt', cutoff, {
    includeMissing: true,
    pick: g => typeof g.lastActivityAt !== 'number',
  });
  await deleteRooms(legacy);
  const deletedGames = new Set([...idle, ...legacy]);

  // Listings are few (the lobby shows at most 100), so read them all and check
  // each one's room status directly.
  const listingsRef = db.ref('matchmaking');
  const listings = await listingsRef.get();
  const listingKeys = [];
  if (listings.exists()) {
    const checks = [];
    listings.forEach(child => {
      const listing = child.val() || {};
      if (!listing.expiresAt || listing.expiresAt < now || deletedGames.has(child.key)) {
        listingKeys.push(child.key);
        return;
      }
      checks.push(db.ref(`games/${child.key}/status`).get().then(status => {
        // Missing room (null) or a room that has already started.
        if (status.val() !== 'waiting') listingKeys.push(child.key);
      }));
    });
    await Promise.all(checks);
  }
  await deleteKeys(listingsRef, listingKeys);

  // Invites live under invites/{uid}/{inviteId} with an `at` timestamp. The
  // tree only ever holds about a day of pending invites once this runs, so one
  // read of it is cheap.
  const invitesRef = db.ref('invites');
  const invites = await invitesRef.get();
  const invitePaths = [];
  if (invites.exists()) {
    invites.forEach(inbox => {
      inbox.forEach(invite => {
        const inv = invite.val() || {};
        if (typeof inv.at !== 'number' || inv.at < cutoff || deletedGames.has(inv.gameId)) {
          invitePaths.push(`${inbox.key}/${invite.key}`);
        }
      });
    });
  }
  await deleteKeys(invitesRef, invitePaths);

  // Error reports: keep the last ERROR_RETENTION_DAYS UTC days. Day keys sort
  // in date order, so the key-ordered query reads only the expired buckets.
  const errorsRef = db.ref('errors');
  const cutoffKey = errorsCutoffKey(now);
  const oldErrors = await errorsRef.orderByKey().endAt(cutoffKey).get();
  const errorDays = [];
  oldErrors.forEach(day => {
    if (isExpiredErrorDay(day.key, cutoffKey)) errorDays.push(day.key);
  });
  await deleteKeys(errorsRef, errorDays);

  logger.info(`Deleted ${deletedGames.size} stale games, ${listingKeys.length} public listings, ${invitePaths.length} invites, ${errorDays.length} error-report days`);
});
