import { useEffect, useRef } from 'react'
import { ref, remove, runTransaction, set } from 'firebase/database'
import { toast } from 'sonner'
import Avatar from './Avatar'
import { GameArt } from './GameArt'
import useBusy from '../hooks/useBusy'
import { db } from '../lib/firebase'
import { GAME_TYPES, getGameConfig } from '../lib/games'
import { isWaiting, normalizeVote, redeal, refreshDeal, tableCards, tally, withOpenPlaces } from '../lib/partyVoteLogic'
import { sounds } from '../lib/sounds'
import { cn } from '@/lib/utils'

const FAILED = "COULDN'T REACH THE PARTY — TRY AGAIN"
// Presence drops for a moment when a phone locks or the room remounts after a
// game. Dealing for that smaller party would swap cards, and lose their votes.
const AWAY_SETTLE_MS = 3000
// A refused deal rolls its local write back, so the table needs dealing again at
// once. Without this pause the host's phone retries many times a second.
const REFUSED_PAUSE_MS = 10_000

// The vote on the next game: everyone present taps a card and their face lands
// on it; the host starts the leader, or picks among tied ones.
export default function PartyVote({ gameId, game, myUid, present, hostName, everyoneHere, canStart, onStart, starting, onSuggest, suggesting, suggestSheet }) {
  const n = present.length
  const vote = normalizeVote(game.vote)
  const cards = tableCards(game.vote, GAME_TYPES, n)
  const { voters, voted, everyone, leaders } = tally(game.vote, cards, present.map(p => p.uid))
  const mine = vote.picks[myUid]
  const [voteBusy, runVote] = useBusy()
  const [dealBusy, runDeal] = useBusy()
  const [suggestBusy, runSuggest] = useBusy()
  const voteRef = () => ref(db, `games/${gameId}/vote`)
  const failed = () => toast.error(FAILED)

  // Only the host deals on its own, so phones never race to fill the table.
  const needsDeal = canStart && !!refreshDeal(game.vote, GAME_TYPES, n)
  const dealAgainAt = useRef(0)
  useEffect(() => {
    if (!needsDeal) return
    const deal = () => {
      // set before the write: the rollback of a refusal can re-run this effect before the rejection lands
      dealAgainAt.current = Date.now() + REFUSED_PAUSE_MS
      runTransaction(ref(db, `games/${gameId}/vote`), cur => refreshDeal(cur, GAME_TYPES, n) ?? undefined)
        .then(() => { dealAgainAt.current = 0 })
        .catch(() => toast.error(FAILED))
    }
    const wait = Math.max(everyoneHere ? 0 : AWAY_SETTLE_MS, dealAgainAt.current - Date.now())
    if (wait <= 0) { deal(); return }
    const timer = setTimeout(deal, wait)
    return () => clearTimeout(timer)
  }, [needsDeal, everyoneHere, gameId, n])

  const castVote = (type) => {
    if (type === mine) return
    sounds.touch()
    runVote(() => set(ref(db, `games/${gameId}/vote/picks/${myUid}`), type), failed)
  }
  const dealMore = () => runDeal(() => runTransaction(voteRef(), cur => redeal(cur, GAME_TYPES, n)), failed)
  // One suggestion each: a new one replaces the last. A game already on the table needs none.
  const suggest = (type) => runSuggest(async () => {
    const at = ref(db, `games/${gameId}/vote/extra/${myUid}`)
    if (vote.cards.includes(type)) await remove(at)
    else await set(at, type)
  }, failed)

  // A suggestion can outlast the visit of whoever made it.
  const nameOf = (uid) => present.find(p => p.uid === uid)?.name || game.players?.[uid]?.name || 'Someone'

  return (
    <section className="space-y-3" data-testid="party-vote" aria-labelledby="party-vote-title">
      <div className="flex items-baseline justify-between gap-2">
        <h3 id="party-vote-title" className="font-pixel text-[11px] text-retro-cta tracking-wider">WHAT&apos;S NEXT?</h3>
        <p data-testid="party-vote-count" role="status" className="font-mono text-[11px] text-retro-dim">
          {everyone ? 'everyone voted' : voted ? `${voted} of ${n} voted` : 'tap one to vote'}
        </p>
      </div>

      {/* Every card is as tall as one with a two-line description, so a new deal
          never moves the host's list below; a suggestion that stops fitting keeps
          its card for the same reason. A minimum, not a height: larger system
          text may still grow a card. */}
      <ul className="space-y-2">
        {withOpenPlaces(game.vote, cards).map((card, i) => {
          if (!card) {
            return (
              <li key={`open-${i}`} className="min-h-[120px] flex items-center justify-center border-2 border-dashed border-retro-border rounded-lg font-pixel text-[8px] tracking-wider text-retro-dim">
                DEALING…
              </li>
            )
          }
          const cfg = getGameConfig(card.type)
          const Icon = cfg.Icon
          const faces = voters[card.type]
          const waiting = isWaiting(card)
          return (
            <li key={card.type}>
              <button
                type="button"
                data-card={card.type}
                onClick={() => castVote(card.type)}
                disabled={voteBusy || !!starting || waiting}
                aria-pressed={waiting ? undefined : mine === card.type}
                // A waiting card is read out by its own text, which says what it waits for.
                aria-label={waiting ? undefined : `Vote for ${cfg.label}${faces.length ? `, ${faces.map(nameOf).join(' and ')} voted` : ''}`}
                className={cn(
                  'w-full flex items-center gap-3 px-2.5 py-1.5 text-left border-2 rounded-lg transition press-card',
                  card.by.length ? 'min-h-[139px]' : 'min-h-[120px]',
                  // No hover tint: it sticks after a tap on a phone and reads as a second leader.
                  leaders.includes(card.type) ? 'border-retro-cta bg-retro-tint-cta'
                    : waiting ? 'border-dashed border-retro-edge'
                      : 'border-retro-edge bg-retro-card',
                )}
              >
                <span aria-hidden="true" className={cn('relative w-20 h-20 shrink-0 rounded-lg overflow-hidden flex items-center justify-center border border-retro-border text-retro-text', waiting && 'opacity-50')}>
                  {Icon && <Icon />}
                  <GameArt type={card.type} className="absolute inset-0 w-full h-full block" />
                </span>
                <span className="flex-1 min-w-0 space-y-1">
                  <span className={cn('block font-pixel text-[11px] leading-snug', waiting ? 'text-retro-dim' : 'text-retro-text')}>{cfg.label}</span>
                  <span className={cn('line-clamp-2 font-mono text-[11px]', waiting ? 'text-retro-dim' : 'text-retro-text')}>{cfg.desc}</span>
                  {waiting ? (
                    <span className="block font-mono text-[10px] text-retro-text">
                      {card.fit === 'short' ? `needs ${card.short} more ${card.short === 1 ? 'player' : 'players'}` : `for up to ${cfg.maxPlayers} players`}
                    </span>
                  ) : (
                    <span className="block font-mono text-[10px] text-retro-dim">
                      {card.fit === 'rotate' ? '2 play · winner stays' : `all ${n} play`}
                      {cfg.durationMin != null && ` · about ${cfg.durationMin} min`}
                    </span>
                  )}
                  {card.by.length > 0 && (
                    <span className="block font-mono text-[10px] text-retro-dim truncate">{card.by.map(uid => (uid === myUid ? 'you' : nameOf(uid))).join(', ')} suggested this</span>
                  )}
                  {/* As tall as a face with its border, so a card keeps its height when the first one lands. */}
                  <span className="flex items-center gap-0.5 h-[26px]" data-testid="party-vote-faces">
                    {faces.map(uid => (
                      <span key={uid} data-voter={nameOf(uid)} className="seat-pop inline-flex rounded border border-retro-border bg-retro-surface">
                        <Avatar id={present.find(p => p.uid === uid)?.avatar} size={24} />
                      </span>
                    ))}
                    {!faces.length && !waiting && <span className="font-mono text-[10px] text-retro-dim">no votes yet</span>}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      {/* The host's full list is below, so this block is the same height with no
          vote, one leader or a tie: a vote must not slide another game under a
          finger that is on its way down. Tied games share the one row. */}
      {canStart && (
        <div className="flex flex-col gap-1.5 h-[66px]">
          <p className="h-3 shrink-0 text-center font-pixel text-[9px] leading-3 tracking-wider text-retro-text">
            {leaders.length > 1 && <>IT&apos;S A TIE · PICK ONE</>}
          </p>
          {leaders.length > 0 ? (
            // Scrolls sideways when four or more long names tie; the padding keeps the buttons' shadows inside the clip.
            <div className="-mx-3 shrink-0 grid grid-flow-col auto-cols-[minmax(min-content,1fr)] gap-2 overflow-x-auto no-scrollbar px-3 pb-3">
              {leaders.map(type => (
                <button
                  key={type}
                  type="button"
                  data-testid="party-vote-start"
                  onClick={() => onStart(type)}
                  disabled={!!starting}
                  className={cn(
                    'h-12 px-1.5 bg-retro-cta text-retro-bg font-pixel tracking-wider rounded hover:shadow-neon-cta transition press-card disabled:opacity-50',
                    leaders.length > 1 ? 'text-[8px] leading-[11px]' : 'text-[10px]',
                  )}
                >
                  {starting === type ? 'STARTING…' : `START ${getGameConfig(type).label}`}
                </button>
              ))}
            </div>
          ) : (
            <p className="h-12 flex items-center justify-center rounded bg-retro-border/25 font-pixel text-[8px] tracking-wider text-retro-dim">
              ONE VOTE AND YOU CAN START
            </p>
          )}
        </div>
      )}
      {!canStart && everyone && (
        <p className="text-center font-mono text-[11px] text-retro-dim">
          {hostName || 'The host'} {leaders.length > 1 ? 'breaks the tie' : 'starts it'}.
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onSuggest} disabled={suggestBusy} className="min-h-11 px-2 border border-retro-edge bg-retro-card text-retro-text font-pixel text-[8px] tracking-wider rounded hover:border-retro-cta transition press-card disabled:opacity-50">
          {suggestBusy ? 'ADDING…' : 'SUGGEST A GAME'}
        </button>
        <button type="button" onClick={dealMore} disabled={dealBusy} className="min-h-11 px-2 border border-retro-edge bg-retro-card text-retro-text font-pixel text-[8px] tracking-wider rounded hover:border-retro-cta transition press-card disabled:opacity-50">
          {dealBusy ? 'DEALING…' : 'DEAL 3 MORE'}
        </button>
      </div>

      {suggesting && suggestSheet(suggest)}
    </section>
  )
}
