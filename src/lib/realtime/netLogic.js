// Pure network-fairness helpers for the host-authoritative real-time games:
// an RTT estimator, host input-delay equalisation, and stale-input expiry.
// No DOM, no timers, no WebRTC — the hooks own the clock and feed it in.
//
// ── Host input-delay equalisation (README #16) ────────────────────────────
// X is always the host and runs the one true sim, so without correction the
// host's own input lands in the sim instantly while the guest's arrives one
// network hop (≈ RTT/2) later — the host always wins close races (Sumo
// shoves, Air Hockey saves, Pong returns). Fix: measure RTT with a ping/pong
// over the data channel (host sends {t:'p', s}, guest echoes {t:'q', s}, the
// host's own clock on both ends so no clock sync is needed), smooth it with
// an EWMA, and push the host's own input through a delay line of ≈ RTT/2
// before it reaches the sim. Capped (HOST_DELAY_CAP_MS) so a terrible link
// never makes the host's controls feel broken; tick-driven games (Snake,
// Tron) skip it because their ≥100 ms tick quantisation already dwarfs a
// one-way hop. The delay line changes length one step at a time and never
// drops input: growing repeats the last latched value (or nothing for
// tap-style inputs); shrinking merges the two oldest samples.

export const HOST_DELAY_CAP_MS = 60
// Guest input frames older than this are dropped (see isInputStale).
export const STALE_INPUT_MS = 250
const EWMA_ALPHA = 1 / 8          // rising samples: TCP's SRTT smoothing weight
const EWMA_ALPHA_DOWN = 1 / 4     // falling samples: recover faster from a one-off spike
const MAX_SAMPLE_MS = 5000        // ignore absurd samples (tab was frozen)

/**
 * EWMA round-trip-time estimator. `value()` is null until the first sample.
 * Asymmetric: it falls faster than it rises, so one slow echo (e.g. the guest
 * tab busy right after connecting) doesn't over-delay the host for seconds.
 */
export function createRttEstimator({ alpha = EWMA_ALPHA, alphaDown = EWMA_ALPHA_DOWN } = {}) {
  let srtt = null
  return {
    add(sampleMs) {
      if (!Number.isFinite(sampleMs) || sampleMs < 0 || sampleMs > MAX_SAMPLE_MS) return srtt
      if (srtt == null) srtt = sampleMs
      else srtt += (sampleMs < srtt ? alphaDown : alpha) * (sampleMs - srtt)
      return srtt
    },
    value: () => srtt,
    reset() { srtt = null },
  }
}

/** One-way delay to impose on the host's own input: ≈ RTT/2, capped. */
export function hostInputDelayMs(rttMs, capMs = HOST_DELAY_CAP_MS) {
  if (rttMs == null || !Number.isFinite(rttMs) || rttMs <= 0) return 0
  return Math.min(capMs, rttMs / 2)
}

/** Convert a delay in ms into whole fixed-timestep sim steps. */
export function delaySteps(delayMs, dtSec) {
  if (!(delayMs > 0) || !(dtSec > 0)) return 0
  return Math.round(delayMs / (dtSec * 1000))
}

/** Latched inputs (paddle dir, target position): the newer sample wins. */
export const latestInput = (a, b) => b ?? a

/**
 * Tap-count inputs (Sumo's { press: N }) add up so no tap is lost when two
 * samples merge; anything else falls back to latestInput.
 */
export function mergeTapInput(a, b) {
  if (a && b && typeof a.press === 'number' && typeof b.press === 'number') {
    return { ...b, press: a.press + b.press }
  }
  return latestInput(a, b)
}

/**
 * Fixed-step input delay line. Call `push(input, targetSteps)` exactly once
 * per sim step; it returns the input to apply this step, `targetSteps` steps
 * late once the line has filled.
 *
 * @param {object} [opts]
 * @param {boolean} [opts.latched=true]  true: while growing, repeat the last
 *   released value (continuous inputs). false: release null (tap inputs must
 *   not be applied twice).
 * @param {(a:any,b:any)=>any} [opts.merge]  combines two samples when the
 *   line shrinks (default latestInput). Inputs with edge-triggered flags
 *   (Space Duel's `fire`) must OR them here or a shot can vanish.
 * @param {(last:any)=>any} [opts.hold]  value released while growing;
 *   overrides `latched` (e.g. repeat the last sample with `fire` cleared).
 */
