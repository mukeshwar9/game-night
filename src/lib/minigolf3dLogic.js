// @ts-check
// minigolf3dLogic.js — pure geometry for the 3D Minigolf view (no DOM, no three).
//
// The 3D view is a renderer swap: the sim stays the 2D one in minigolfPhysics.js
// and every position below is a course coordinate (360×600) mapped into world
// space. Heights are cosmetic — the physics already applies a slope's push — so
// nothing here may feed back into a replay.
//
// World space: x right, y up, z toward the tee (course y). One world unit is 40
// course units. Cameras are plain { pos, look, up } poses so they can be solved,
// eased and tested without a GL context.

import { COURSE_W, COURSE_H } from './minigolfCourses'

export const K = 1 / 40
export const RISE = 1.1
export const FOV_DEG = 36
const TEE_PITCH = 0.98
// The behind-the-ball rig, in world units. The wider lens keeps the ball in the
// lower third of a portrait view while the green ahead stays readable.
const BEHIND_DIST = 5
const BEHIND_HEIGHT = 3
const BEHIND_AHEAD = 175 * K
export const BEHIND_FOV = 52
/** Seconds the camera rests after a ball stops before it turns to the next shot. */
export const SETTLE_S = 0.35
/** Below this ball speed (course units per 6 path steps) a heading is noise. */
export const CHASE_MIN = 3
// Where a hole may sit inside the view: the HUD lives outside the canvas, so the
// bands only keep a small margin.
const FIT_Y = 0.9
const FIT_X = 0.94

/** @typedef {{ x: number, y: number, z: number }} Vec3 */
/** @typedef {{ pos: Vec3, look: Vec3, up: Vec3, fov?: number }} CameraPose */

/** @param {number} x @param {number} y */
export const courseToWorld = (x, y) => ({ x: (x - COURSE_W / 2) * K, z: (y - COURSE_H / 2) * K })

/** @param {number} X @param {number} Z */
export const worldToCourse = (X, Z) => ({ x: X / K + COURSE_W / 2, y: Z / K + COURSE_H / 2 })

const smooth = (/** @type {number} */ t) => t * t * (3 - 2 * t)

/**
 * Cosmetic surface height at a course point: slopes become ramps that ease in
 * and out, sideways slopes a camber across their band.
 * @param {{ zones?: any[] }} hole @param {number} x @param {number} y
 */
export function heightAt(hole, x, y) {
  let h = 0
  for (const z of hole.zones || []) {
    if (z.t !== 'slope') continue
    const [rx, ry, rw, rh] = z.r
    if (x < rx - 40 || x > rx + rw + 40) continue
    if (z.ay > 0) h += y <= ry ? RISE : y >= ry + rh ? 0 : RISE * smooth((ry + rh - y) / rh)
    else if (z.ay < 0) h += y >= ry + rh ? RISE : y <= ry ? 0 : RISE * smooth((y - ry) / rh)
    else if (y >= ry - 4 && y <= ry + rh + 4) {
      const u = Math.min(1, Math.max(0, (x - rx) / rw))
      h += RISE * 0.6 * smooth(z.ax > 0 ? 1 - u : u)
    }
  }
  return h
}

export const zoneDip = (type) =>
  type === 'water' || type === 'tide' ? -0.16 : type === 'sand' || type === 'dune' ? -0.04 : type === 'wetsand' ? -0.02 : 0

/**
 * Where a camera ray meets the horizontal plane y = planeY, as course
 * coordinates. Null when the ray points away from the plane.
 * @param {Vec3} origin @param {Vec3} dir @param {number} [planeY]
 */
export function rayToCourse(origin, dir, planeY = 0) {
  if (Math.abs(dir.y) < 1e-9) return null
  const s = (planeY - origin.y) / dir.y
  if (s <= 0) return null
  return worldToCourse(origin.x + dir.x * s, origin.z + dir.z * s)
}

// ── small vector helpers ────────────────────────────────────────────────────
const sub = (/** @type {Vec3} */ a, /** @type {Vec3} */ b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const dot = (/** @type {Vec3} */ a, /** @type {Vec3} */ b) => a.x * b.x + a.y * b.y + a.z * b.z
const cross = (/** @type {Vec3} */ a, /** @type {Vec3} */ b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x })
const norm = (/** @type {Vec3} */ a) => { const l = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l } }

/**
 * Perspective projection of world points to normalised device coordinates for a
 * pose — the same maths a three PerspectiveCamera does, kept here so the camera
 * fit can be solved and tested without a renderer. Null when behind the camera.
 * @param {CameraPose} pose @param {number} fovDeg vertical field of view @param {number} aspect
 */
export function makeProjector(pose, fovDeg, aspect) {
  const f = norm(sub(pose.look, pose.pos))
  const right = norm(cross(f, pose.up))
  const u = cross(right, f)
  const tan = Math.tan((fovDeg * Math.PI) / 360)
  return (/** @type {Vec3} */ p) => {
    const v = sub(p, pose.pos)
    const zc = dot(v, f)
    if (zc < 0.05) return null
    return { x: dot(v, right) / (zc * tan * aspect), y: dot(v, u) / (zc * tan) }
  }
}

