import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import Avatar from '../components/Avatar'
import Skeleton from '../components/loading/Skeleton'
import { useAuth } from '../lib/AuthContext'
import SaveCard from '../components/SaveCard'
import { blockPlayer } from '../lib/mute'
import ReportButton from '../components/ReportButton'
import {
  normalizeFriendCode, isValidFriendCode, sendFriendRequestByCode,
  acceptRequest, declineRequest, removeFriend, inviteFriendToGame,
  subscribeFriends, subscribeRequests, subscribeProfile,
} from '../lib/social'
import { fetchFriendsLeaderboard, rankEntries } from '../lib/leaderboard'
import { generateGameId } from '../lib/gameLogic'
import { buildPartyRoom } from '../lib/games'
import { getPlayerId } from '../lib/playerId'
import { defaultAvatarForId } from '../lib/avatarKit'
import { recordRoom } from '../lib/profile'
import { saveNewRoom } from '../lib/holdRoom'
import { recordPlay } from '../lib/analytics'
import { trackRoomCreated } from '../lib/track'
import useBusy from '../hooks/useBusy'
import { displayNameFor } from '../lib/moderationLogic'
import { resolveShareOrigin } from '../lib/platform'
import { shareLink } from '../lib/share'
import PushNudge from '../components/PushNudge'
import Button from '../components/ui/button'
import TextBox from '../components/ui/text-box'
import Panel from '../components/ui/panel'
import IconButton, { CloseButton } from '../components/ui/icon-button'

const REQUEST_ERRORS = {
  invalid: 'THAT CODE LOOKS WRONG — 6 CHARACTERS.',
  notfound: 'NO PLAYER WITH THAT CODE.',
  self: "THAT'S YOUR OWN CODE!",
  already: "YOU'RE ALREADY FRIENDS.",
}

// The actions under a friend or request row (tap the name to open them).
function PlayerActions({ onBlock, busy, uid, name }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-retro-border pt-2">
      <Button kind="second" onClick={onBlock} busy={busy} busyLabel="BLOCKING…" className="px-3 hover:border-retro-p2 hover:text-retro-p2">
        BLOCK
      </Button>
      <ReportButton context="profile" targetUid={uid} targetName={displayNameFor(name, 'player')} />
    </div>
  )
}