export function createDelayLine({ latched = true, merge = latestInput, hold } = {}) {
  const q = []
  let last = null
  const holdValue = hold || (latched ? (v) => v : () => null)
  return {
    push(input, targetSteps) {
      const target = Math.max(0, targetSteps | 0)
      q.push(input)
      if (q.length <= target) return holdValue(last)          // growing: hold
      if (q.length > target + 1) {                            // shrinking: one step per push
        const a = q.shift()
        q[0] = merge(a, q[0])
      }
      last = q.shift()
      return last
    },
    reset() { q.length = 0; last = null },
    size: () => q.length,
  }
}

/** True when a continuous guest input hasn't been refreshed recently enough. */
export function isInputStale(lastAt, now, maxAgeMs = STALE_INPUT_MS) {
  return !(lastAt > 0) || now - lastAt > maxAgeMs
}

// ── Snapshot stream (sequence numbers, send cadence, interpolation) ───────
// The host stamps every snapshot with `q` (a counter that only grows within a
// round) and `st` (the sim's own clock in ms when it was taken). The data
// channel is unordered, so the guest drops any snapshot older than the newest
// it has seen; `st` lets a guest that opts in draw remote entities a little in
// the past, between two real snapshots, instead of jumping to each new one.

/** A gap this large between two sequence numbers means the host restarted its stream. */
export const SEQ_RESET_GAP = 300

/**
 * Whether snapshot `q` should be applied after the newest one, `lastQ`.
 * Snapshots without a sequence number (an older host) are always applied.
 */
export function isFreshSnapshot(q, lastQ) {
  if (typeof q !== 'number' || typeof lastQ !== 'number') return true
  return q > lastQ || lastQ - q > SEQ_RESET_GAP
}

/** A snapshot of a round the host is holding (waiting for a touch, or counting down). */
export function isHeldSnapshot(snap) {
  return !!snap.w || snap.c > 0
}

/**
 * Count a guest's snapshot, leaving a held round out of the gap figures. Only a
 * game that waits for a touch holds: others use `w` and `c` for their own state.
 */
export function meterSnapshot(meter, snap, at, waitForTouch) {
  if (waitForTouch && isHeldSnapshot(snap)) meter.pause()
  else meter.snapshot(at)
}

/** Sim steps between two snapshots for a `snapshotMs` cadence at `dtSec` per step. */
export function snapshotEverySteps(snapshotMs, dtSec) {
  if (!(snapshotMs > 0) || !(dtSec > 0)) return 1
  return Math.max(1, Math.round(snapshotMs / (dtSec * 1000)))
}

/**
 * Snapshot cadence counted in sim steps: `step()` once per sim step, then
 * `take()` once per frame says whether a snapshot is due. A frame can only
 * send at its own boundary, so a send that lands a step late is paid back by
 * the next one coming a step early: the average rate is exactly one per
 * `every` steps whenever the frame rate allows it. Never more than one owed.
 */
export function createSendClock(every) {
  const n = Math.max(1, every | 0)
  let owed = 0
  let first = true                              // the first frame sends at once
  return {
    step() { owed++ },
    take() {
      if (first) { first = false; owed = 0; return true }
      if (owed < n) return false
      owed = Math.min(owed - n, n - 1)
      return true
    },
    reset() { owed = 0; first = true },
  }
}

export const INTERP_DELAY_MS = 50       // ≈ 1.5 send intervals at 30 Hz
export const MAX_EXTRAPOLATE_MS = 100   // past the newest snapshot, dead-reckon this long at most, then hold
const CLOCK_RESYNC_MS = 500             // a jump this big (a pause, a new stream) re-anchors the clock
const CLOCK_CREEP = 0.02                // per snapshot: let the anchor drift up when arrivals slow down
const BUFFER_MAX = 12