/**
 * The tee camera: behind the tee at a fixed pitch, with distance and aim point
 * solved so the whole hole fits the view at any aspect. In landscape the camera
 * rolls so the hole's long axis runs across the screen, matching the 2D view
 * (cup on the left, tee on the right).
 * @param {{ bounds: number[][][] }} hole @param {{ aspect: number, landscape?: boolean }} opts
 * @returns {CameraPose}
 */
export function solveTeeCamera(hole, { aspect, landscape = false }) {
  const pts = hole.bounds.flat()
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
  const x0 = Math.min(...xs) - 16, x1 = Math.max(...xs) + 16
  const y0 = Math.min(...ys) - 16, y1 = Math.max(...ys) + 16
  /** @type {Vec3[]} */
  const corners = []
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const h of [0, 1.3]) {
    const w = courseToWorld(x, y)
    corners.push({ x: w.x, y: h, z: w.z })
  }
  const mid = courseToWorld((x0 + x1) / 2, (y0 + y1) / 2)
  const up = landscape ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 }
  // Ground directions of screen-up and screen-right under that roll.
  const gu = landscape ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: -1 }
  const gr = landscape ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 }
  const sp = Math.sin(TEE_PITCH), cp = Math.cos(TEE_PITCH)

  let tx = mid.x, tz = mid.z
  /** @param {number} dist */
  const place = (dist) => {
    /** @type {CameraPose} */
    const pose = { pos: { x: tx, y: sp * dist, z: tz + cp * dist }, look: { x: tx, y: 0, z: tz }, up }
    const project = makeProjector(pose, FOV_DEG, aspect)
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9
    for (const c of corners) {
      const v = project(c)
      if (!v) return { pose, w: 1e9, h: 1e9, cx: 0, cy: 0 }
      minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x)
      minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y)
    }
    return { pose, w: maxX - minX, h: maxY - minY, cx: (maxX + minX) / 2, cy: (maxY + minY) / 2 }
  }
  /** Re-centre the look point so the hole's projected box is centred. @param {number} dist */
  const centre = (dist) => {
    for (let k = 0; k < 8; k++) {
      const r = place(dist)
      tx += (gu.x * r.cy + gr.x * r.cx) * dist * 0.3
      tz += (gu.z * r.cy + gr.z * r.cx) * dist * 0.3
    }
    return place(dist)
  }

  let lo = 3, hi = 80
  for (let it = 0; it < 24; it++) {
    const dist = (lo + hi) / 2
    const r = centre(dist)
    if (r.h > 2 * FIT_Y || r.w > 2 * FIT_X) lo = dist; else hi = dist
  }
  return centre(hi).pose
}

/**
 * Low behind the ball, looking along `yaw` (a course angle: 0 = +x, −π/2 = up
 * the course).
 * @param {{ zones?: any[] }} hole @param {number} x @param {number} y ball, course coords
 * @param {number} yaw
 * @returns {CameraPose}
 */
export function behindCamera(hole, x, y, yaw) {
  const ux = Math.cos(yaw), uz = Math.sin(yaw)
  const b = courseToWorld(x, y), by = heightAt(hole, x, y)
  return {
    pos: { x: b.x - ux * BEHIND_DIST, y: by + BEHIND_HEIGHT, z: b.z - uz * BEHIND_DIST },
    look: { x: b.x + ux * BEHIND_AHEAD, y: by, z: b.z + uz * BEHIND_AHEAD },
    up: { x: 0, y: 1, z: 0 },
    fov: BEHIND_FOV,
  }
}

/** Shortest signed turn from angle a to angle b. @param {number} a @param {number} b */
export function angleDiff(a, b) {
  const d = (b - a) % (Math.PI * 2)
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d
}

/**
 * Where the behind-ball camera stands and faces. `face` is the heading it turns
 * to by itself; `userYaw` holds a heading the player chose (look-around or
 * keyboard aim) until the ball moves.
 * @typedef {{ x: number, y: number, yaw: number, target: number, face: number, settle: number, userYaw: boolean }} Rig
 */

/** @param {number} x @param {number} y @param {number} face @returns {Rig} */
export const restingRig = (x, y, face) => ({ x, y, yaw: face, target: face, face, settle: 0, userYaw: false })

/**
 * Advance the rig one frame: a lagged chase while the ball rolls, a short rest,
 * then a turn to `face`. Nothing turns while the player holds a pull. With
 * reduced motion the heading never sweeps: it holds through the roll and cuts.
 * @param {Rig} rig
 * @param {{ x: number, y: number, face: number, moving: boolean, vx?: number, vy?: number, held?: boolean }} ball
 * @param {number} dt seconds @param {boolean} [reduced]
 * @returns {Rig & { busy: boolean }}
 */
