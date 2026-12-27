import * as THREE from 'three'
import { HOLES } from '../../lib/minigolfCourses'
import { BALL_R } from '../../lib/minigolfPhysics'
import {
  K, FOV_DEG, courseToWorld, heightAt, rayToCourse, solveTeeCamera, behindCamera, flyInPose,
  restingRig, stepRig, hidesBall, easePose, poseSettled, easeAlpha,
} from '../../lib/minigolf3dLogic'
import { buildHole, readPalette } from './buildHole'
import { RING_INNER, RING_OUTER, POINTER_LEN, POP_MS, bandPop, powerBand, ringArc } from '../../lib/minigolfAimLogic'

// The imperative half of the 3D Minigolf view: owns the WebGL renderer, the
// scene and the cameras (behind the ball, the whole hole, the fly-in), and draws ONLY when something moved. The
// React wrapper (MinigolfCourse3D) just feeds it the hole, balls, aim and
// effects. Nothing here reads or writes game state.

const R0 = BALL_R * K * 1.6          // ball radius in world units
const TRAIL_N = 10
const BURST_N = 16
const BURST_MS = 650
const SINK_MS = 700
const EASE_RATE = 5                  // camera easing between views, 1/s
const RIG_RATE = 16                  // behind the ball the rig already lags, 1/s
const SWAP_MS = 800                  // how long a change of view keeps the slower ease

const mix = (t) => t * t * (3 - 2 * t)
const clamp01 = (v) => Math.max(0, Math.min(1, v))

