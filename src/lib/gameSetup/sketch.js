import { CHOOSE_MS as SKETCH_CHOOSE_MS, seatOrder as seatOrderSketch, sketchChatLock } from '../sketchLogic'
import { shellMark as sketchShellMark } from '../sketchStageLogic'
import { SKETCH_CONFIG_KEY, roundSetupSnapshot as sketchSetupSnapshot } from '../sketchConfigLogic'
import { SKETCH_WORDS_KEY, roundWordsSnapshot as sketchWordsSnapshot } from '../sketchWordsLogic'
import { scaledMs } from '../timerScale'

export default {
  sketch: {
    // Room chat is off for the artist mid-round (the word could be typed out).
    chatLocked: (game, uid) => sketchChatLock(game?.round, uid),
    // Role and score on the party shell's faces, so the stage draws no second row.
    shellMark: sketchShellMark,
    // `game` (the room) is passed by Game.jsx's START: offline seats are left
    // out of the drawing order, and the first choose window follows the
    // room's timer scale (null = timers off, the coordinator advances). The
    // host's match setup (`sketchConfig`) and custom words (`sketchWords`)
    // are copied into the round here, so a change after START never alters
    // the match in flight.
    startRound: (players, game, ctx) => {
      const online = Object.fromEntries(Object.entries(players || {}).filter(([, p]) => p?.online !== false))
      const order = seatOrderSketch(Object.keys(online).length ? online : players)
      const startedAt = ctx?.now ?? Date.now()
      const chooseMs = scaledMs(SKETCH_CHOOSE_MS, game?.timerScale)
      return {
        round: {
          phase: 'choosing',
          cycle: 1,
          artist: order[0] ?? null,
          order,
          ...sketchSetupSnapshot(game?.[SKETCH_CONFIG_KEY], order.length),
          ...sketchWordsSnapshot(game?.[SKETCH_WORDS_KEY]),
          used: [],
          // when this round (and the match) began — a mid-match joiner guesses
          // from the first round that starts after their seat (sketchJoinLogic)
          startedAt,
          matchStartedAt: startedAt,
          matchSeed: `${startedAt}:${Math.random().toString(36).slice(2)}`,
          endsAt: chooseMs == null ? null : startedAt + chooseMs,
        },
      }
    },
  },
}