export function stepRig(rig, ball, dt, reduced = false) {
  const r = { ...rig }
  if (ball.face !== r.face) { r.face = ball.face; r.userYaw = false }
  const follow = reduced ? 1 : easeAlpha(dt, 7)
  r.x += (ball.x - r.x) * follow
  r.y += (ball.y - r.y) * follow
  if (ball.moving) {
    r.userYaw = false
    r.settle = reduced ? 0 : SETTLE_S
    if (!reduced && Math.hypot(ball.vx ?? 0, ball.vy ?? 0) > CHASE_MIN) r.target = Math.atan2(ball.vy ?? 0, ball.vx ?? 0)
  } else if (ball.held) r.target = r.yaw
  else if (!r.userYaw) {
    if (r.settle > 0) r.settle = Math.max(0, r.settle - dt)
    else r.target = r.face
  }
  const turn = angleDiff(r.yaw, r.target)
  const done = reduced || Math.abs(turn) < 0.002
  r.yaw = done ? r.target : r.yaw + turn * easeAlpha(dt, ball.moving ? 1.6 : 5)
  const arrived = Math.abs(ball.x - r.x) < 0.1 && Math.abs(ball.y - r.y) < 0.1
  if (arrived) { r.x = ball.x; r.y = ball.y }
  return { ...r, busy: !done || !arrived || (!ball.moving && !ball.held && !r.userYaw && (r.settle > 0 || r.target !== r.face)) }
}

/** The hole-start fly-in: rest on the cup, then glide back to the tee. */
export const FLY_HOLD_MS = 500
export const FLY_MS = 1500

/**
 * The fly-in pose `ms` after it began, or null once it is over.
 * @param {{ cup: number[], tee: number[], zones?: any[] }} hole @param {number} yaw heading off the tee
 * @param {number} ms
 */
export function flyInPose(hole, yaw, ms) {
  if (ms >= FLY_HOLD_MS + FLY_MS) return null
  const t = smooth(Math.max(0, ms - FLY_HOLD_MS) / FLY_MS)
  return easePose(behindCamera(hole, hole.cup[0], hole.cup[1], yaw), behindCamera(hole, hole.tee[0], hole.tee[1], yaw), t)
}

/**
 * Whether an upright cylinder (a tall obstacle) stands between the camera and
 * the ball.
 * @param {Vec3} eye @param {Vec3} ball @param {{ x: number, z: number, r: number, top: number }} c
 */
export function hidesBall(eye, ball, c) {
  const dx = ball.x - eye.x, dz = ball.z - eye.z
  const len2 = dx * dx + dz * dz
  if (!len2) return false
  const u = Math.max(0, Math.min(1, ((c.x - eye.x) * dx + (c.z - eye.z) * dz) / len2))
  if (Math.hypot(eye.x + dx * u - c.x, eye.z + dz * u - c.z) >= c.r) return false
  return eye.y + (ball.y - eye.y) * u < c.top
}

/**
 * One easing step between two poses (exponential smoothing; `alpha` in 0..1).
 * @param {CameraPose} cur @param {CameraPose} target @param {number} alpha
 * @returns {CameraPose}
 */
export function easePose(cur, target, alpha) {
  const lerp = (/** @type {Vec3} */ a, /** @type {Vec3} */ b) => ({ x: a.x + (b.x - a.x) * alpha, y: a.y + (b.y - a.y) * alpha, z: a.z + (b.z - a.z) * alpha })
  const from = cur.fov ?? FOV_DEG, to = target.fov ?? FOV_DEG
  return { pos: lerp(cur.pos, target.pos), look: lerp(cur.look, target.look), up: norm(lerp(cur.up, target.up)), fov: from + (to - from) * alpha }
}

/** True once two poses are visually the same. @param {CameraPose} a @param {CameraPose} b */
export function poseSettled(a, b, eps = 0.004) {
  if (Math.abs((a.fov ?? FOV_DEG) - (b.fov ?? FOV_DEG)) >= 0.05) return false
  return ['pos', 'look', 'up'].every(k => {
    const p = /** @type {Vec3} */ (/** @type {any} */ (a)[k]), q = /** @type {Vec3} */ (/** @type {any} */ (b)[k])
    return Math.abs(p.x - q.x) < eps && Math.abs(p.y - q.y) < eps && Math.abs(p.z - q.z) < eps
  })
}

/** Frame-rate independent smoothing factor. @param {number} dtSec @param {number} rate */
export const easeAlpha = (dtSec, rate) => 1 - Math.exp(-Math.max(0, dtSec) * rate)

/**
 * Which camera to use. A sunk hole, or no ball to stand behind, is seen from
 * overhead; MAP asks for the whole hole; otherwise the camera is behind the
 * ball, chasing it or waiting for the next putt.
 * @param {{ playing: boolean, sunk: boolean, map: boolean, ball: boolean }} s
 * @returns {'over' | 'map' | 'follow' | 'aim'}
 */
export function cameraMode({ playing, sunk, map, ball }) {
  if (sunk) return 'over'
  if (map) return 'map'
  if (playing) return 'follow'
  return ball ? 'aim' : 'over'
}

/** Heading from a stroke path (flat [x0,y0,x1,y1,…]) at step i, over the last few steps. @param {ArrayLike<number>} path */
export function pathHeading(path, i, back = 6) {
  const k = Math.max(0, i - back)
  return { vx: path[i * 2] - path[k * 2], vy: path[i * 2 + 1] - path[k * 2 + 1] }
}