export default function Friends() {
  const navigate = useNavigate()
  const { profile, uid } = useAuth()
  const [codeInput, setCodeInput] = useState('')
  const [sending, setSending] = useState(false)
  const [pendingUid, setPendingUid] = useState(null)
  const [confirmRemoveUid, setConfirmRemoveUid] = useState(null)
  const [friendUids, setFriendUids] = useState(null)
  const [requests, setRequests] = useState([])
  const [menuUid, setMenuUid] = useState(null)
  const [profiles, setProfiles] = useState({})
  const [leaderboard, setLeaderboard] = useState(null)
  const [challengingUid, setChallengingUid] = useState(null)
  const [, runChallenge] = useBusy()

  useEffect(() => subscribeFriends(list => setFriendUids(list.map(f => f.uid))), [])
  useEffect(() => subscribeRequests(setRequests), [])

  // Live-subscribe to each friend's profile (name, avatar, online).
  const friendKey = [...(friendUids || [])].sort().join(',')
  useEffect(() => {
    const uids = friendKey ? friendKey.split(',') : []
    const unsubs = uids.map(uid => subscribeProfile(uid, p => setProfiles(prev => ({ ...prev, [uid]: p }))))
    return () => unsubs.forEach(u => u())
  }, [friendKey])

  // One-shot leaderboard fetch (no live subscription) on mount + whenever the
  // friend list changes.
  useEffect(() => {
    if (!friendKey) return
    let cancelled = false
    fetchFriendsLeaderboard(friendKey.split(',')).then(entries => {
      if (!cancelled) setLeaderboard(entries)
    })
    return () => { cancelled = true }
  }, [friendKey])

  const rankedLeaderboard = leaderboard
    ? rankEntries(leaderboard).map(entry => {
      const p = entry.uid === uid ? profile : profiles[entry.uid]
      return { ...entry, isMe: entry.uid === uid, displayName: p?.displayName, avatar: p?.avatar }
    })
    : null
  const leaderboardAllZero = rankedLeaderboard?.every(e => e.games === 0) ?? false

  // Online-first ordering (parity with InviteFriendModal): online friends on
  // top so the PLAY button is one scroll away, then alphabetical.
  const sortedFriendUids = (friendUids || []).slice().sort((a, b) => {
    const onlineDiff = (profiles[b]?.online ? 1 : 0) - (profiles[a]?.online ? 1 : 0)
    if (onlineDiff !== 0) return onlineDiff
    return (profiles[a]?.displayName || '').localeCompare(profiles[b]?.displayName || '')
  })

  const sendRequest = async () => {
    if (sending || !codeInput) return
    const code = normalizeFriendCode(codeInput)
    if (!isValidFriendCode(code)) { toast.error(REQUEST_ERRORS.invalid); return }
    setSending(true)
    try {
      const res = await sendFriendRequestByCode(code)
      if (res.ok) { toast.success(`REQUEST SENT TO ${res.to}!`); setCodeInput('') }
      else toast.error(REQUEST_ERRORS[res.error] || 'COULD NOT SEND REQUEST.')
    } finally {
      setSending(false)
    }
  }

  const onAccept = async (uid) => {
    setPendingUid(uid)
    try {
      await acceptRequest(uid)
      toast.success('FRIEND ADDED!')
    } catch {
      toast.error('SOMETHING WENT WRONG — TRY AGAIN.')
    } finally {
      setPendingUid(null)
    }
  }
  const onDecline = async (uid) => {
    setPendingUid(uid)
    try {
      await declineRequest(uid)
      toast('REQUEST DECLINED.')
    } catch {
      toast.error('SOMETHING WENT WRONG — TRY AGAIN.')
    } finally {
      setPendingUid(null)
    }
  }
  const onBlock = async (uid, name) => {
    setPendingUid(uid)
    try {
      await blockPlayer(uid, name)
      setMenuUid(null)
      toast(`${displayNameFor(name, 'PLAYER').toUpperCase()} BLOCKED.`)
    } catch {
      toast.error('SOMETHING WENT WRONG — TRY AGAIN.')
    } finally {
      setPendingUid(null)
    }
  }
  const onRemove = async (uid, name) => {
    setPendingUid(uid)
    try {
      await removeFriend(uid)
      toast(`REMOVED ${(name || 'FRIEND').toUpperCase()}.`)
    } catch {
      toast.error('SOMETHING WENT WRONG — TRY AGAIN.')
    } finally {
      setPendingUid(null)
    }
  }

  // Removing a friend is destructive with no undo path server-side — require a
  // second tap ("SURE?") within a few seconds before it actually commits (M-19).
  const handleRemoveClick = (uid, name) => {
    if (confirmRemoveUid === uid) {
      setConfirmRemoveUid(null)
      onRemove(uid, name)
      return
    }
    setConfirmRemoveUid(uid)
    setTimeout(() => setConfirmRemoveUid(prev => (prev === uid ? null : prev)), 3000)
  }

  const copyCode = async () => {
    if (!profile?.code) return
    try {
      await navigator.clipboard.writeText(profile.code)
      toast.success('FRIEND CODE COPIED!')
    } catch {
      const el = document.createElement('textarea')
      el.value = profile.code
      document.body.appendChild(el)
      el.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(el)
      if (ok) toast.success('FRIEND CODE COPIED!')
      else toast.error('COULD NOT COPY THE CODE — PLEASE COPY IT MANUALLY.')
    }
  }

  const shareCode = async () => {
    if (!profile?.code) return
    const outcome = await shareLink({ text: `Add me on Game Night — my friend code is ${profile.code}!`, url: resolveShareOrigin() })
    if (outcome !== 'unavailable') return
    await copyCode()
  }

  // One-tap INVITE: start a party (party-first rooms) and invite the friend
  // into it, jumping straight into the lobby, where the host picks a game
  // that fits everyone who came.
  const challengeFriend = (friendUid, friendName) => {
    setChallengingUid(friendUid)
    runChallenge(async () => {
      const playerName = profile?.displayName || localStorage.getItem('playerName') || 'Player'
      const myAvatar = profile?.avatar || localStorage.getItem('playerAvatar') || defaultAvatarForId(getPlayerId())
      const gameId = generateGameId()
      const myId = getPlayerId()
      const gameData = buildPartyRoom({ name: playerName, avatar: myAvatar, playerId: myId })
      await saveNewRoom(gameId, gameData)
      recordPlay(gameData.gameType, 'multi')
      trackRoomCreated(gameData.gameType, 'private')
      recordRoom({ id: gameId, gameType: gameData.gameType })
      await inviteFriendToGame(friendUid, { gameId, gameType: gameData.gameType, kind: 'party', size: 1, cap: gameData.partyCap })
      toast.success(`INVITED ${(friendName || 'FRIEND').toUpperCase()} TO YOUR PARTY!`)
      navigate(`/game/${gameId}`)
    }, () => toast.error("COULDN'T START THE PARTY — TRY AGAIN.")).finally(() => setChallengingUid(null))
  }

  return (
    <div className="min-h-screen bg-retro-bg">
      <div className="p-4">
      <div className="w-full max-w-sm md:max-w-3xl lg:max-w-4xl mx-auto pt-2">
        <h1 className="font-pixel text-base text-retro-cta text-glow-cta mb-6">FRIENDS</h1>

        <div className="space-y-6 md:space-y-0 md:grid md:grid-cols-2 md:gap-8 md:items-start">
        <div className="space-y-6">

        {/* My code */}
        <Panel className="space-y-2 p-4">
          <p className="font-pixel text-[9px] text-retro-dim tracking-wider">YOUR FRIEND CODE</p>
          <div className="flex flex-wrap items-center gap-2">
            <span data-selectable className="flex-1 min-w-[9ch] font-mono text-lg text-retro-p1 tracking-[0.2em]">{profile?.code || '······'}</span>
            <div className="flex gap-2 shrink-0">
              <Button kind="second" onClick={copyCode} className="px-3">
                COPY
              </Button>
              <Button kind="second" onClick={shareCode} className="px-3">
                SHARE
              </Button>
            </div>
          </div>
          <p className="font-mono text-[11px] text-retro-dim">Share this so friends can add you.</p>
        </Panel>

        {friendUids?.length > 0 && (
          <SaveCard surface="friends" compact friendCount={friendUids.length} />
        )}

        <PushNudge spot="friends" text="Want to know when a friend invites you or adds you? Turn on notifications." />

        {/* Add friend */}
        <div className="space-y-2">
          <label className="font-pixel text-[10px] text-retro-dim tracking-wider">ADD A FRIEND</label>
          <div className="flex gap-2">
            <TextBox
              value={codeInput}
              onChange={e => setCodeInput(normalizeFriendCode(e.target.value))}
              onKeyDown={e => e.key === 'Enter' && sendRequest()}
              placeholder="ENTER CODE"
              maxLength={6}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              className="min-w-0 flex-1 text-sm tracking-[0.2em] placeholder:font-mono placeholder:tracking-normal"
            />
            <Button
              kind={isValidFriendCode(codeInput) ? 'main' : 'second'}
              onClick={sendRequest}
              disabled={!isValidFriendCode(codeInput)}
              busy={sending}
              busyLabel="SENDING…"
            >
              SEND
            </Button>
          </div>
        </div>

        {/* Incoming requests */}
        {requests.length > 0 && (
          <div className="space-y-2">
            <label className="font-pixel text-[10px] text-retro-cta tracking-wider">REQUESTS ({requests.length})</label>
            <div className="space-y-2">
              {requests.map(r => (
                <div key={r.uid} className="bg-retro-tint-cta border border-retro-cta/40 rounded p-2.5">
                <div className="flex items-center gap-3">
                  <Avatar id={r.avatar} size={36} />
                  <button
                    type="button"
                    onClick={() => setMenuUid(menuUid === r.uid ? null : r.uid)}
                    aria-expanded={menuUid === r.uid}
                    aria-label={`More actions for ${displayNameFor(r.name, 'player')}`}
                    className="flex-1 min-h-11 text-left font-mono text-sm text-retro-text truncate"
                  >
                    {displayNameFor(r.name, 'player')}
                  </button>
                  <Button onClick={() => onAccept(r.uid)} disabled={pendingUid === r.uid} className="px-3">
                    ACCEPT
                  </Button>
                  <CloseButton onClick={() => onDecline(r.uid)} disabled={pendingUid === r.uid} label="Decline" className="m-0" />
                </div>
                {menuUid === r.uid && <PlayerActions onBlock={() => onBlock(r.uid, r.name)} busy={pendingUid === r.uid} uid={r.uid} name={r.name} />}
                </div>
              ))}
            </div>
          </div>
        )}

        </div>
        <div className="space-y-6">

        {/* Friends list */}
        <div className="space-y-2">
          <div className="space-y-2">
            <label className="font-pixel text-[10px] text-retro-dim tracking-wider">
              MY FRIENDS{friendUids !== null ? ` (${friendUids.length})` : ''}
            </label>
          </div>
          {friendUids === null ? (
            <div className="space-y-2">
              {[0, 1, 2].map(i => (
                <Panel key={i} className="flex items-center gap-3 p-2.5">
                  <Skeleton pulse className="w-9 h-9 rounded-full shrink-0" />
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <Skeleton pulse className="h-3 w-24" />
                    <Skeleton pulse className="h-2 w-12" />
                  </div>
                </Panel>
              ))}
            </div>
          ) : friendUids.length === 0 ? (
            // Short pixel heading + a plain sentence: the all-caps paragraph read as shouting.
            <Panel className="space-y-2 p-4 text-center">
              <p className="font-pixel text-[9px] text-retro-dim tracking-wider">NO FRIENDS YET</p>
              <p className="font-mono text-xs text-retro-dim leading-relaxed">Share your code, or add a friend by theirs above.</p>
            </Panel>
          ) : (
            <div className="space-y-2">
              {sortedFriendUids.map(uid => {
                const p = profiles[uid]
                const confirming = confirmRemoveUid === uid
                return (
                  <Panel key={uid} className="p-2.5">
                  <div className="flex items-center gap-3">
                    <div className="relative shrink-0">
                      <Avatar id={p?.avatar} size={36} />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-retro-card ${p?.online ? 'bg-retro-win' : 'bg-retro-dim'}`}
                        title={p?.online ? 'Online' : 'Offline'}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setMenuUid(menuUid === uid ? null : uid)}
                      aria-expanded={menuUid === uid}
                      aria-label={`More actions for ${p?.displayName ? displayNameFor(p.displayName) : 'friend'}`}
                      className="flex-1 min-w-0 min-h-11 text-left"
                    >
                      <span className="block font-mono text-sm text-retro-text truncate">{p?.displayName ? displayNameFor(p.displayName) : '…'}</span>
                      <span className="block font-pixel text-[8px] text-retro-dim">{p?.online ? 'ONLINE' : 'OFFLINE'}</span>
                    </button>
                    {p?.online && (
                      <Button
                        onClick={() => challengeFriend(uid, p?.displayName)}
                        busy={challengingUid === uid}
                        busyLabel="…"
                        className="shrink-0 px-2.5"
                      >
                        INVITE
                      </Button>
                    )}
                    <IconButton
                      onClick={() => handleRemoveClick(uid, p?.displayName)}
                      disabled={pendingUid === uid}
                      label={confirming ? 'Confirm remove friend' : 'Remove friend'}
                      className={confirming ? 'text-[8px] tracking-tight text-retro-p2' : 'hover:text-retro-p2'}
                    >
                      {confirming ? 'SURE?' : '✕'}
                    </IconButton>
                  </div>
                  {menuUid === uid && <PlayerActions onBlock={() => onBlock(uid, p?.displayName)} busy={pendingUid === uid} uid={uid} name={p?.displayName} />}
                  </Panel>
                )
              })}
            </div>
          )}
        </div>

        {/* Leaderboard */}
        {friendUids?.length > 0 && (
          <div className="space-y-2">
            <label className="font-pixel text-[10px] text-retro-dim tracking-wider">LEADERBOARD</label>
            <p className="font-mono text-[10px] text-retro-dim">Tap a friend to challenge them.</p>
            {!rankedLeaderboard ? (
              <div className="space-y-2">
                {[0, 1].map(i => (
                  <Panel key={i} className="flex items-center gap-2.5 p-2.5">
                    <Skeleton pulse className="h-3 w-5 shrink-0" />
                    <Skeleton pulse className="w-9 h-9 rounded-full shrink-0" />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <Skeleton pulse className="h-3 w-24" />
                      <Skeleton pulse className="h-2 w-16" />
                    </div>
                    <Skeleton pulse className="h-2.5 w-10 shrink-0" />
                  </Panel>
                ))}
              </div>
            ) : leaderboardAllZero ? (
              <Panel as="p" className="font-mono text-xs text-retro-dim">
                Stats appear as you and your friends finish matches.
              </Panel>
            ) : (
              <div className="space-y-2">
                {rankedLeaderboard.map(e => {
                  // M-89: rows carried avatar + accent-border styling that read as
                  // tappable but did nothing. Give them a real action instead of
                  // demoting the visuals — your own row jumps to your profile, a
                  // friend's row sends them a challenge (same flow as the PLAY
                  // button in the friends list above, reusing challengingUid so
                  // the two stay in sync).
                  const busy = challengingUid === e.uid
                  const onRowActivate = () => {
                    if (busy) return
                    if (e.isMe) navigate('/profile')
                    else challengeFriend(e.uid, e.displayName)
                  }
                  return (
                    <Button
                      key={e.uid}
                      kind="second"
                      onClick={onRowActivate}
                      disabled={busy}
                      aria-label={e.isMe ? 'View your profile' : `Challenge ${displayNameFor(e.displayName, 'friend')} to a game`}
                      className={`w-full justify-start gap-2.5 p-2.5 press-card hover:border-retro-p1 ${e.isMe ? 'border-retro-cta' : ''}`}
                    >
                      <span className="font-pixel text-[11px] text-retro-dim w-5 text-center shrink-0">{e.rank}</span>
                      <span className="shrink-0"><Avatar id={e.avatar} size={36} /></span>
                      <div className="flex-1 min-w-0 flex items-center gap-1.5">
                        <div className="min-w-0 text-left">
                          <p className="font-mono text-sm text-retro-text truncate">
                            {e.displayName ? displayNameFor(e.displayName) : '…'}
                          </p>
                          <p className="font-mono text-[10px] text-retro-dim">{e.wins}W-{e.losses}L</p>
                        </div>
                        {e.isMe && (
                          <span className="shrink-0 font-pixel text-[8px] text-retro-cta">(YOU)</span>
                        )}
                      </div>
                      <span className="shrink-0 w-10 text-right font-pixel text-[10px] text-retro-win text-glow-win">
                        {busy ? '…' : e.games > 0 ? `${Math.round((e.wins / e.games) * 100)}%` : '—'}
                      </span>
                    </Button>
                  )
                })}
              </div>
            )}
          </div>
        )}

        </div>
        </div>
      </div>
      </div>
    </div>
  )
}