/**
 * A small jitter buffer for host snapshots. `push(snap, st, at)` records a
 * snapshot taken at host sim time `st` (ms) that arrived at local time `at`
 * (ms). `sample(now)` answers which two snapshots bracket the moment to draw,
 * `now - offset - delayMs`, where `offset` tracks the fastest recent arrival
 * (so the delay sits on top of the network's best case, not its average):
 *
 *   { a, b, t, ageMs }   draw lerp(a, b, t); ageMs > 0 only past the newest
 *                        snapshot, capped at maxExtrapolateMs (then it holds)
 *
 * Returns null while empty. Older or duplicate `st` values are ignored; a much
 * older one (a new stream after a reconnect) clears the buffer.
 */
export function createSnapshotBuffer({ delayMs = INTERP_DELAY_MS, maxExtrapolateMs = MAX_EXTRAPOLATE_MS } = {}) {
  let buf = []
  let offset = null
  return {
    push(snap, st, at) {
      if (!Number.isFinite(st) || !Number.isFinite(at)) return false
      const newest = buf[buf.length - 1]
      if (newest && st <= newest.st) {
        if (newest.st - st < CLOCK_RESYNC_MS * 4) return false
        buf = []
        offset = null
      }
      const sample = at - st
      if (offset != null && sample - offset > CLOCK_RESYNC_MS) {
        buf = []                                   // never blend across a pause
        offset = sample
      } else if (offset == null || sample < offset) offset = sample
      else offset += (sample - offset) * CLOCK_CREEP
      buf.push({ snap, st })
      if (buf.length > BUFFER_MAX) buf.shift()
      return true
    },
    sample(now) {
      if (!buf.length) return null
      const rt = now - offset - delayMs
      const first = buf[0]
      const last = buf[buf.length - 1]
      if (rt <= first.st) return { a: first.snap, b: first.snap, t: 0, ageMs: 0 }
      if (rt >= last.st) return { a: last.snap, b: last.snap, t: 0, ageMs: Math.min(rt - last.st, maxExtrapolateMs) }
      let i = buf.length - 2
      while (i > 0 && buf[i].st > rt) i--
      const a = buf[i]
      const b = buf[i + 1]
      return { a: a.snap, b: b.snap, t: (rt - a.st) / (b.st - a.st), ageMs: 0 }
    },
    reset() { buf = []; offset = null },
    size: () => buf.length,
  }
}

// ── Guest input sends ─────────────────────────────────────────────────────

/**
 * Send-on-change for continuous guest input: `next(payload, now)` returns the
 * payload when it differs from the last one sent, or when `keepaliveMs` has
 * passed (the host expires a silent guest's input after STALE_INPUT_MS, and a
 * dropped frame must not stick), else null.
 */
export function createInputGate({ keepaliveMs = 100 } = {}) {
  let lastKey = null
  let lastAt = -Infinity
  return {
    next(payload, now) {
      if (payload == null) return null
      const key = JSON.stringify(payload)
      if (key === lastKey && now - lastAt < keepaliveMs) return null
      lastKey = key
      lastAt = now
      return payload
    },
    reset() { lastKey = null; lastAt = -Infinity },
  }
}

// ── Round-end lag telemetry ───────────────────────────────────────────────

const HIST_MAX_MS = 2000

/** Percentile `p` (0..1) of a 1 ms histogram; null when it is empty. */
export function histPercentile(hist, count, p) {
  if (!count) return null
  const want = Math.max(1, Math.ceil(count * p))
  let seen = 0
  for (let ms = 0; ms < hist.length; ms++) {
    seen += hist[ms]
    if (seen >= want) return ms
  }
  return hist.length - 1
}

function createHistogram() {
  const hist = new Uint32Array(HIST_MAX_MS + 1)
  let count = 0
  return {
    add(ms) {
      if (!Number.isFinite(ms) || ms < 0) return
      hist[Math.min(HIST_MAX_MS, Math.round(ms))]++
      count++
    },
    pct: (p) => histPercentile(hist, count, p),
    count: () => count,
  }
}

/**
 * Collects one round's frame times, snapshot gaps, reorders and long tasks
 * for the round-end `realtime_net` event. Fixed memory (two histograms).
 * Frame times above 250 ms (a backgrounded tab) are left out of the fps.
 */