export class GolfStage {
  /**
   * @param {HTMLElement} host element the canvas is appended to
   * @param {{ onFail?: () => void }} [opts]
   * @throws when WebGL is unavailable (the caller shows a static notice)
   */
  constructor(host, { onFail } = {}) {
    this.host = host
    this.onFail = onFail
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.canvas = this.renderer.domElement
    Object.assign(this.canvas.style, { width: '100%', height: '100%', display: 'block', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' })
    host.appendChild(this.canvas)
    this.canvas.addEventListener('webglcontextlost', this.onContextLost)

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 0.1, 200)
    this.raycaster = new THREE.Raycaster()
    this.dynamic = new THREE.Group()
    this.scene.add(this.dynamic)

    this.hole = null
    this.built = null
    this.number = 1
    this.p = null
    this.sig = ''
    this.pose = null
    this.needSnap = true
    this.rig = null
    this.held = false
    this.flyPending = false
    this.flyMs = null
    this.behind = false
    this.swapAt = 0
    this.teeCache = new Map()
    this.raf = 0
    this.lastT = 0
    this.w = 0
    this.h = 0
    this.sinkKey = null
    this.sinkStart = 0
    this.burstKey = null
    this.burstStart = 0
    this.disposed = false

    this.palette = readPalette()
    this.applyPalette()
    this.makeDynamic()

    /** What the aim hook may do with the view. */
    this.surface = {
      el: this.canvas,
      toCourse: this.toCourse,
      isMap: () => this.p?.cam?.mode === 'map',
      heading: () => this.rig?.yaw ?? -Math.PI / 2,
      hold: (on) => { this.held = on; this.requestDraw() },
      look: (turn) => this.turnTo((this.rig?.yaw ?? 0) + turn, true),
      face: (yaw) => this.turnTo(yaw, false),
      skipIntro: () => this.skipIntro(),
    }
  }

  turnTo(yaw, cut) {
    if (!this.rig) return
    this.rig = { ...this.rig, userYaw: true, target: yaw, yaw: cut ? yaw : this.rig.yaw }
    this.requestDraw()
  }

  /** End the fly-in; true if one was running. */
  skipIntro() {
    const running = this.flyMs != null
    this.flyPending = false
    this.flyMs = null
    if (running) { this.needSnap = true; this.requestDraw() }
    return running
  }

  onContextLost = (e) => {
    e.preventDefault()
    this.onFail?.()
  }

  applyPalette() {
    this.scene.background = this.palette.sky
    this.renderer.toneMappingExposure = this.palette.dark ? 1.3 : 1.0
  }

  /** Re-read the theme tokens and rebuild what depends on them. */
  retheme() {
    this.palette = readPalette()
    this.applyPalette()
    this.teeCache.clear()
    if (this.hole) this.rebuild()
    this.sig = ''
    if (this.p) this.update(this.p)
  }

  // ── dynamic parts: balls, aim, trail, burst, sink ball ──
  makeDynamic() {
    const g = this.dynamic
    this.balls = new Map()
    this.ballGeo = new THREE.SphereGeometry(R0, 32, 20)
    this.ringGeo = new THREE.TorusGeometry(R0 * 1.01, 0.04, 8, 32)

    this.trail = Array.from({ length: TRAIL_N }, () => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(R0 * 0.55, 14), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))
      m.rotation.x = -Math.PI / 2; m.visible = false
      g.add(m)
      return m
    })

    // Aim: the power ring (minigolfAimLogic). A track ring, a fill that grows
    // clockwise from the shot direction, a fixed-length pointer and a soft
    // disc under the ball. Drawn on top of the turf so rails never hide it.
    const aim = new THREE.Group(); aim.visible = false; aim.renderOrder = 20; g.add(aim)
    const top = (o = {}) => new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, ...o })
    this.aimMat = { rim: top({ opacity: 0.5 }), track: top({ opacity: 0.85 }), fill: top({ opacity: 1 }), pointer: top({ opacity: 1 }), glow: top({ opacity: 0.16 }) }
    const flat = (geo) => { geo.rotateX(-Math.PI / 2); return geo }
    // A dark rim outlines the ring so a green fill still reads on green turf.
    this.aimRim = new THREE.Mesh(flat(new THREE.RingGeometry(R0 * (RING_INNER - 0.16), R0 * (RING_OUTER + 0.16), 48)), this.aimMat.rim)
    this.aimTrack = new THREE.Mesh(flat(new THREE.RingGeometry(R0 * RING_INNER, R0 * RING_OUTER, 48)), this.aimMat.track)
    this.aimFill = new THREE.Mesh(flat(new THREE.RingGeometry(R0 * RING_INNER, R0 * RING_OUTER, 8, 1, 0, 0.01)), this.aimMat.fill)
    this.aimGlow = new THREE.Mesh(flat(new THREE.CircleGeometry(R0 * RING_INNER * 0.98, 32)), this.aimMat.glow)
    // Pointer: a small triangle whose base sits on the outer edge, tip POINTER_LEN radii out.
    const tri = new THREE.Shape([new THREE.Vector2(0, -R0 * 0.42), new THREE.Vector2(R0 * POINTER_LEN, 0), new THREE.Vector2(0, R0 * 0.42)])
    this.aimPointer = new THREE.Mesh(flat(new THREE.ShapeGeometry(tri)), this.aimMat.pointer)
    const layers = [this.aimGlow, this.aimRim, this.aimTrack, this.aimFill, this.aimPointer]
    layers.forEach((m, i) => { m.renderOrder = 20 + i; aim.add(m) })
    this.aimKey = ''
    this.aimBand = null
    this.aimPopAt = 0
    this.aim = aim

    this.burstMat = new THREE.MeshBasicMaterial({ transparent: true })
    const burstGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07)
    this.burst = Array.from({ length: BURST_N }, () => {
      const m = new THREE.Mesh(burstGeo, this.burstMat)
      m.visible = false
      g.add(m)
      return m
    })

    this.sinkBall = this.makeBall()
    this.sinkBall.group.visible = false
  }

  makeBall() {
    const body = new THREE.Mesh(this.ballGeo, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0 }))
    body.castShadow = true
    const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshStandardMaterial({ roughness: 0.5 }))
    ring.rotation.x = Math.PI / 2
    const group = new THREE.Group()
    group.add(body, ring)
    this.dynamic.add(group)
    return { group, body, ring }
  }

  paintBall(ball, seat, dim) {
    const P = this.palette
    ball.body.material.color.copy(P.ball)
    ball.body.material.transparent = dim
    ball.body.material.opacity = dim ? 0.3 : 1
    ball.ring.material.color.copy(P.seat[seat % 4])
    ball.ring.material.transparent = dim
    ball.ring.material.opacity = dim ? 0.3 : 1
  }

  // ── hole ──
  rebuild() {
    if (this.built) {
      this.scene.remove(this.built.group)
      this.built.dispose()
    }
    this.built = buildHole(this.hole, this.number, this.palette)
    this.scene.add(this.built.group)
  }

  setHole(hole, p) {
    this.hole = hole
    // The flag shows the hole's number in the course being played (falls back
    // to its place in HOLES).
    this.number = p.number ?? HOLES.indexOf(hole) + 1
    this.rebuild()
    this.needSnap = true
    this.rig = null
    this.held = false
    this.flyPending = true
    this.flyMs = null
    // Effects of the previous hole must not replay on this one.
    this.sinkKey = p.sink?.key ?? null
    this.burstKey = p.burst?.key ?? null
  }

  resize(w, h) {
    if (w < 2 || h < 2 || (w === this.w && h === this.h)) return
    this.w = w; this.h = h
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.needSnap = true
    this.sig = ''
    if (this.p) this.update(this.p)
    else this.requestDraw()
  }

  /** Client pixel → course coordinates (raycast onto the turf plane), for the aim hook. */
  toCourse = (clientX, clientY) => {
    const r = this.canvas.getBoundingClientRect()
    if (!r.width || !r.height) return null
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -(((clientY - r.top) / r.height) * 2 - 1))
    this.camera.updateMatrixWorld()
    this.raycaster.setFromCamera(ndc, this.camera)
    const { origin, direction } = this.raycaster.ray
    return rayToCourse(origin, direction, 0)
  }

  teePose(landscape) {
    const aspect = this.w && this.h ? this.w / this.h : 0.6
    const key = `${this.hole.id}|${aspect.toFixed(3)}|${landscape ? 1 : 0}`
    let pose = this.teeCache.get(key)
    if (!pose) { pose = solveTeeCamera(this.hole, { aspect, landscape }); this.teeCache.set(key, pose) }
    return pose
  }

  /**
   * Feed the latest props. Cheap when nothing visible changed: a signature of
   * everything that is drawn gates the scene update and the draw.
   */
  update(p) {
    if (this.disposed) return
    this.p = p
    if (p.hole !== this.hole || (p.number != null && p.number !== this.number)) { this.setHole(p.hole, p); this.sig = '' }
    const b = this.built
    const sig = [
      this.w, this.h, p.landscape ? 1 : 0, p.reduced ? 1 : 0,
      b.hasMovers ? Math.round(p.t * 120) : 0,
      p.balls.map(x => `${x.key}:${x.x.toFixed(2)},${x.y.toFixed(2)},${x.seat},${x.dim ? 1 : 0},${x.scale ?? 1}`).join('|'),
      p.aim ? `${p.aim.x},${p.aim.y},${p.aim.angle.toFixed(4)},${p.aim.power.toFixed(3)}` : '',
      p.trail ? p.trail.map(t => `${t.x.toFixed(1)},${t.y.toFixed(1)}`).join('|') : '',
      p.flashBumper, p.burst?.key ?? '', p.sink?.key ?? '', p.cam?.mode ?? 'over',
      Math.round((p.cam?.vx ?? 0) * 10), Math.round((p.cam?.vy ?? 0) * 10),
      (p.cam?.face ?? 0).toFixed(3), p.cam?.ready === false ? 0 : 1,
    ].join(';')
    if (sig === this.sig) return
    this.sig = sig
    this.apply(p)
    this.requestDraw()
  }

  apply(p) {
    const { hole, built: b, palette: P } = this
    const hAt = (x, y) => heightAt(hole, x, y)
    const place = (obj, x, y, lift = 0) => { const w = courseToWorld(x, y); obj.position.set(w.x, hAt(x, y) + R0 - lift, w.z) }

    if (b.hasMovers) b.syncMovers(p.t)

    // balls
    const live = new Set()
    for (const x of p.balls) {
      live.add(x.key)
      let ball = this.balls.get(x.key)
      if (!ball) { ball = this.makeBall(); this.balls.set(x.key, ball) }
      this.paintBall(ball, x.seat, !!x.dim)
      place(ball.group, x.x, x.y)
      ball.group.scale.setScalar(x.scale ?? 1)
    }
    for (const [key, ball] of this.balls) {
      if (live.has(key)) continue
      this.dynamic.remove(ball.group)
      ball.body.material.dispose(); ball.ring.material.dispose()
      this.balls.delete(key)
    }

    // trail
    const tr = p.trail || []
    this.trail.forEach((m, i) => {
      const t = tr[i]
      m.visible = !!t
      if (!t) return
      const w = courseToWorld(t.x, t.y)
      m.position.set(w.x, hAt(t.x, t.y) + 0.03, w.z)
      m.material.color.copy(P.seat[t.seat % 4])
      m.material.opacity = ((i + 1) / tr.length) * 0.55
    })

    // bumper flash
    b.bumpers.forEach(({ group, postMat }, i) => {
      const on = p.flashBumper === i
      group.scale.setScalar(on ? 1.12 : 1)
      postMat.emissiveIntensity = on ? 0.7 : 0
    })

    this.applyAim(p.aim)

    // sink: the ball drops in, the flag lifts, rings pulse out
    const sinkKey = p.sink?.key ?? null
    if (sinkKey !== this.sinkKey) {
      this.sinkKey = sinkKey
      this.sinkStart = performance.now()
      if (!sinkKey) this.resetSink()
    }
    // burst
    const burstKey = p.burst?.key ?? null
    if (burstKey !== this.burstKey) {
      this.burstKey = burstKey
      this.burstStart = performance.now()
      if (!burstKey) this.burst.forEach(m => { m.visible = false })
    }

    // A shot or another view ends the fly-in.
    const mode = p.cam?.mode ?? 'over'
    if (mode === 'follow' || mode === 'map') { this.flyPending = false; this.flyMs = null }
    if (mode !== 'aim') this.held = false
    const behind = mode === 'aim' || mode === 'follow'
    if (behind !== this.behind) { this.behind = behind; this.swapAt = performance.now() }
  }

  /** The pose the view is heading for this frame; `more` while it keeps moving on its own. */
  wantedPose(now, dt) {
    const { p, hole } = this
    const mode = p.cam?.mode ?? 'over'
    const ball = p.balls[0]
    if ((mode !== 'aim' && mode !== 'follow') || !ball) return { pose: this.teePose(p.landscape), more: false, rate: EASE_RATE }

    const face = p.cam.face ?? -Math.PI / 2
    if (!this.rig) this.rig = restingRig(ball.x, ball.y, face)
    const next = stepRig(this.rig, { x: ball.x, y: ball.y, face, moving: mode === 'follow', vx: p.cam.vx, vy: p.cam.vy, held: this.held || !!p.aim && !this.rig.userYaw }, dt, p.reduced)
    const { busy, ...rig } = next
    this.rig = rig

    // The fly-in waits until nothing covers the course.
    if (this.flyPending && mode === 'aim' && p.cam.ready !== false) {
      this.flyPending = false
      this.flyMs = p.reduced ? null : 0
    }
    if (this.flyMs != null) {
      // Counted in frames drawn, not wall time: the first frame of a hole can
      // stall on shader compiles and would otherwise eat the whole fly-in.
      const pose = flyInPose(hole, face, this.flyMs)
      this.flyMs = pose ? this.flyMs + dt * 1000 : null
      if (pose) return { pose, more: true, rate: 0 }
    }
    return { pose: behindCamera(hole, rig.x, rig.y, rig.yaw), more: busy, rate: now - this.swapAt < SWAP_MS ? EASE_RATE : RIG_RATE }
  }

  /** Fade a tall obstacle while it stands between the camera and the ball. */
  clearView() {
    const ball = this.p?.balls[0]
    for (const t of this.built.tall ?? []) {
      let hidden = false
      if (ball) {
        const w = courseToWorld(ball.x, ball.y)
        hidden = hidesBall(this.camera.position, { x: w.x, y: heightAt(this.hole, ball.x, ball.y) + R0, z: w.z }, t)
      }
      t.group.traverse((o) => {
        if (!o.material) return
        o.material.transparent = true
        o.material.opacity = hidden ? 0.25 : 1
      })
    }
  }

  applyAim(a) {
    const { hole, palette: P } = this
    this.aim.visible = !!a
    if (!a) { this.aimBand = null; return }
    const w = courseToWorld(a.x, a.y)
    this.aim.position.set(w.x, heightAt(hole, a.x, a.y) + 0.012, w.z)
    const band = powerBand(a.power)
    // Crossing into a new band pops the ring once (skipped under reduced motion).
    if (this.aimBand && band.id !== this.aimBand && !this.p?.reduced) this.aimPopAt = performance.now()
    this.aimBand = band.id
    const color = P.power[band.id]
    for (const k of ['fill', 'pointer', 'glow']) this.aimMat[k].color.copy(color)
    this.aimMat.track.color.copy(P.ringTrack)
    this.aimMat.rim.color.copy(P.ringRim)
    // Rebuild the fill arc when the aim moved enough to see. The ring is built
    // in the XY plane and laid flat (rotateX −90°), which maps an XY angle θ to
    // the course angle −θ; so a course arc [start, start + sweep] is the XY
    // arc [−start − sweep, −start].
    const { start, sweep } = ringArc(a.angle, a.power)
    const key = `${start.toFixed(3)}|${sweep.toFixed(3)}`
    if (key !== this.aimKey) {
      this.aimKey = key
      this.aimFill.geometry.dispose()
      const geo = new THREE.RingGeometry(R0 * RING_INNER, R0 * RING_OUTER, Math.max(8, Math.ceil(64 * sweep / (Math.PI * 2))), 1, -start - sweep, sweep)
      geo.rotateX(-Math.PI / 2)
      this.aimFill.geometry = geo
    }
    // Pointer: rotate the +X triangle to the shot direction, base on the outer edge.
    this.aimPointer.rotation.y = -a.angle
    this.aimPointer.position.set(Math.cos(a.angle) * R0 * RING_OUTER, 0, Math.sin(a.angle) * R0 * RING_OUTER)
    this.stepAim(performance.now())
  }

  /** The ring's timed touches: the band pop and the MAX pulse. True while one runs. */
  stepAim(now) {
    if (!this.aim.visible) return false
    const reduced = !!this.p?.reduced
    const popMs = this.aimPopAt ? now - this.aimPopAt : 0
    const s = reduced ? 1 : bandPop(popMs)
    this.aim.scale.setScalar(s)
    const max = this.aimBand === 'max'
    this.aimMat.glow.opacity = max && !reduced ? 0.2 + 0.14 * (0.5 + 0.5 * Math.sin(now / 1000 * 12)) : max ? 0.3 : 0.16
    if (popMs >= POP_MS) this.aimPopAt = 0
    return (!reduced && max) || (!!this.aimPopAt && !reduced)
  }

  resetSink() {
    const b = this.built
    this.sinkBall.group.visible = false
    b.flagGroup.position.y = 0
    b.flagGroup.rotation.z = 0
    b.pulses.forEach(m => { m.visible = false })
  }

  /** Advance the timed effects; returns true while any is still running. */
  stepEffects(now) {
    const p = this.p
    let more = false
    const b = this.built
    const reduced = !!p?.reduced

    if (p?.sink && this.sinkKey) {
      const prog = reduced ? 1 : clamp01((now - this.sinkStart) / SINK_MS)
      const e = mix(prog)
      const ball = this.sinkBall
      const seat = p.sink.seat ?? 0
      this.paintBall(ball, seat, false)
      ball.group.visible = true
      ball.group.position.set(b.cupPos.x, b.cupPos.y + R0 * (1 - 2.1 * e), b.cupPos.z)
      b.flagGroup.position.y = 0.32 * e
      b.flagGroup.rotation.z = -0.22 * e
      b.pulses.forEach((m, i) => {
        m.visible = true
        m.material.color.copy(this.palette.accent)
        if (reduced) { m.scale.setScalar(1); m.material.opacity = [0.5, 0.28, 0.12][i]; return }
        const s = clamp01(prog * 1.3 - i * 0.12)
        m.scale.setScalar(0.5 + s * 0.7)
        m.material.opacity = (1 - s) * [0.55, 0.4, 0.3][i] * (prog > 0 ? 1 : 0)
      })
      if (prog < 1) more = true
    }

    if (p?.burst && this.burstKey && !reduced) {
      const prog = clamp01((now - this.burstStart) / BURST_MS)
      const c = b.cupPos
      this.burstMat.color.copy(this.palette.seat[(p.burst.seat ?? 0) % 4])
      this.burstMat.opacity = 1 - prog
      this.burst.forEach((m, i) => {
        const a = (i / BURST_N) * Math.PI * 2
        const r = (46 * K) * (1 - (1 - prog) * (1 - prog))
        m.visible = prog < 1
        m.position.set(c.x + Math.cos(a) * r, c.y + 0.1 + Math.sin(prog * Math.PI) * 0.5, c.z + Math.sin(a) * r)
        m.rotation.set(prog * 6, prog * 4 + i, 0)
      })
      if (prog < 1) more = true
    } else if (this.burst[0].visible) {
      this.burst.forEach(m => { m.visible = false })
    }
    return more
  }

  requestDraw() {
    if (this.raf || this.disposed) return
    this.raf = requestAnimationFrame(this.frame)
  }

  frame = (now) => {
    this.raf = 0
    if (this.disposed || !this.built) return
    const dt = this.lastT ? Math.min(0.1, (now - this.lastT) / 1000) : 1 / 60
    this.lastT = now
    let more = this.stepEffects(performance.now())
    if (this.stepAim(performance.now())) more = true

    if (this.p) {
      const want = this.wantedPose(now, dt)
      if (want.more) more = true
      if (!this.pose || this.needSnap || this.p.reduced || !want.rate) {
        this.pose = want.pose
        this.needSnap = false
      } else {
        this.pose = easePose(this.pose, want.pose, easeAlpha(dt, want.rate))
        if (poseSettled(this.pose, want.pose)) this.pose = want.pose
        else more = true
      }
      const { pos, look, up, fov = FOV_DEG } = this.pose
      this.camera.position.set(pos.x, pos.y, pos.z)
      this.camera.up.set(up.x, up.y, up.z)
      this.camera.lookAt(look.x, look.y, look.z)
      if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix() }
      this.clearView()
    }
    this.renderer.render(this.scene, this.camera)
    if (more) this.requestDraw()
    else this.lastT = 0
  }

  dispose() {
    this.disposed = true
    if (this.raf) cancelAnimationFrame(this.raf)
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost)
    if (this.built) { this.scene.remove(this.built.group); this.built.dispose() }
    this.dynamic.traverse((o) => {
      o.geometry?.dispose()
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []
      mats.forEach(m => m.dispose())
    })
    for (const m of [this.ballGeo, this.ringGeo]) m.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.canvas.remove()
  }
}
