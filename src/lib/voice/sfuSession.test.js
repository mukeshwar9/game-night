import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../firebase', () => ({ usingEmulators: false }))

const { openVoiceSession } = await import('./sfuSession')

const invalidState = () => Object.assign(new Error('The RTCPeerConnection is closed'), { name: 'InvalidStateError' })

function fakeTrack(kind) {
  const track = { kind, enabled: true, readyState: 'live', stop: () => { track.readyState = 'ended' } }
  return track
}

const fakeStream = (track) => ({
  getTracks: () => [track],
  getAudioTracks: () => (track.kind === 'audio' ? [track] : []),
  getVideoTracks: () => (track.kind === 'video' ? [track] : []),
})

// Like the browser's: once closed, negotiation and replaceTrack reject.
class FakePeerConnection {
  static last = null
  connectionState = 'new'
  signalingState = 'stable'
  localDescription = null
  transceivers = []
  constructor() { FakePeerConnection.last = this }
  guard() { if (this.signalingState === 'closed') throw invalidState() }
  addTransceiver() {
    this.guard()
    const tx = {
      mid: String(this.transceivers.length),
      sender: { replaceTrack: vi.fn(async () => { this.guard() }) },
      stop: () => { this.guard() },
    }
    this.transceivers.push(tx)
    return tx
  }
  async createOffer() { this.guard(); return { type: 'offer', sdp: 'v=0 offer' } }
  async setLocalDescription(d) { this.guard(); this.localDescription = d }
  async setRemoteDescription() { this.guard() }
  close() { this.signalingState = 'closed'; this.connectionState = 'closed' }
}

// The voiceSfu callable: answers at once, except for the ops a test holds back.
function fakeSfu() {
  const ops = []
  const held = {}
  const holding = new Set()
  const answers = { ice: { iceServers: [] }, join: { sdp: 'v=0 answer' }, camOn: { sdp: 'v=0 answer' }, camOff: { ok: true }, leave: { ok: true } }
  const call = ({ op }) => {
    ops.push(op)
    if (!holding.has(op)) return Promise.resolve(answers[op])
    return new Promise(resolve => { held[op] = () => resolve(answers[op]) })
  }
  return { call, ops, hold: (op) => holding.add(op), release: (op) => held[op]() }
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0))

let micTrack

beforeEach(() => {
  micTrack = fakeTrack('audio')
  vi.stubGlobal('RTCPeerConnection', FakePeerConnection)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => fakeStream(micTrack) } })
})
afterEach(() => { vi.unstubAllGlobals() })

const open = (sfu) => openVoiceSession({ gameId: 'ABCD', call: sfu.call })

describe('leaving voice', () => {
  // Intent: the mic must be released as soon as the player leaves voice.
  it('releases the mic and the connection while `leave` is still pending', async () => {
    const sfu = fakeSfu()
    const session = await open(sfu)
    expect(micTrack.readyState).toBe('live')

    sfu.hold('leave')
    let done = false
    const closing = session.close().then(() => { done = true })
    await settle()

    expect(sfu.ops).toEqual(['ice', 'join', 'leave'])
    expect(micTrack.readyState).toBe('ended')
    expect(FakePeerConnection.last.signalingState).toBe('closed')
    // Still waiting, so a rejoin that follows cannot be wiped by a late leave.
    expect(done).toBe(false)

    sfu.release('leave')
    await closing
    expect(done).toBe(true)
  })

  it('raises no error for a camera start still waiting on the server', async () => {
    const sfu = fakeSfu()
    const session = await open(sfu)
    sfu.hold('camOn')
    const starting = session.startCamera(fakeStream(fakeTrack('video')))
    await settle()
    await session.close()
    sfu.release('camOn')
    await expect(starting).resolves.toBeUndefined()
  })

  it('leaves the retired sender alone when a camera stop finishes afterwards', async () => {
    const sfu = fakeSfu()
    const session = await open(sfu)
    await session.startCamera(fakeStream(fakeTrack('video')))
    sfu.hold('camOff')
    const stopping = session.stopCamera()
    await settle()
    await session.close()
    sfu.release('camOff')
    await stopping
    expect(FakePeerConnection.last.transceivers[1].sender.replaceTrack).toHaveBeenCalledTimes(0)
  })
})