export function createNetMeter() {
  const frames = createHistogram()
  const gaps = createHistogram()
  let lastSnapAt = null
  let reorders = 0
  let longTasks = 0
  let playMs = 0
  return {
    frame(intervalMs) {
      if (!(intervalMs > 0) || intervalMs > 250) return
      frames.add(intervalMs)
      playMs += intervalMs
    },
    snapshot(at) {
      if (lastSnapAt != null) gaps.add(at - lastSnapAt)
      lastSnapAt = at
    },
    pause() { lastSnapAt = null },
    reorder() { reorders++ },
    longTask() { longTasks++ },
    summary() {
      const f50 = frames.pct(0.5)
      const f95 = frames.pct(0.95)
      return {
        frames: frames.count(),
        play_s: Math.round(playMs / 1000),
        fps_p50: f50 ? Math.round(1000 / f50) : null,
        fps_p5: f95 ? Math.round(1000 / f95) : null,
        gap_p50_ms: gaps.pct(0.5),
        gap_p95_ms: gaps.pct(0.95),
        snaps: gaps.count(),
        reorders,
        long_tasks: longTasks,
      }
    },
  }
}

const ICE_TYPES = ['host', 'srflx', 'prflx', 'relay']

/**
 * The selected ICE candidate pair from `RTCPeerConnection.getStats()` entries:
 * `{ local, remote, path }` where each is host | srflx | prflx | relay and
 * `path` is the most indirect of the two (relay > srflx/prflx > host).
 * Null when no pair has been selected yet.
 * @param {Iterable<any>} reports  the RTCStatsReport's values
 */
export function selectedPairTypes(reports) {
  const byId = new Map()
  for (const r of reports) if (r?.id) byId.set(r.id, r)
  let pair = null
  for (const r of byId.values()) {
    if (r.type === 'transport' && r.selectedCandidatePairId) pair = byId.get(r.selectedCandidatePairId) ?? pair
  }
  if (!pair) {
    for (const r of byId.values()) {
      if (r.type === 'candidate-pair' && r.state === 'succeeded' && (r.selected || r.nominated)) { pair = r; break }
    }
  }
  if (!pair) return null
  const kind = (id) => {
    const t = byId.get(id)?.candidateType
    return ICE_TYPES.includes(t) ? t : 'unknown'
  }
  const local = kind(pair.localCandidateId)
  const remote = kind(pair.remoteCandidateId)
  const rank = (t) => (t === 'relay' ? 3 : t === 'srflx' || t === 'prflx' ? 2 : t === 'host' ? 1 : 0)
  const path = rank(local) >= rank(remote) ? local : remote
  return { local, remote, path: path === 'prflx' ? 'srflx' : path }
}

/**
 * Browser and OS family from a user-agent string: coarse names only, no
 * versions or device models, so the event carries nothing that identifies a person.
 */
export function deviceFamily(ua = '') {
  const s = String(ua)
  const os = /iPhone|iPad|iPod/.test(s) ? 'ios'
    : /Android/.test(s) ? 'android'
      : /CrOS/.test(s) ? 'chromeos'
        : /Mac OS X|Macintosh/.test(s) ? 'macos'
          : /Windows/.test(s) ? 'windows'
            : /Linux/.test(s) ? 'linux' : 'other'
  const browser = /SamsungBrowser/.test(s) ? 'samsung'
    : /EdgA?\/|EdgiOS/.test(s) ? 'edge'
      : /FxiOS|Firefox\//.test(s) ? 'firefox'
        : /CriOS|Chrome\/|Chromium\//.test(s) ? 'chrome'
          : /Safari\//.test(s) || os === 'ios' ? 'safari' : 'other'
  return { browser, os }
}

/**
 * A page's snapshot as it goes on the wire: `q` (order) and `st` (sim clock, ms)
 * belong to the loop and replace any page field of the same name.
 */
export function stampSnapshot(snapshot, seq, simMs) {
  return { ...snapshot, q: seq, st: Math.round(simMs) }
}
